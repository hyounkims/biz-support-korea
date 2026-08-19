/**
 * 신규 신청 어댑터 — L2 (설계 §4.5 new_applications) + 비동기 스코어링(웹훅 콜백).
 *
 * 흐름 (순서가 중요하다):
 *   1) lookupId 발급 → **먼저 "pending" 행을 저장**한다
 *   2) 그다음 /api/score 로 모델 서버에 제출한다 — **await하지 않는다**
 *   3) 모델 서버가 계산을 끝내고 /api/score-callback 으로 결과를 보내야만 그 행이
 *      "done"/"error"로 갱신된다. 클라이언트에서 임의로 완료 처리하지 않는다
 *      (모델 서버 미가용 시에도 가짜 결과를 만들지 않고 계속 "심사 중"으로 남긴다).
 *
 * 왜 저장을 먼저 하는가:
 *   - 제출을 먼저 하면 콜백이 insert보다 먼저 도착할 수 있고, 그러면 콜백의 UPDATE가
 *     0건 매칭돼 **결과가 영구히 유실**된다(행은 pending으로 남는다).
 *   - 제출 fetch가 매달리면(모델 서버 무응답) 그만큼 접수·화면 전환이 늦어진다.
 *     화면은 결과를 기다리지 않고 통계 비교를 먼저 보여줘야 하므로(설계 §7.1)
 *     제출은 fire-and-forget으로 두고 타임아웃을 건다.
 */
import type { CaseResult, ScoringRequest } from "../domain/types";
import { supabase } from "./supabaseClient";
import {
  isStoredTipaResult,
  mapTipaResult,
  type ProviderText,
} from "./modelResult";

export type ApplicationStatus = "pending" | "done" | "error";

/** 담당자 결정 — 상태만 저장한다(사유·이력 없음, 마이그레이션 0006) */
export type StaffDecision = "approved" | "rejected" | "held";

export const DECISION_LABEL: Record<StaffDecision, string> = {
  approved: "승인 확정",
  rejected: "거절 확정",
  held: "보류",
};

export interface ApplicationRow {
  lookupId: string;
  status: ApplicationStatus;
  result: CaseResult | null;
  /**
   * 모델 서버가 생성한 자연어(message/explanation/disclaimer).
   * **신청자 화면에 내보내지 않는다** — 담당자 참고용이다(설계 §9.3 ⑫).
   */
  providerText: ProviderText | null;
  /**
   * 서버 `risk_band`를 심사 트랙으로 확정하지 못한 경우의 원문 라벨.
   * 그때는 경계 구간(일반심사)으로 두고 이 값을 화면에 함께 보여준다.
   */
  unknownBand: string | null;
  errorMessage: string | null;
  inputQuery: ScoringRequest;
  createdAt: string;
  /** null이면 담당자가 아직 결정하지 않았다 */
  decision: StaffDecision | null;
}

/**
 * 조회는 `select("*")`를 쓴다.
 *
 * 컬럼을 나열하면 `decision`(마이그레이션 0006)이 아직 적용되지 않은 DB에서 PostgREST가
 * 오류를 내고 **목록 전체가 실패**한다. 마이그레이션은 배포와 별도로 적용되므로 그 사이가
 * 존재한다. `*`는 컬럼 유무와 무관하게 성공하고, 없으면 `decision`이 undefined로 와
 * `toRow`가 null로 정규화한다 — 폴백 분기가 필요 없다.
 * 이 테이블에는 숨길 컬럼이 없어 `*`로 가져와도 문제되지 않는다.
 */

/** PostgREST가 "그런 컬럼 없음"으로 답했는지 — 결정 저장 실패 안내에 쓴다 */
function isMissingDecisionColumn(message: string | undefined): boolean {
  return !!message && message.includes("decision");
}

/**
 * DB 행 → 화면 타입. **결과 파싱의 유일한 지점**이라 스키마 분기를 여기 둔다.
 *
 * `result`에 두 형태가 들어올 수 있다:
 *   ① `{ schema: "tipa-v1", raw: {…} }` — 실제 모델 서버 응답을 **원본 그대로** 담은 것
 *   ② 그 밖 — 옛 형식(`CaseResult` 직접 저장). 이미 들어온 행과 정적 사례가 이 형태다
 *
 * ①을 우리 타입으로만 변환해 저장하지 않는 이유는 `modelResult.ts` 주석 참조
 * (배열 원소 형태를 아직 몰라 원본이 필요하다, 설계 §9.3 ⑰).
 */
