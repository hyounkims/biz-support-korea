/**
 * 모델 서버 결과 수집 — `POST /results` 폴링.
 *
 * ## 왜 Supabase에 두는가
 *
 * 모델 서버는 콜백을 보내지 않는다. 누군가 결과를 물어봐야 알 수 있는데, 브라우저만 폴링하면
 * **창을 닫는 동안 아무도 묻지 않아** 서버 TTL이 지나면 결과를 잃는다. Vercel Cron은 Hobby
 * 플랜에서 분 단위로 돌 수 없다. 그래서 폴링은 여기 한 곳(cron 전용)에서만 하고, **브라우저는
 * 업스트림(모델 서버)을 직접 두드리지 않는다** — 브라우저는 `new_applications`를 3초마다
 * select만 한다(`adapters/applications.ts:getApplicationRow`).
 *
 * ## ⚠ pg_cron은 1분 미만 간격을 못 돈다 (2026-08-19 확인)
 *
 * 표준 pg_cron 1.5+는 `cron.schedule('job', '5 seconds', ...)` 문법을 지원하지만, Supabase의
 * pg_cron 구현에서는 이 초 단위 스케줄이 동작하지 않는다(도입 후 되돌려짐). 그래서 pg_cron
 * 트리거는 1분 간격을 유지하고(`migrations/0008`), **이 함수가 호출 한 번마다 내부에서 5초
 * 간격으로 여러 차례 반복**해 실질적인 5초 폴링을 만든다. 요청은 즉시 ack로 응답하고
 * (`EdgeRuntime.waitUntil`), 실제 반복은 응답 이후 백그라운드에서 계속된다 — 그래야 pg_net이
 * 응답을 기다리는 동안 루프가 끝나기를 기다릴 필요가 없다.
 *
 * `model_poll_lock` 테이블로 이전 실행이 아직 도는 동안 다음 분의 cron이 겹쳐 들어오는 것을
 * 막는다 — 단일 행을 조건부 UPDATE(compare-and-swap)해 락으로 쓴다.
 *
 * ## ⚠ `BATCH_WINDOW_HOURS`를 넘긴 pending은 이 함수가 다시는 보지 않는다 — 그래서 확정한다
 *   (2026-08-20)
 *
 * `pollOnce`의 조회 창(`BATCH_WINDOW_HOURS`)보다 오래된 pending은 이 함수의 select에
 * 아예 걸리지 않는다 — 그 순간부터 **영원히 결과를 알 방법이 없는 행**이 된다. 실제로
 * 2026-08-20에 26~34시간 된 pending 8건이 이 창 밖에 갇혀 있는 것을 확인했다(같은 급의
 * 문제가 `applications.ts`의 `getIntakeGate` 주석에도 이미 한 번 기록돼 있다 — "3.4일 된
 * 행 13개"). `STALE_PENDING_MINUTES`(30분)는 **브라우저가 자동 새로고침을 멈추는**
 * 기준일 뿐, DB 행 자체의 상태는 바꾸지 않아 문제를 해결하지 못했다.
 *
 * `expireOrphanedPending`이 매 호출(1분)마다 `BATCH_WINDOW_HOURS`를 넘긴 pending을
 * `error`로 확정한다 — "기다려도 결과가 오지 않는다"는 걸 우리가 아는 시점에, 화면에
 * 정직하게 알린다.
 *
 * ## 대기 순번(`queue_rank`)도 여기서 계산한다 (2026-08-20)
 *
 * 신청자 화면은 "대기 몇 번째"를 모델 서버가 준 `server_queue_position`으로만 보여줬는데,
 * 실제 모델 서버는 이 값을 거의/전혀 내려주지 않아 화면엔 숫자가 뜬 적이 없었다. 이 함수가
 * 어차피 매 tick마다 pending 목록을 순서대로(created_at 오름차순) 가져오므로, 그 순서
 * 그대로 순번을 매겨 `new_applications.queue_rank`에 적어 둔다(`updateQueueRanks`) —
 * 새 쿼리·새 폴링 경로를 만들지 않는다. 화면은 `server_queue_position ?? queue_rank`로
 * 서버 값을 여전히 우선하되, 없을 때(현재 상황) 이 값으로 대체한다.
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
 *   {} (pg_cron이 매 분 보낸다) — 락을 잡으면 ~55초 동안 5초 간격 내부 루프를 돌린다
 *
 * 브라우저는 더 이상 이 함수를 호출하지 않는다(예전 단건 `{lookupId}` 모드는 제거했다) —
 * 대기 순번은 이 루프가 DB에 적어 두고 브라우저는 DB만 읽는다.
 *
 * ## 시크릿 (supabase secrets set)
 *   MODEL_API_URL   모델 서버 베이스 URL (예: http://proxy.tipa-gpu.nhncloud.com:30167)
 *   MODEL_API_KEY   Bearer 토큰
 *   APP_BASE_URL    이 앱의 Vercel 배포 URL(예: https://biz-support-korea.vercel.app).
 *                   소재지 폴백 재제출 때만 쓴다 — 없으면 폴백 없이 기존 error 경로로 간다.
 *   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 는 Edge 런타임이 자동 제공한다
 */
