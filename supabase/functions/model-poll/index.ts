/**
 * 모델 서버 결과 수집 — `POST /results` 폴링.
 *
 * ## 왜 Supabase에 두는가
 *
 * 모델 서버는 콜백을 보내지 않는다. 누군가 결과를 물어봐야 알 수 있는데, 브라우저만 폴링하면
 * **창을 닫는 동안 아무도 묻지 않아** 서버 TTL이 지나면 결과를 잃는다. Vercel Cron은 Hobby
 * 플랜에서 분 단위로 돌 수 없다. 그래서 폴링 로직을 여기 한 곳에 두고 **두 경로로 호출**한다:
 *
 *   pg_cron (1분)      배치 — 최근 pending 전수. 창을 닫아도 결과를 잃지 않는다
 *   브라우저 (5초)     단건 — 즉시 픽업 + `queue_position` 회신
 *
 * 배치만 있으면 cron 주기(최대 60초)가 모형 시간(~50초)에 더해져 화면의 "약 1분" 안내와
 * 어긋난다. 단건만 있으면 위의 유실 문제가 남는다. **둘 다 필요하다.**
 *
 * ## ⚠ `/result`(단수)가 아니라 `/results`(복수)를 쓴다
 *
 * 서버는 둘 다 제공하지만 **`not_found`를 돌려주는 것은 `/results`뿐이다.** OpenAPI에서
 * `BatchResultItem.status` enum에는 `not_found`가 있고 `ResultResponse.status`에는 없다.
 * 단건 경로까지 `/results`에 원소 하나로 태우면 상태 분기가 한 벌로 끝나고, 만료 처리가
 * 두 경로에서 똑같이 동작한다. 배치는 20건을 **왕복 한 번**에 처리한다(전에는 순차 20회).
 *
 * ## ⚠ 봉투에 `user_id`를 넣지 않는다
 *
 * `ResultsRequest`는 `additionalProperties: false`다. 예전 명세에 있던 `user_id`를 그대로
 * 두면 **전 건 422**가 된다(제출 쪽 `/model`에서 이미 같은 일을 겪었다). 호출자 식별은
 * Bearer 토큰이 한다. 그래서 `MODEL_USER_ID` 시크릿도 더는 필요 없다 —
 * 시작 게이트에서 빼지 않으면 값이 없을 때 함수 전체가 503이 된다.
 *
 * ## ⚠ 만료는 404가 아니라 200 본문의 `status:"not_found"`다
 *
 * HTTP 상태만 보면 200이라 "정상"으로 보이고, 그 행은 영원히 pending으로 남는다.
 * 반드시 본문 `status`를 봐야 한다.
 *
 * ## 요청
 *   { "lookupId": "ABC123..." }  단건 — 결과 상태를 즉시 회신
 *   {} 또는 { "batch": true }    배치 — pg_cron용. 개수만 회신
 *
 * ## 시크릿 (supabase secrets set)
 *   MODEL_API_URL   모델 서버 베이스 URL (예: http://proxy.tipa-gpu.nhncloud.com:30167)
 *   MODEL_API_KEY   Bearer 토큰
 *   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 는 Edge 런타임이 자동 제공한다
 */
import { createClient } from "jsr:@supabase/supabase-js@2";

/** 결과를 저장할 때 쓰는 스키마 태그 — 웹의 `modelResult.ts`와 값이 같아야 한다 */
const SCHEMA_TAG = "tipa-v1";

/**
 * 배치가 보는 창. 이보다 오래된 pending은 서버에서 이미 만료됐을 가능성이 크다 —
 * 계속 두드려도 not_found만 받으므로 제외한다. 한 번 실행이 길어지지 않게 개수 상한도 둔다.
 */
const BATCH_WINDOW_HOURS = 2;
const BATCH_LIMIT = 20;

/** 조회 상한 — 서버가 `task_ids`에 최소 1개를 요구한다. 빈 배열은 422다 */
const MIN_TASK_IDS = 1;

/**
 * `not_found`를 "만료"로 확정하기까지 기다리는 시간.
 *
 * ## ⚠ 이게 없으면 갓 접수된 건을 죽인다
 *
 * `submitApplication`은 **행을 먼저 insert하고** 모델 서버 제출은 fire-and-forget으로 던진다.
 * 그래서 "행은 있는데 서버는 아직 모르는" 창이 존재한다 — `/api/score`가 Vercel에서
 * 콜드 스타트하면 몇 초가 걸린다. 그 사이에 폴링이 돌면 서버는 정직하게 `not_found`를
 * 돌려주는데, 그걸 곧이곧대로 확정하면 **접수될 예정이던 멀쩡한 건이 "다시 신청해 주세요"로
 * 죽는다.** 브라우저 폴링은 5초 주기라 거의 확실히 이 창에 들어간다.
 *
 * 2분이면 콜드 스타트와 추론 시간(~50초)을 모두 덮는다. 그전까지는 pending을 유지한다 —
 * 늦게 도착할 결과를 잃지 않는다는 이 파일의 다른 분기들과 같은 원칙이다.
 */
