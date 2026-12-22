/**
 * 스코어링 제출 프록시 — 모델 서버 `POST /model`.
 *
 * ## 계약 (proxy.tipa-gpu.nhncloud.com)
 *
 *   요청  POST /model   Authorization: Bearer {TOKEN}
 *         { task_id, input: {한글 10개 + id}, options }   ← **user_id를 넣으면 422**
 *   응답  202 {task_id, input_id, status:"queued"}  |  409 이미 존재
 *
 * 명세서에는 body에 `user_id`가 있었지만 실제 서버는 거부한다(2026-08-19 실서버 확인).
 * 필수는 `task_id`·`input`뿐이고 `options`는 허용된다.
 * `task_id`는 `^[A-Za-z0-9][A-Za-z0-9_-]*$`(최대 128자)여야 한다 — 조회번호는 12자 대문자
 * hex라 통과한다(`applications.ts`의 `newLookupId`).
 *
 * **결과는 콜백으로 오지 않는다.** `POST /results`를 폴링해야 한다 —
 * 그 일은 Supabase Edge Function `model-poll`이 맡는다(브라우저·pg_cron 두 경로).
 * 이 함수는 "접수"만 한다.
 *
 * ## ⚠ `ScoringRequest`를 스프레드하지 않는다
 *
 * 서버는 **정의되지 않은 입력 필드가 하나라도 있으면 422**를 낸다(`additionalProperties:
 * false`). 우리 `ScoringRequest`에는 통계 비교용 필드(밴드·업종그룹 등)가 20개 넘게 들어 있어
 * 그대로 보내면 전 건 실패한다. 반대로 **정의된 12개는 하나라도 빠져도 422**다 — 값이 없으면
 * 키를 빼는 게 아니라 `null`을 보내야 한다. 두 방향 모두
 * `src/domain/modelRequest.ts`(`INPUT_FIELDS` / `REQUIRED_FIELDS`)가 담당한다.
 * 필드를 늘릴 때는 서버 스키마(`GET /openapi.json`)를 먼저 확인할 것.
 *
 * ## 실패를 조용히 삼키지 않는다
 *
 * 예전에는 클라이언트가 fire-and-forget으로 호출해 422·401·타임아웃이 **아무 기록도 남기지
 * 않았다.** 그래서 정체된 행이 아무 단서를 주지 않았다. 이제 응답을 보고 행에 기록한다:
 *
 *   202 · 409  → pending 유지 (409는 "이미 큐에 있다" = 재제출의 정상 경로)
 *   401 · 422  → status='error' + 사유. **우리 요청이 잘못됐으니 기다려도 결과가 없다**
 *   5xx · 타임아웃 → pending 유지 + error_message만. Redis/Celery가 살아날 수 있다
 *
 * "status를 덮지 않는다"는 원칙의 예외를 4xx로 한정하는 이유: 그 원칙은 늦게 도착할 결과를
 * 보존하려는 것인데, 4xx는 접수 자체가 안 됐으므로 보존할 것이 없다.
 *
 * `new_applications.error_message`는 행마다 최신 값 하나만 남는다 — 4xx·5xx·네트워크
 * 실패 전부 `model_api_error_log`에도 별도로 쌓는다(`logModelApiError`). 언제 무슨 요청을
 * 보냈고 서버가 정확히 뭐라 답했는지 이력으로 남기기 위해서다(2026-08-20 신설,
 * `0012_model_api_error_log.sql`). 성공은 기록하지 않는다.
 *
 * 필요 환경변수 (Vercel):
 *   MODEL_API_URL   — 모델 서버 베이스 URL (현재: http://proxy.tipa-gpu.nhncloud.com:30167)
 *   MODEL_API_KEY   — Bearer 토큰
 *   VITE_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY — 실패 기록용
 *
 * (`MODEL_USER_ID`는 이제 어디에서도 쓰지 않는다 — 제출·조회 양쪽 봉투가 모두 거부한다.)
 */
import { createClient } from "@supabase/supabase-js";
/*
  입력 조립은 `src/domain/modelRequest.ts`에 있다. 여기 두지 않는 이유:
  `api/*.ts`는 어느 tsconfig의 include에도 없어 **npm run build가 타입검사하지 않는다.**
  이 매핑이 어긋나면 전 건 422인데 배포 후에야 알게 된다 — src에 두면 타입검사와
  단위 검증(scripts/check-model-contract.mts)이 둘 다 걸린다.

  ⚠ **`.js` 확장자를 빼면 안 된다.** Vercel은 `api/`를 ESM(`moduleResolution: node16`)으로
  컴파일해서 상대 경로에 확장자를 요구한다(TS2835). 확장자 없이 배포하면 빌드는
  "성공"으로 끝나고 **런타임에만 FUNCTION_INVOCATION_FAILED**가 난다 — `vercel build`
  로그에 TS2835가 찍히는데도 빌드가 통과하므로 배포 전에 알아채기 어렵다.
  `src/` 안에서는 Vite가 확장자 없는 경로를 쓰므로 이 규칙은 api 쪽에만 해당한다.
*/
import { buildModelInput } from "../src/domain/modelRequest.js";
import { buildMockResult } from "../src/domain/mockModel.js";