import { createClient } from "jsr:@supabase/supabase-js@2";

/** Supabase Edge Runtime 전역 — 응답을 보낸 뒤에도 백그라운드 작업을 계속하게 한다 */
declare const EdgeRuntime: { waitUntil: (promise: Promise<unknown>) => void };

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
 * 내부 루프 설정 — pg_cron이 1분마다 부르는 사이를 5초 간격으로 채운다.
 * `LOOP_TICKS × TICK_MS`가 다음 cron 트리거(60초)보다 짧아야 겹침이 없다.
 */
const TICK_MS = 5_000;
const LOOP_TICKS = 11; // 11 × 5초 = 55초, 다음 분 트리거 전에 여유 있게 끝난다
const LOCK_HOLD_MS = 58_000;

/**
 * `src/adapters/applications.ts`의 `STALE_PENDING_MINUTES`와 **같은 값을 유지해야 한다.**
 * Deno 런타임이 분리돼 있어 import할 수 없어 값을 복제했다 — 한쪽을 고치면 반드시
 * 다른 쪽도 고칠 것. 이 창을 넘긴 pending은 대기 순번(`queue_rank`) 계산에서 뺀다
 * (정체 건이 뒷사람 순번을 부풀리지 않게, `getIntakeGate`와 같은 원칙).
 */
const STALE_PENDING_MINUTES = 30;

/**
 * `not_found`를 "만료"로 확정하기까지 기다리는 시간.
 *
 * ## ⚠ 이게 없으면 갓 접수된 건을 죽인다
 *
 * `submitApplication`은 **행을 먼저 insert하고** 모델 서버 제출은 fire-and-forget으로 던진다.
 * 그래서 "행은 있는데 서버는 아직 모르는" 창이 존재한다 — `/api/score`가 Vercel에서
 * 콜드 스타트하면 몇 초가 걸린다. 그 사이에 폴링이 돌면 서버는 정직하게 `not_found`를
 * 돌려주는데, 그걸 곧이곧대로 확정하면 **접수될 예정이던 멀쩡한 건이 "다시 신청해 주세요"로
 * 죽는다.** 이 함수의 내부 루프는 5초 간격이라 거의 확실히 이 창에 들어간다.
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
  /** 모델 서버에 실제로 제출한 task_id. 소재지 폴백 재제출 전에는 lookupId와 같다 */
  modelTaskId: string;
  /** 소재지 폴백을 이미 썼는가 — true면 다시 failed가 와도 재시도하지 않는다 */
  regionFallbackApplied: boolean;
  /** 폴백 재제출 시각. not_found 유예를 이 시각 기준으로 다시 잰다(0011 참조) */
  retriedAt?: string;
  /** 폴백 재제출 시 원래 신청 조건에 소재지만 바꿔 다시 보내야 해서 필요하다 */
  inputQuery?: Record<string, unknown>;
}

/**
 * 사업장소재지 폴백 값 — `src/domain/sigunguRegions.ts`의 TODO(어휘에 있어도 실패하는
 * 조합이 있다)에 대한 임시 완화책. 17개 광역 샘플 중 성공한 지역이면서 표본 수가 가장
 * 많은 곳(서울특별시 강남구)을 고정 폴백으로 쓴다 — "가장 위험도가 낮은 지역"이 아니라
 * "추론이 확실히 성공하는 지역"을 기준으로 골랐다(신청자별 점수를 유리하게 조작하지
 * 않기 위해). 신청자 화면에는 이 값을 밝히지 않고 "소재지 범위를 전체로 넓혔다"고만
 * 안내한다 — 담당자 화면(`fallback_region` 컬럼)에서는 실제 값을 보여준다.
 */