const NOT_FOUND_GRACE_MS = 2 * 60_000;

/** 폴링 대상. `createdAt`을 아는 배치만 만료를 확정할 수 있다 */
interface PollTarget {
  lookupId: string;
  /** 행 생성 시각(ISO). 없으면 `not_found`를 확정하지 않는다 */
  createdAt?: string;
}

interface PollOutcome {
  lookupId: string;
  status: string;
  queuePosition: number | null;
  /** 이 호출로 DB에 쓴 내용이 있는가 — 배치 로그용 */
  written: "done" | "error" | null;
}

/** 서버 `BatchResultItem` — 확인된 필드만 적는다 */
interface BatchResultItem {
  task_id: string;
  status: "queued" | "running" | "completed" | "failed" | "not_found";
  queue_position?: number | null;
  result?: unknown;
  elapsed_ms?: number | null;
  error?: { code?: string; message?: string } | null;
}

/**
 * `POST /results` 한 번으로 여러 건을 조회하고, 확정된 것만 DB에 쓴다.
 *
 * 401·5xx일 때는 **아무것도 쓰지 않는다** — 일시적일 수 있고, 덮으면 늦게 오는 결과를 잃는다.
 * 그때는 전 건을 `upstream_*` 상태로 돌려 호출부가 그대로 pending을 유지하게 한다.
 */
async function pollMany(
  supabase: ReturnType<typeof createClient>,
  baseUrl: string,
  token: string,
  targets: PollTarget[],
): Promise<PollOutcome[]> {
  if (targets.length < MIN_TASK_IDS) return [];
  const lookupIds = targets.map((t) => t.lookupId);

  const res = await fetch(`${baseUrl}/results`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    // ⚠ user_id를 넣지 않는다 — additionalProperties: false다(위 참조).
    body: JSON.stringify({ task_ids: lookupIds }),
  });

  if (res.status === 401 || res.status >= 500) {
    return lookupIds.map((lookupId) => ({
      lookupId,
      status: `upstream_${res.status}`,
      queuePosition: null,
      written: null,
    }));
  }

  const body = await res.json().catch(() => ({}));
  const items: BatchResultItem[] = Array.isArray(body?.results) ? body.results : [];

  /*
    응답이 요청 순서대로 온다고 가정하지 않는다 — task_id로 맞춘다. 요청한 id가 응답에
    아예 없으면(그럴 이유는 없지만) pending으로 남긴다. 없는 것을 error로 확정하면
    서버가 잠깐 이상했을 때 멀쩡한 건을 죽인다.
  */
  const byId = new Map(items.map((it) => [it.task_id, it]));
  const out: PollOutcome[] = [];

  for (const target of targets) {
    const item = byId.get(target.lookupId);
    if (!item) {
      out.push({
        lookupId: target.lookupId,
        status: "no_response",
        queuePosition: null,
        written: null,
      });
      continue;
    }
    out.push(await applyOne(supabase, target, item));
  }
  return out;
}