function toRow(d: Record<string, unknown>): ApplicationRow {
  const rawResult = d.result ?? null;
  const inputQuery = d.input_query as ScoringRequest;
  let result: CaseResult | null = null;
  let providerText: ProviderText | null = null;
  let unknownBand: string | null = null;

  if (isStoredTipaResult(rawResult)) {
    // 서버 응답에는 업종명·금액 같은 표시 항목이 없다 — 신청 당시 입력값으로 채운다.
    const mapped = mapTipaResult(rawResult, {
      lookupId: d.lookup_id as string,
      fallback: {
        industryName: inputQuery?.industryName ?? inputQuery?.industryKey,
        region: inputQuery?.region,
        fundType: inputQuery?.fundType,
        amountManwon: inputQuery?.amountManwon,
        industryGroup: inputQuery?.industryGroup,
      },
    });
    if (mapped) {
      result = mapped.result;
      providerText = mapped.providerText;
      unknownBand = mapped.unknownBand;
    }
    // mapped가 null이면(확률이 없다) result를 비워 둔다 — 0%로 채우면 "위험이 없다"가 된다.
  } else {
    result = (rawResult as CaseResult | null) ?? null;
  }

  return {
    lookupId: d.lookup_id as string,
    status: d.status as ApplicationStatus,
    result,
    providerText,
    unknownBand,
    errorMessage: (d.error_message as string | null) ?? null,
    inputQuery,
    createdAt: d.created_at as string,
    decision: (d.decision as StaffDecision | null) ?? null,
  };
}

/** 기존 조회번호와 같은 형식(12자 대문자 hex)의 새 조회번호 발급 */
function newLookupId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
}

/** 제출 fetch 상한 — 모델 서버가 무응답이어도 리소스를 붙잡고 있지 않게 한다 */
const SUBMIT_TIMEOUT_MS = 10_000;

/**
 * 모델 서버에 제출 시도 — 계산 완료를 기다리지 않는다.
 * 호출부가 await하지 않으므로 실패는 여기서 조용히 삼킨다(행은 pending으로 남고
 * 화면은 "심사 중"을 계속 보여준다 — 가짜 결과를 만들지 않는 것이 원칙).
 */
function tryRemoteSubmit(lookupId: string, req: ScoringRequest): void {
  // try/catch가 필요한 이유: AbortSignal.timeout은 미지원 브라우저(Safari 16 미만)에서
  // **동기적으로** throw한다. .catch()는 반환된 promise만 덮으므로, 그대로 두면 이미 성공한
  // insert 뒤에 예외가 터져 호출부가 "접수 실패"로 오인한다(행은 존재하는데 조회번호를
  // 사용자에게 주지 못하는 최악의 상태).
  try {
    fetch("/api/score", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lookupId, ...req }),
      ...(typeof AbortSignal?.timeout === "function"
        ? { signal: AbortSignal.timeout(SUBMIT_TIMEOUT_MS) }
        : {}),
    }).catch(() => {
      // best-effort. 제출이 실패해도 접수(pending 행)는 이미 유효하다.
    });
  } catch {
    // 제출을 아예 시도하지 못한 경우 — 접수는 유효하고 화면은 "심사 중"으로 남는다.
  }
}

/** 조건 입력 → 접수(항상 pending) → 조회번호 반환. 결과는 서버 콜백 이후 getApplicationRow로 조회 */
export async function submitApplication(req: ScoringRequest): Promise<{ lookupId: string }> {
  const lookupId = newLookupId();

  // ① 먼저 저장한다 (위 주석의 콜백 경쟁·매달림 문제 방지)
  const { error } = await supabase.from("new_applications").insert({
    lookup_id: lookupId,
    input_query: req,
    result: null,
    status: "pending",
  });
  if (error) throw new Error(`신청 접수에 실패했습니다: ${error.message}`);

  // ② 그다음 제출한다 — await하지 않는다
  tryRemoteSubmit(lookupId, req);

  return { lookupId };
}

/**
 * 심사 대기 순번 — "심사 중" 옆에 몇 번째인지 보여주기 위한 값.
 *
 * 현재 출처는 **우리 DB의 pending 행 수**다(나보다 먼저 접수돼 아직 안 끝난 건 + 나 자신).
 * 모델 서버가 자기 큐의 순번을 내려주기 시작하면 이 함수의 구현만 그 값으로 교체한다
 * (호출부·화면은 무변경). 서버 순번이 우리 값보다 정확하므로 그때는 그쪽을 우선한다.
 *
 * 실패하면 null을 반환하고 화면은 순번 없이 "심사 중"만 보여준다 — 순번을 못 구했다고
 * 폴링 자체가 깨지면 안 된다.
 */