const FALLBACK_REGION = "서울특별시 강남구";

/** 재제출 task_id 접미사. 서버가 같은 task_id 재제출을 409로 거부해서 구분값이 필요하다 */
const FALLBACK_TASK_SUFFIX = "-r2";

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
 * `/results` 호출이 실패했을 때만 남기는 이력(`0012_model_api_error_log.sql`,
 * `api/score.ts`의 같은 이름 함수와 대응). 성공 호출은 기록하지 않는다.
 */
async function logModelApiError(
  supabase: ReturnType<typeof createClient>,
  entry: {
    taskIds: string[];
    lookupId: string | null;
    requestBody: unknown;
    httpStatus: number | null;
    responseBody: string | null;
    errorMessage: string;
  },
): Promise<void> {
  await supabase.from("model_api_error_log").insert({
    source: "model-poll",
    endpoint: "/results",
    task_ids: entry.taskIds,
    lookup_id: entry.lookupId,
    request_body: entry.requestBody,
    http_status: entry.httpStatus,
    response_body: entry.responseBody?.slice(0, 2000) ?? null,
    error_message: entry.errorMessage,
  });
}

/**
 * `POST /results` 한 번으로 여러 건을 조회하고, 확정된 것만 DB에 쓴다.
 *
 * 401·5xx·네트워크 실패일 때는 **DB 행을 아무것도 바꾸지 않는다** — 일시적일 수 있고,
 * 덮으면 늦게 오는 결과를 잃는다. 그때는 전 건을 `upstream_*`/`network_error` 상태로
 * 돌려 호출부가 그대로 pending을 유지하게 한다.
 *
 * 다만 **호출 자체는 `model_api_error_log`에 남긴다**(`logModelApiError`) — 이전에는
 * 이 실패가 완전히 조용했다. 2026-08-20에 모델 서버가 통째로 죽었을 때(TCP는 연결되나
 * 응답 없음) `fetch`가 예외를 던지는데, 그걸 try/catch 없이 두면 이 함수 밖(`runLoop`의
 * tick 단위 catch)에서 조용히 삼켜져 흔적이 하나도 안 남았다.
 */