/** 항목 하나를 행에 반영한다 */
async function applyOne(
  supabase: ReturnType<typeof createClient>,
  target: PollTarget,
  item: BatchResultItem,
): Promise<PollOutcome> {
  const { lookupId } = target;
  const status = String(item.status ?? "unknown");

  /*
    만료·미접수. HTTP는 200이고 본문 status만 알려 준다 —
    404를 보던 예전 코드는 이 분기를 못 타서 행이 영원히 pending으로 남았다.

    다만 **바로 확정하지 않는다**: 접수 직후에는 "행은 있는데 서버는 아직 모르는" 창이
    있어 정상 건도 not_found로 보인다(NOT_FOUND_GRACE_MS 주석 참조). 행 나이를 아는
    배치만, 그것도 유예를 넘긴 뒤에 확정한다. 단건(브라우저)은 나이를 모르므로 확정하지
    않고 상태만 돌려준다 — 1분 뒤 배치가 판정한다.
  */
  if (status === "not_found") {
    const ageMs = target.createdAt ? Date.now() - Date.parse(target.createdAt) : NaN;
    if (!Number.isFinite(ageMs) || ageMs < NOT_FOUND_GRACE_MS) {
      return { lookupId, status: "not_found_grace", queuePosition: null, written: null };
    }
    await supabase
      .from("new_applications")
      .update({
        status: "error",
        error_message:
          "모형 서버에서 작업을 찾을 수 없습니다(만료되었거나 접수되지 않았습니다). 다시 신청해 주세요.",
      })
      .eq("lookup_id", lookupId);
    return { lookupId, status, queuePosition: null, written: "error" };
  }

  if (status === "completed" && item.result) {
    /*
      **서버 응답을 원본 그대로 저장한다.** 지금 서버는 `opendata_predict`·`opendata_SHAP`·
      `opendata_CF`처럼 화면이 아직 쓰지 않는 블록까지 함께 준다. 우리 타입으로만 변환해
      담으면 그 값들이 버려지고, 나중에 화면을 붙일 때 재추론이 필요하다.
      매핑은 웹의 `modelResult.ts`가 읽을 때 한다.
    */
    await supabase
      .from("new_applications")
      .update({ status: "done", result: { schema: SCHEMA_TAG, raw: item.result } })
      .eq("lookup_id", lookupId);
    return { lookupId, status, queuePosition: null, written: "done" };
  }

  if (status === "failed") {
    const e = item.error ?? {};
    await supabase
      .from("new_applications")
      .update({
        status: "error",
        error_message: `모형 추론 실패 (${e.code ?? "UNKNOWN"}): ${e.message ?? "사유 없음"}`,
      })
      .eq("lookup_id", lookupId);
    return { lookupId, status, queuePosition: null, written: "error" };
  }

  // queued · running — 아직 결과가 없다. DB는 건드리지 않고 순번만 돌려준다.
  const qp = item.queue_position;
  return {
    lookupId,
    status,
    queuePosition: typeof qp === "number" ? qp : null,
    written: null,
  };
}

Deno.serve(async (req) => {
  const baseUrl = Deno.env.get("MODEL_API_URL");
  const token = Deno.env.get("MODEL_API_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  // MODEL_USER_ID는 더 이상 보지 않는다 — 서버가 봉투에서 거부한다(위 참조).
  if (!baseUrl || !token || !supabaseUrl || !serviceKey) {
    return Response.json({ error: "설정 누락: MODEL_API_URL / MODEL_API_KEY" }, { status: 503 });
  }

  const supabase = createClient(supabaseUrl, serviceKey);
  const body = await req.json().catch(() => ({}));
  const lookupId = typeof body?.lookupId === "string" ? body.lookupId : null;

  try {
    /*
      ── 단건 (브라우저) ── 원소 하나짜리 배치로 처리한다. 상태 분기가 한 벌뿐이다.
      `createdAt`을 넘기지 않는다 → not_found를 확정하지 않는다. 갓 접수된 건이 이 경로로
      가장 먼저(5초 뒤) 들어오므로, 여기서 확정하면 정상 건을 죽인다.
    */
    if (lookupId) {
      const [out] = await pollMany(supabase, baseUrl, token, [{ lookupId }]);
      return Response.json(
        out ?? { lookupId, status: "no_response", queuePosition: null, written: null },
      );
    }

    // ── 배치 (pg_cron) ──
    const since = new Date(Date.now() - BATCH_WINDOW_HOURS * 3600_000).toISOString();
    // `created_at`을 함께 읽는다 — not_found 확정에 행 나이가 필요하다(위 참조).
    const { data, error } = await supabase
      .from("new_applications")
      .select("lookup_id, created_at")
      .eq("status", "pending")
      .gte("created_at", since)
      .order("created_at", { ascending: true })
      .limit(BATCH_LIMIT);
    if (error) return Response.json({ error: error.message }, { status: 500 });

    const targets: PollTarget[] = (data ?? []).map((r) => ({
      lookupId: r.lookup_id as string,
      createdAt: r.created_at as string,
    }));
    // 빈 배열을 보내면 422다(`minItems: 1`). 볼 게 없으면 서버를 두드리지 않는다.
    if (targets.length === 0) {
      return Response.json({ checked: 0, done: 0, errored: 0, pending: 0 });
    }

    const results = await pollMany(supabase, baseUrl, token, targets);

    return Response.json({
      checked: targets.length,
      done: results.filter((r) => r.written === "done").length,
      errored: results.filter((r) => r.written === "error").length,
      pending: results.filter((r) => r.written === null).length,
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
});