/**
 * 이 시간을 넘긴 pending은 **큐가 아니라 멈춘 건**이다.
 *
 * 모델 서버가 응답하지 못한 채 남은 행은 영구히 pending으로 남는다 — 실제로 3.4일 된
 * 행 13개가 쌓여 있는 걸 확인했다. 이 값을 창으로 써서:
 *   ① 대기 순번이 계속 부풀지 않게 하고 (`getQueuePosition`)
 *   ② 접수 게이트가 영원히 닫히지 않게 하고 (`getIntakeGate`)
 *   ③ 담당자 리스트가 "심사 중"과 "응답 지연"을 구분하게 한다 (`staff.ts`)
 */
export const STALE_PENDING_MINUTES = 30;

/** 모델 서버 처리율 가정 — 화면에 근거를 함께 표기한다("약 1분에 1건 처리 기준") */
export const MINUTES_PER_CASE = 1;

/** 이 인원을 넘으면 접수를 닫는다. 대기가 30분을 넘기지 않게 하는 값이다 */
export const INTAKE_MAX_WAITING = 30;

/** 유효 대기 창의 시작 시각 — 이 시각보다 오래된 pending은 세지 않는다 */
function staleCutoff(from: string): string {
  return new Date(new Date(from).getTime() - STALE_PENDING_MINUTES * 60_000).toISOString();
}

/**
 * 창(cutoff)을 **내 접수 시각 기준**으로 잡는다 — `Date.now()` 기준이 아니다.
 *
 * now 기준으로 잡으면 내 행이 창 밖으로 밀려나는 순간 범위가 비어 count=0이 되고,
 * `Math.max(1, 0)` 때문에 **한 시간 기다린 사람에게 "대기 1번째"가 표시된다**(더 나쁜 거짓말).
 * 내 시각 기준이면 내 행은 항상 범위에 들어가므로 순번이 1 미만으로 떨어질 수 없다.
 */
export async function getQueuePosition(createdAt: string): Promise<number | null> {
  const { count, error } = await supabase
    .from("new_applications")
    .select("lookup_id", { count: "exact", head: true })
    .eq("status", "pending")
    .lte("created_at", createdAt)
    .gte("created_at", staleCutoff(createdAt));
  if (error || count == null) return null;
  return Math.max(1, count);
}

/**
 * 카운트다운 시작값 — **테스트용 mock**이다.
 *
 * 지금 모델 서버는 자기 큐 순번을 내려주지 않는다. 서버가 주기 시작하면 그 값이 우선하고
 * 이 함수는 쓰이지 않는다(`getQueuePosition` 주석의 계약과 같다).
 *
 * `getIntakeGate`의 `waiting`과 **다른 값을 센다** — 여기는 정체 건도 포함한다:
 *   - 게이트는 정체를 빼야 한다. 안 그러면 응답 없는 pending이 접수를 영구히 막는다.
 *   - 카운트다운은 포함해야 한다. 사용자가 "현재 대기심사중인 전체를 포함해서"라고
 *     지정했고, 정체를 빼면 시작값이 1이 되어 테스트에서 아무것도 보이지 않는다.
 * 두 값이 다른 것은 의도다. 같은 함수로 합치면 한쪽이 반드시 틀린다.
 */
export async function getMockQueueStart(): Promise<number> {
  const { count, error } = await supabase
    .from("new_applications")
    .select("lookup_id", { count: "exact", head: true })
    .eq("status", "pending");
  if (error || count == null) return 1;
  return Math.max(1, count);
}

/**
 * 모델 서버 결과를 **즉시** 물어본다 — Supabase Edge Function `model-poll` 단건 모드.
 *
 * 서버가 콜백을 보내지 않으므로 누군가 `/result`를 물어봐야 결과를 알 수 있다.
 * 배경 수집은 pg_cron이 1분마다 하지만(창을 닫아도 유실 없음), 화면을 보고 있는 동안은
 * 그 주기가 모형 시간에 더해져 느껴진다. 그래서 화면이 직접 한 번씩 재촉한다.
 *
 * 폴링 로직 자체는 Edge Function에 있다 — 토큰이 브라우저로 내려오지 않고, cron과 같은
 * 코드를 쓰므로 두 경로의 처리가 갈라지지 않는다.
 *
 * 실패는 조용히 무시한다: 결과는 pg_cron이 어차피 가져오고, 화면은 DB 폴링으로 알게 된다.
 */