function serviceClient() {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

/** 행에 실패를 기록한다. `hard`면 status를 error로 덮는다(=결과가 오지 않는다) */
async function record(lookupId: string, message: string, hard: boolean) {
  const supabase = serviceClient();
  if (!supabase) return;
  await supabase
    .from("new_applications")
    .update(hard ? { status: "error", error_message: message } : { error_message: message })
    .eq("lookup_id", lookupId);
}

/**
 * 모델 서버 호출이 실패했을 때만 남기는 이력(`0012_model_api_error_log.sql`).
 *
 * `record()`와 다른 점: `record()`는 `new_applications` 행에 **최신 값 하나만** 덮어써서
 * 재시도가 여러 번이면 이전 실패가 사라진다. 이 로그는 append-only라 "언제부터 안
 * 됐는지"를 사후에 볼 수 있다 — 2026-08-20에 모델 서버가 통째로 죽었을 때 그걸 알 방법이
 * 없었다. 성공 호출은 기록하지 않는다(전량 기록은 이 규모에서 실익이 없다).
 */
async function logModelApiError(entry: {
  lookupId: string;
  taskId: string;
  requestBody: unknown;
  httpStatus: number | null;
  responseBody: string | null;
  errorMessage: string;
  endpoint?: string;
}) {
  const supabase = serviceClient();
  if (!supabase) return;
  await supabase.from("model_api_error_log").insert({
    source: "api/score",
    endpoint: entry.endpoint ?? "/model",
    task_ids: [entry.taskId],
    lookup_id: entry.lookupId,
    request_body: entry.requestBody,
    http_status: entry.httpStatus,
    response_body: entry.responseBody?.slice(0, 2000) ?? null,
    error_message: entry.errorMessage,
  });
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "POST만 허용됩니다." });
    return;
  }

  const mock = process.env.MODEL_MODE === "mock";
  const baseUrl = process.env.MODEL_API_URL;
  const token = process.env.MODEL_API_KEY;
  // MODEL_USER_ID는 쓰지 않는다 — `/model`도 `/results`도 봉투의 user_id를 거부한다(위 참조).
  // mock 모드는 모델 서버를 부르지 않으므로 URL/KEY가 필요 없다.
  if (!mock && (!baseUrl || !token)) {
    res.status(503).json({
      error: "모델 서버 설정이 없습니다.",
      detail: "MODEL_API_URL / MODEL_API_KEY 환경변수를 확인해 주세요.",
    });
    return;
  }

  // taskId·regionOverride는 model-poll의 소재지 폴백 재제출 전용 — 일반 접수(`applications.ts`
  // `tryRemoteSubmit`)는 이 둘을 보내지 않으므로 항상 undefined다.
  const { lookupId, taskId, regionOverride, ...scoringReq } = req.body ?? {};
  if (!lookupId) {
    res.status(422).json({ error: "lookupId가 필요합니다." });
    return;
  }
  if (regionOverride) scoringReq.region = regionOverride;

  /*
    제출 전 자체 검증 — 필수 8개가 없으면 서버를 두드리지 않는다.
    `/apply` 이전에 접수된 건들(추가 정보 없음)이 여기 걸린다. 서버에 보내면 확실히 422이고,
    그때는 사용자에게 "스키마 오류"로 보인다. 우리가 먼저 판단해 정확한 안내를 남긴다.
    (신용점수 2종은 2026-08-19부터 필수에서 빠졌다 — `domain/modelRequest.ts` 참조.)
  */
  // 폴백 재제출은 taskId가 lookupId와 다르다 — input.id도 같이 바꿔 서버로 나가는
  // task_id·input.id가 항상 짝을 맞추게 한다(원래 설계와 같은 불변식).
  const effectiveTaskId = taskId || lookupId;
  const built = buildModelInput(effectiveTaskId, scoringReq);
  if (built.missing) {
    const msg = `추가 정보 없이 접수된 건입니다. 다시 신청해 주세요. (없는 항목: ${built.missing.join(", ")})`;
    await record(lookupId, msg, true);
    res.status(422).json({ error: msg, missing: built.missing });
    return;
  }

  if (mock) {
    // 모델 서버 없이 데모 결과를 만들어 공용 대기열(mock_enqueue)에 넣는다. model-poll이
    // mock_ready_at이 지난 행을 done으로 확정한다. 저장 형태는 result와 같은 봉투다.
    const supabase = serviceClient();
    if (!supabase) {
      res.status(503).json({
        error: "Supabase 설정이 없습니다.",
        detail: "VITE_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 환경변수를 확인해 주세요.",
      });
      return;
    }
    const secs = Number(process.env.MOCK_SECONDS ?? 10);
    const seconds = Number.isFinite(secs) && secs > 0 ? secs : 10;
    const ko = buildMockResult(scoringReq as any, lookupId, "ko");
    const en = buildMockResult(scoringReq as any, lookupId, "en");
    const { data, error } = await supabase.rpc("mock_enqueue", {
      p_lookup_id: lookupId,
      p_result: { schema: "tipa-v1", raw: ko },
      p_result_en: { schema: "tipa-v1", raw: en },
      p_seconds: seconds,
    });
    if (error) {
      const msg = `mock 대기열 등록 실패: ${error.message}`;
      await record(lookupId, msg, false);
      await logModelApiError({
        lookupId,
        taskId: effectiveTaskId,
        requestBody: null,
        httpStatus: null,
        responseBody: null,
        errorMessage: msg,
        endpoint: "mock_enqueue",
      });
      res.status(503).json({ error: msg });
      return;
    }
    res.status(202).json({ ok: true, mock: true, readyAt: data });
    return;
  }

  const envelope = {
    /*
      ⚠ **`user_id`를 넣지 않는다.** 받은 API 명세에는 body에 `user_id`가 있었지만
      실제 서버는 `POST /model`에서 그것을 거부한다:
        422 {"type":"extra_forbidden","loc":["body","user_id"]}
      빈 body로 찔러 확인한 필수 필드는 **`task_id`·`input` 둘뿐**이고 `options`는 허용된다.
      호출자 식별은 Bearer 토큰으로 한다. 조회 쪽(`POST /results`)도 마찬가지로
      `additionalProperties: false`라 `user_id`를 넣으면 거부한다.
    */
    // task_id로 조회번호를 그대로 쓴다 — /results가 이 값으로 조회하므로 따로 저장할
    // 컬럼이 필요 없다. 같은 건을 재제출하면 409 {"detail":"Task ID already exists"}가
    // 온다 — "이미 큐에 있다"는 뜻이다. (OpenAPI는 202·422만 적어 두었지만 실서버는
    // 409를 낸다. 2026-08-19 재제출로 확인 — 아래 409 분기를 지우면 안 된다.)
    task_id: effectiveTaskId,
    input: built.input,
    options: { skip_counterfactual: false },
  };

  try {
    const upstream = await fetch(`${baseUrl!}/model`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token!}`,
      },
      body: JSON.stringify(envelope),
    });

    const bodyText = await upstream.text();

    // 202 정상 / 409 이미 접수됨 — 둘 다 폴링으로 이어진다.
    if (upstream.ok || upstream.status === 202 || upstream.status === 409) {
      res.status(202).json({ ok: true, upstreamStatus: upstream.status });
      return;
    }

    // 4xx = 우리 요청이 잘못됐다. 기다려도 결과가 오지 않으므로 error로 확정한다.
    if (upstream.status >= 400 && upstream.status < 500) {
      const msg =
        upstream.status === 401
          ? "모형 서버 인증에 실패했습니다(토큰 확인 필요)."
          : `모형 서버가 요청을 거부했습니다 (${upstream.status}): ${bodyText.slice(0, 500)}`;
      await record(lookupId, msg, true);
      await logModelApiError({
        lookupId,
        taskId: effectiveTaskId,
        requestBody: envelope,
        httpStatus: upstream.status,
        responseBody: bodyText,
        errorMessage: msg,
      });
      res.status(upstream.status).json({ error: msg });
      return;
    }

    // 5xx = 서버 쪽 일시 장애. pending을 유지해 늦게 오는 결과를 잃지 않는다.
    const msg = `모형 서버 오류 (${upstream.status}): ${bodyText.slice(0, 300)}`;
    await record(lookupId, msg, false);
    await logModelApiError({
      lookupId,
      taskId: effectiveTaskId,
      requestBody: envelope,
      httpStatus: upstream.status,
      responseBody: bodyText,
      errorMessage: msg,
    });
    res.status(503).json({ error: msg });
  } catch (err) {
    // 네트워크 자체가 실패한 경우 — 응답이 없으므로 httpStatus·responseBody는 null이다.
    // 2026-08-20에 모델 서버가 통째로 죽었을 때(TCP는 연결되나 응답 없음) 이 경로로 잡힌다.
    const msg = `모형 서버 호출 실패: ${err instanceof Error ? err.message : String(err)}`;
    await record(lookupId, msg, false);
    await logModelApiError({
      lookupId,
      taskId: effectiveTaskId,
      requestBody: envelope,
      httpStatus: null,
      responseBody: null,
      errorMessage: msg,
    });
    res.status(503).json({ error: msg });
  }
}
