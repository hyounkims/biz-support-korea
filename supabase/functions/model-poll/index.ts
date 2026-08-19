/**
 * 모델 서버 결과 수집 — `POST /result` 폴링.
 *
 * ## 왜 Supabase에 두는가
 *
 * 모델 서버는 콜백을 보내지 않는다. 누군가 `/result`를 물어봐야 결과를 알 수 있는데,
 * 브라우저만 폴링하면 **창을 닫는 동안 아무도 묻지 않아** 서버 TTL이 지나면 결과를 잃는다
 * (지금 정체된 행들이 그 상황이다). Vercel Cron은 Hobby 플랜에서 분 단위로 돌 수 없다.
 * 그래서 폴링 로직을 여기 한 곳에 두고 **두 경로로 호출**한다:
 *
 *   pg_cron (1분)      배치 — 최근 pending 전수. 창을 닫아도 결과를 잃지 않는다
 *   브라우저 (5초)     단건 — 즉시 픽업 + `queue_position` 회신
 *
 * 배치만 있으면 cron 주기(최대 60초)가 모형 시간(~1분)에 더해져 화면의 "약 1분" 안내와
 * 어긋난다. 단건만 있으면 위의 유실 문제가 남는다. **둘 다 필요하다.**
 *
 * ## 요청
 *   { "lookupId": "ABC123..." }  단건 — 결과 상태를 즉시 회신
 *   {} 또는 { "batch": true }    배치 — pg_cron용. 개수만 회신
 *
 * ## 시크릿 (supabase secrets set)
 *   MODEL_API_URL   모델 서버 베이스 URL
 *   MODEL_API_KEY   Bearer 토큰
 *   MODEL_USER_ID   /model 제출 때와 **같은 값**이어야 한다 (다르면 /result가 404)
 *   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 는 Edge 런타임이 자동 제공한다
 */
import { createClient } from "jsr:@supabase/supabase-js@2";

/** 결과를 저장할 때 쓰는 스키마 태그 — 웹의 `modelResult.ts`와 값이 같아야 한다 */
const SCHEMA_TAG = "tipa-v1";

/**
 * 배치가 보는 창. 이보다 오래된 pending은 서버에서 이미 만료됐을 가능성이 크다 —
 * 계속 두드려도 404만 받으므로 제외한다. 한 번 실행이 길어지지 않게 개수 상한도 둔다.
 */
const BATCH_WINDOW_HOURS = 2;
const BATCH_LIMIT = 20;

interface PollOutcome {
  lookupId: string;
  status: string;
  queuePosition: number | null;
  /** 이 호출로 DB에 쓴 내용이 있는가 — 배치 로그용 */
  written: "done" | "error" | null;
}

async function pollOne(
  supabase: ReturnType<typeof createClient>,
  baseUrl: string,
  token: string,
  userId: string,
  lookupId: string,
): Promise<PollOutcome> {
  const res = await fetch(`${baseUrl}/result`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ user_id: userId, task_id: lookupId }),
  });

  // 401·5xx는 아무것도 쓰지 않는다 — 일시적일 수 있고, 덮으면 늦게 오는 결과를 잃는다.
  if (res.status === 401 || res.status >= 500) {
    return { lookupId, status: `upstream_${res.status}`, queuePosition: null, written: null };
  }

  // 404 = 작업 없음/만료/사용자 불일치. 기다려도 오지 않으므로 확정한다.
  if (res.status === 404) {
    await supabase
      .from("new_applications")
      .update({
        status: "error",
        error_message:
          "모형 서버에서 작업을 찾을 수 없습니다(만료되었거나 접수되지 않았습니다). 다시 신청해 주세요.",
      })
      .eq("lookup_id", lookupId);
    return { lookupId, status: "not_found", queuePosition: null, written: "error" };
  }

  const body = await res.json().catch(() => ({}));
  const status = String(body?.status ?? "unknown");

  if (status === "completed" && body?.result) {
    /*
      **서버 응답을 원본 그대로 저장한다.** `shap_top3`·`counterfactual_top3`의 원소 형태를
      아직 모르므로(서버가 mock 모드), 우리 타입으로만 변환해 담으면 실제 값이 왔을 때
      확인할 방법이 없다. 매핑은 웹의 `modelResult.ts`가 읽을 때 한다.
    */
    await supabase
      .from("new_applications")
      .update({ status: "done", result: { schema: SCHEMA_TAG, raw: body.result } })
      .eq("lookup_id", lookupId);
    return { lookupId, status, queuePosition: null, written: "done" };
  }

  if (status === "failed") {
    const e = body?.error ?? {};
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
  const qp = body?.queue_position;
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
  const userId = Deno.env.get("MODEL_USER_ID");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!baseUrl || !token || !userId || !supabaseUrl || !serviceKey) {
    return Response.json(
      { error: "설정 누락: MODEL_API_URL / MODEL_API_KEY / MODEL_USER_ID" },
      { status: 503 },
    );
  }

  const supabase = createClient(supabaseUrl, serviceKey);
  const body = await req.json().catch(() => ({}));
  const lookupId = typeof body?.lookupId === "string" ? body.lookupId : null;

  try {
    // ── 단건 (브라우저) ──
    if (lookupId) {
      const out = await pollOne(supabase, baseUrl, token, userId, lookupId);
      return Response.json(out);
    }

    // ── 배치 (pg_cron) ──
    const since = new Date(Date.now() - BATCH_WINDOW_HOURS * 3600_000).toISOString();
    const { data, error } = await supabase
      .from("new_applications")
      .select("lookup_id")
      .eq("status", "pending")
      .gte("created_at", since)
      .order("created_at", { ascending: true })
      .limit(BATCH_LIMIT);
    if (error) return Response.json({ error: error.message }, { status: 500 });

    const rows = data ?? [];
    const results: PollOutcome[] = [];
    // 순차 처리 — 동시에 20건을 던지면 모델 서버 큐를 흔든다. 조회는 가볍다.
    for (const r of rows) {
      results.push(await pollOne(supabase, baseUrl, token, userId, r.lookup_id as string));
    }

    return Response.json({
      checked: rows.length,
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