async function pollMany(
  supabase: ReturnType<typeof createClient>,
  baseUrl: string,
  token: string,
  targets: PollTarget[],
  appBaseUrl: string | undefined,
): Promise<PollOutcome[]> {
  if (targets.length < MIN_TASK_IDS) return [];
  // 서버 조회는 modelTaskId로 한다 — 폴백 재제출 후에는 lookupId와 다르다(위 참조).
  const taskIds = targets.map((t) => t.modelTaskId);
  const lookupIds = targets.map((t) => t.lookupId);
  const requestBody = { task_ids: taskIds };

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/results`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      // ⚠ user_id를 넣지 않는다 — additionalProperties: false다(위 참조).
      body: JSON.stringify(requestBody),
    });
  } catch (err) {
    const msg = `모델 서버 호출 실패: ${err instanceof Error ? err.message : String(err)}`;
    await logModelApiError(supabase, {
      taskIds,
      lookupId: null,
      requestBody,
      httpStatus: null,
      responseBody: null,
      errorMessage: msg,
    });
    return lookupIds.map((lookupId) => ({
      lookupId,
      status: "network_error",
      queuePosition: null,
      written: null,
    }));
  }

  if (res.status === 401 || res.status >= 500) {
    const bodyText = await res.text().catch(() => "");
    await logModelApiError(supabase, {
      taskIds,
      lookupId: null,
      requestBody,
      httpStatus: res.status,
      responseBody: bodyText,
      errorMessage: `모델 서버가 /results를 거부·오류 (${res.status}): ${bodyText.slice(0, 300)}`,
    });
    return targets.map(({ lookupId }) => ({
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
    const item = byId.get(target.modelTaskId);
    if (!item) {
      out.push({
        lookupId: target.lookupId,
        status: "no_response",
        queuePosition: null,
        written: null,
      });
      continue;
    }
    out.push(await applyOne(supabase, target, item, appBaseUrl));
  }
  return out;
}

/** 항목 하나를 행에 반영한다 */
async function applyOne(
  supabase: ReturnType<typeof createClient>,
  target: PollTarget,
  item: BatchResultItem,
  appBaseUrl: string | undefined,
): Promise<PollOutcome> {
  const { lookupId } = target;
  const status = String(item.status ?? "unknown");

  /*
    만료·미접수. HTTP는 200이고 본문 status만 알려 준다 —
    404를 보던 예전 코드는 이 분기를 못 타서 행이 영원히 pending으로 남았다.

    다만 **바로 확정하지 않는다**: 접수 직후에는 "행은 있는데 서버는 아직 모르는" 창이
    있어 정상 건도 not_found로 보인다(NOT_FOUND_GRACE_MS 주석 참조). 행 나이(`createdAt`)를
    아는 경우에만, 그것도 유예를 넘긴 뒤에 확정한다 — 매 루프 tick마다 DB에서 다시 읽어 오므로
    나이를 모르는 경우는 없다.

    ⚠ 소재지 폴백 재제출 후에는 `retriedAt`이 나이의 기준이다 — `createdAt`을 그대로 쓰면
    재제출 직후 첫 폴링에서 바로(행이 이미 오래됐으므로) 만료로 확정돼 재시도가 죽는다.
  */
  if (status === "not_found") {
    const ageBase = target.retriedAt ?? target.createdAt;
    const ageMs = ageBase ? Date.now() - Date.parse(ageBase) : NaN;
    if (!Number.isFinite(ageMs) || ageMs < NOT_FOUND_GRACE_MS) {
      return { lookupId, status: "not_found_grace", queuePosition: null, written: null };
    }
    await supabase
      .from("new_applications")
      .update({
        status: "error",
        error_message:
          "모형 서버에서 작업을 찾을 수 없습니다(만료되었거나 접수되지 않았습니다). 다시 신청해 주세요.",
        server_queue_position: null,
        queue_rank: null,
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
      .update({
        status: "done",
        result: { schema: SCHEMA_TAG, raw: item.result },
        server_queue_position: null,
        queue_rank: null,
      })
      .eq("lookup_id", lookupId);
    return { lookupId, status, queuePosition: null, written: "done" };
  }

  if (status === "failed") {
    // 소재지 폴백을 아직 안 썼으면 한 번만 시도한다 — sigunguRegions.ts의 TODO(어휘에
    // 있어도 실패하는 조합) 완화책. 재시도 제출 자체가 안 되면(네트워크·설정 오류 등)
    // 기존 error 확정 경로로 그대로 떨어진다.
    if (!target.regionFallbackApplied && appBaseUrl && target.inputQuery) {
      const retried = await submitRegionFallback(supabase, appBaseUrl, target);
      if (retried) return { lookupId, status, queuePosition: null, written: null };
    }

    const e = item.error ?? {};
    await supabase
      .from("new_applications")
      .update({
        status: "error",
        error_message: `모형 추론 실패 (${e.code ?? "UNKNOWN"}): ${e.message ?? "사유 없음"}`,
        server_queue_position: null,
        queue_rank: null,
      })
      .eq("lookup_id", lookupId);
    return { lookupId, status, queuePosition: null, written: "error" };
  }

  /*
    queued · running — 아직 결과가 없다. `status`는 건드리지 않지만 순번은 DB에 적어 둔다.
    **브라우저는 더 이상 이 값을 물으러 오지 않으므로**, 여기서 쓰지 않으면 화면이 순번을
    영영 알 방법이 없다 — 브라우저의 3초 DB 폴링(`getApplicationRow`)이 이 컬럼을 읽는다.
  */
  const qp = item.queue_position;
  const queuePosition = typeof qp === "number" ? qp : null;
  await supabase
    .from("new_applications")
    .update({ server_queue_position: queuePosition })
    .eq("lookup_id", lookupId);
  return { lookupId, status, queuePosition, written: null };
}

/**
 * 소재지를 `FALLBACK_REGION`으로 바꿔 새 task_id로 한 번 재제출한다.
 *
 * `input_query.region`은 여기서 건드리지 않는다 — `resolve.ts`가 신청 당시 입력 복원의
 * 유일한 경로로 쓰는 값이라, 덮으면 결과 화면의 비교 섹션이 신청자가 고르지 않은
 * 소재지로 보인다. 대체값은 `fallback_region` 컬럼에 따로 남긴다.
 *
 * `buildModelInput`을 여기서 다시 조립하지 않고 `/api/score`를 호출한다 — Deno와 Vercel의
 * 타입검사가 분리돼 있어(`modelRequest.ts` 상단 주석 참조), 입력 조립 로직을 두 곳에
 * 두면 한쪽만 고치고 잊었을 때 전 건 422가 나도 배포 전에는 알 수 없다.
 *
 * 반환값 `false`면(설정 누락·네트워크 실패·`/api/score` 자체 실패) 호출부가 기존
 * error 확정 경로로 넘어간다 — 재시도가 실패해도 원래 실패 사유를 잃지 않는다.
 */
async function submitRegionFallback(
  supabase: ReturnType<typeof createClient>,
  appBaseUrl: string,
  target: PollTarget,
): Promise<boolean> {
  const modelTaskId = `${target.lookupId}${FALLBACK_TASK_SUFFIX}`;
  try {
    const res = await fetch(`${appBaseUrl}/api/score`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...target.inputQuery,
        lookupId: target.lookupId,
        taskId: modelTaskId,
        regionOverride: FALLBACK_REGION,
      }),
    });
    if (res.status !== 202) return false;
  } catch {
    return false;
  }

  const { error } = await supabase
    .from("new_applications")
    .update({
      model_task_id: modelTaskId,
      region_fallback_applied: true,
      fallback_region: FALLBACK_REGION,
      retried_at: new Date().toISOString(),
      error_message: null,
    })
    .eq("lookup_id", target.lookupId);
  return !error;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * `model_poll_lock` 행을 조건부 UPDATE로 잡는다(compare-and-swap).
 * `locked_until`이 과거이면(=아무도 안 잡고 있거나 예전 실행이 만료됨) 성공하고,
 * 그렇지 않으면 이미 다른 실행이 돌고 있다는 뜻이라 이번 호출은 조용히 넘어간다.
 */
async function acquireLock(supabase: ReturnType<typeof createClient>): Promise<boolean> {
  const now = new Date().toISOString();
  const until = new Date(Date.now() + LOCK_HOLD_MS).toISOString();
  const { data, error } = await supabase
    .from("model_poll_lock")
    .update({ locked_until: until })
    .eq("id", 1)
    .lt("locked_until", now)
    .select("id");
  if (error) return false;
  return (data?.length ?? 0) > 0;
}

/** 정상 종료 시 락을 즉시 되돌려준다 — 처리할 pending이 적어 루프가 일찍 끝나도 다음 분까지 기다리지 않는다 */
async function releaseLock(supabase: ReturnType<typeof createClient>): Promise<void> {
  await supabase
    .from("model_poll_lock")
    .update({ locked_until: new Date(0).toISOString() })
    .eq("id", 1);
}

/**
 * `pollOnce`의 조회 창(`BATCH_WINDOW_HOURS`)을 넘긴 pending을 `error`로 확정한다.
 *
 * 이 함수가 없으면 그런 행은 **영원히 pending으로 남는다** — `pollOnce`의 select가
 * `gte(created_at, since)`로 창을 거니 애초에 걸리지 않고, 그 어떤 코드도 다시 건드리지
 * 않는다. 매 호출(1분)마다 한 번만 돌면 되므로 5초 내부 루프 밖, `Deno.serve` 본문에서
 * 딱 한 번 부른다.
 */
async function expireOrphanedPending(supabase: ReturnType<typeof createClient>): Promise<number> {
  const cutoff = new Date(Date.now() - BATCH_WINDOW_HOURS * 3600_000).toISOString();
  const { data, error } = await supabase
    .from("new_applications")
    .update({
      status: "error",
      error_message:
        "모형 서버 응답을 오래 기다렸지만 결과를 받지 못했습니다. 다시 신청해 주세요.",
      server_queue_position: null,
      queue_rank: null,
    })
    .eq("status", "pending")
    .lt("created_at", cutoff)
    .select("lookup_id");
  if (error) return 0;
  return data?.length ?? 0;
}

/**
 * 신청자 화면의 "대기 몇 번째"용 로컬 순번을 계산해 저장한다.
 *
 * 새 쿼리를 쓰지 않는다 — `pollOnce`가 이미 가져온 pending 목록(created_at 오름차순)을
 * 그대로 받는다. `STALE_PENDING_MINUTES`를 넘긴 건은 순번에서 뺀다(정체 건이 뒷사람
 * 순번을 부풀리지 않게) — 대신 `queue_rank: null`을 명시적으로 써서 화면이 오래된 숫자를
 * 들고 있지 않게 한다.
 *
 * `lookup_id`가 PK이므로(`0002_l2_new_applications.sql`) `{lookup_id, queue_rank}`만 담은
 * upsert는 다른 컬럼(status·result 등)을 건드리지 않는다.
 */
async function updateQueueRanks(
  supabase: ReturnType<typeof createClient>,
  targets: PollTarget[],
): Promise<void> {
  if (targets.length === 0) return;
  const staleCutoffMs = Date.now() - STALE_PENDING_MINUTES * 60_000;
  let rank = 0;
  const rows = targets.map((t) => {
    const ageMs = t.createdAt ? Date.parse(t.createdAt) : NaN;
    const fresh = Number.isFinite(ageMs) && ageMs >= staleCutoffMs;
    if (fresh) rank += 1;
    return { lookup_id: t.lookupId, queue_rank: fresh ? rank : null };
  });
  await supabase.from("new_applications").upsert(rows, { onConflict: "lookup_id" });
}

/**
 * 모의 모드(MODEL_MODE=mock) 확정 — `mock_ready_at`이 지난 pending을 done으로 바꾼다.
 * supabase-js는 컬럼 간 복사 update를 못 해서, 도래한 행을 읽고 행마다 update한다.
 * 행 단위 오류는 로그만 남기고 tick을 죽이지 않는다.
 */
async function finalizeMockDue(supabase: ReturnType<typeof createClient>): Promise<number> {
  try {
    const { data, error } = await supabase
      .from("new_applications")
      .select("lookup_id, mock_result, mock_result_en")
      .eq("status", "pending")
      .not("mock_ready_at", "is", null)
      .lte("mock_ready_at", new Date().toISOString())
      .limit(BATCH_LIMIT);
    if (error || !data) return 0;
    let n = 0;
    for (const r of data) {
      const { error: e } = await supabase
        .from("new_applications")
        .update({
          status: "done",
          result: r.mock_result,
          result_en: r.mock_result_en,
          server_queue_position: null,
          queue_rank: null,
        })
        .eq("lookup_id", r.lookup_id as string)
        .eq("status", "pending");
      if (e) console.error("mock finalize failed", r.lookup_id, e.message);
      else n += 1;
    }
    return n;
  } catch (err) {
    console.error("mock finalize error", err);
    return 0;
  }
}

/** 매 tick마다 새로 조회한다 — 그사이 새로 접수된 건도 다음 tick부터 폴링 대상에 들어온다 */
async function pollOnce(
  supabase: ReturnType<typeof createClient>,
  baseUrl: string | undefined,
  token: string | undefined,
  appBaseUrl: string | undefined,
): Promise<{ checked: number; done: number; errored: number; pending: number }> {
  const mockDone = await finalizeMockDue(supabase);
  const since = new Date(Date.now() - BATCH_WINDOW_HOURS * 3600_000).toISOString();

  // 순번은 모의 행까지 포함한 모든 pending을 created_at 순으로 매긴다.
  const { data: rankRows } = await supabase
    .from("new_applications")
    .select("lookup_id, created_at")
    .eq("status", "pending")
    .gte("created_at", since)
    .order("created_at", { ascending: true })
    .limit(200);
  if (rankRows && rankRows.length > 0) {
    await updateQueueRanks(
      supabase,
      rankRows.map((r) => ({
        lookupId: r.lookup_id as string,
        createdAt: r.created_at as string,
        modelTaskId: r.lookup_id as string,
        regionFallbackApplied: false,
      })),
    );
  }

  if (!baseUrl || !token) return { checked: 0, done: mockDone, errored: 0, pending: 0 };

  const { data, error } = await supabase
    .from("new_applications")
    .select(
      "lookup_id, created_at, model_task_id, region_fallback_applied, retried_at, input_query",
    )
    .eq("status", "pending")
    .is("mock_ready_at", null)
    .gte("created_at", since)
    .order("created_at", { ascending: true })
    .limit(BATCH_LIMIT);
  if (error || !data || data.length === 0) {
    return { checked: 0, done: mockDone, errored: 0, pending: 0 };
  }

  const targets: PollTarget[] = data.map((r) => ({
    lookupId: r.lookup_id as string,
    createdAt: r.created_at as string,
    modelTaskId: (r.model_task_id as string | null) ?? (r.lookup_id as string),
    regionFallbackApplied: Boolean(r.region_fallback_applied),
    retriedAt: (r.retried_at as string | null) ?? undefined,
    inputQuery: (r.input_query as Record<string, unknown> | null) ?? undefined,
  }));
  const results = await pollMany(supabase, baseUrl, token, targets, appBaseUrl);
  return {
    checked: targets.length,
    done: mockDone + results.filter((r) => r.written === "done").length,
    errored: results.filter((r) => r.written === "error").length,
    pending: results.filter((r) => r.written === null).length,
  };
}

/**
 * ~55초 동안 5초 간격으로 `pollOnce`를 반복한다. pg_cron 트리거(1분)와 트리거 사이를
 * 채우는 것이 목적이다. 응답을 이미 보낸 뒤 `EdgeRuntime.waitUntil`로 실행되므로
 * 여기서 던지는 예외는 아무도 보지 않는다 — 그래서 tick 단위로 잡아 다음 tick을 살린다.
 */
async function runLoop(
  supabase: ReturnType<typeof createClient>,
  baseUrl: string | undefined,
  token: string | undefined,
  appBaseUrl: string | undefined,
): Promise<void> {
  try {
    for (let tick = 0; tick < LOOP_TICKS; tick++) {
      try {
        await pollOnce(supabase, baseUrl, token, appBaseUrl);
      } catch {
        // 이번 tick만 건너뛴다 — 다음 tick이 다시 시도한다.
      }
      if (tick < LOOP_TICKS - 1) await sleep(TICK_MS);
    }
  } finally {
    await releaseLock(supabase);
  }
}

Deno.serve(async () => {
  const baseUrl = Deno.env.get("MODEL_API_URL");
  const token = Deno.env.get("MODEL_API_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  // 소재지 폴백 재제출 때만 쓴다(`/api/score` 호출용) — 없으면 폴백을 그냥 건너뛰고
  // 기존 error 확정 경로로 간다. 시작 게이트에는 넣지 않는다: 이 값이 없다고 해서
  // 폴링 자체(결과 수집)를 막을 이유가 없다.
  const appBaseUrl = Deno.env.get("APP_BASE_URL");

  // MODEL_USER_ID는 더 이상 보지 않는다 — 서버가 봉투에서 거부한다(위 참조).
  // MODEL_API_URL/KEY가 없어도 모의 모드 확정·순번 계산은 돌아야 하므로 게이트에서 뺀다.
  if (!supabaseUrl || !serviceKey) {
    return Response.json({ error: "설정 누락: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY" }, { status: 503 });
  }

  const supabase = createClient(supabaseUrl, serviceKey);

  const locked = await acquireLock(supabase);
  if (!locked) {
    // 이전 실행이 아직 도는 중 — 정상이다. 새 실행을 겹쳐 만들지 않고 그냥 끝낸다.
    return Response.json({ skipped: true, reason: "이전 실행이 아직 진행 중" });
  }

  /*
    락을 잡은 실행마다(=매 분 한 번) 딱 한 번 돈다 — 5초 루프 안에서 반복할 이유가 없다.
    응답을 보내기 전에 동기로 끝낸다: UPDATE 한 번이라 응답 지연에 영향이 없고, 이 만료
    처리를 놓치는 호출이 없어야 한다(놓치면 그 행은 다음 1분까지 계속 pending으로 보인다).
  */
  const expired = await expireOrphanedPending(supabase);

  // 응답은 즉시 보낸다. 실제 폴링 루프는 waitUntil로 응답 이후에도 계속된다 —
  // 그래야 pg_net의 왕복 타임아웃이 루프 전체 시간을 기다릴 필요가 없다.
  EdgeRuntime.waitUntil(runLoop(supabase, baseUrl, token, appBaseUrl));
  return Response.json({ started: true, ticks: LOOP_TICKS, tickMs: TICK_MS, expired });
});