export interface ModelPollStatus {
  status: string;
  queuePosition: number | null;
}

export async function pokeModelPoll(lookupId: string): Promise<ModelPollStatus | null> {
  const { data, error } = await supabase.functions.invoke("model-poll", {
    body: { lookupId },
  });
  if (error || !data) return null;
  const qp = (data as { queuePosition?: unknown }).queuePosition;
  return {
    status: String((data as { status?: unknown }).status ?? "unknown"),
    queuePosition: typeof qp === "number" ? qp : null,
  };
}

export interface IntakeGate {
  /** 지금 심사 신청을 받을 수 있는가 */
  open: boolean;
  /** 유효 대기 건수 — **정체 건은 빼고 센다** */
  waiting: number;
  /** 예상 대기(분). `waiting × MINUTES_PER_CASE` — 처리율 가정이므로 화면에 근거를 밝힌다 */
  etaMin: number;
  /** 대기 수를 못 구했으면 true — 이때는 막지 않는다(모르면 열어 둔다) */
  unknown: boolean;
}

/**
 * 접수 게이트 — 대기가 너무 길면 심사 신청을 받지 않는다.
 *
 * **정체 건을 대기 인원으로 세면 안 된다.** `status = "pending"`을 그대로 세면 지금
 * 프로덕션의 3.4일 된 13건이 영구히 잡혀서, 처리량이 0인데 "예상 13분"을 표시하고
 * 게이트가 **영영 열리지 않는다.** `getQueuePosition`과 같은 창을 쓴다.
 *
 * 조회 실패 시 `unknown: true, open: true` — 대기 수를 모른다고 접수를 막으면
 * DB가 잠깐 흔들릴 때 체험 자체가 멈춘다. 막는 쪽이 아니라 여는 쪽으로 실패한다.
 */
export async function getIntakeGate(): Promise<IntakeGate> {
  const now = new Date().toISOString();
  const { count, error } = await supabase
    .from("new_applications")
    .select("lookup_id", { count: "exact", head: true })
    .eq("status", "pending")
    .gte("created_at", staleCutoff(now));
  if (error || count == null) {
    return { open: true, waiting: 0, etaMin: 0, unknown: true };
  }
  return {
    open: count < INTAKE_MAX_WAITING,
    waiting: count,
    etaMin: count * MINUTES_PER_CASE,
    unknown: false,
  };
}

/** 신규 신청 건 1개 조회 (상태 포함 — 화면 폴링용) */
export async function getApplicationRow(lookupId: string): Promise<ApplicationRow | null> {
  const { data, error } = await supabase
    .from("new_applications")
    .select("*")
    .eq("lookup_id", lookupId)
    .maybeSingle();
  if (error || !data) return null;
  return toRow(data);
}

/**
 * 담당자 결정 저장. 컬럼 단위 GRANT로 `decision`만 쓸 수 있다(마이그레이션 0006) —
 * 담당자 화면에 인증이 없어 행 전체 update를 열면 result까지 조작될 수 있기 때문이다.
 */
export async function saveDecision(
  lookupId: string,
  decision: StaffDecision,
): Promise<{ ok: boolean; message?: string }> {
  const { error } = await supabase
    .from("new_applications")
    .update({ decision })
    .eq("lookup_id", lookupId);
  if (!error) return { ok: true };
  if (isMissingDecisionColumn(error.message)) {
    return {
      ok: false,
      message:
        "결정 저장용 컬럼이 아직 없습니다. supabase/migrations/0006_staff_decision.sql을 적용해 주세요.",
    };
  }
  return { ok: false, message: `결정 저장에 실패했습니다: ${error.message}` };
}

/**
 * 담당자용 신규 신청 큐 — 접수 최신순.
 * RLS select 정책이 `using (true)`라 anon 키로 전체 조회가 허용된다(설계 §4.5).
 */
export async function getApplicationQueue(): Promise<ApplicationRow[]> {
  const { data, error } = await supabase
    .from("new_applications")
    .select("*")
    .order("created_at", { ascending: false });
  if (error || !data) return [];
  return data.map(toRow);
}
