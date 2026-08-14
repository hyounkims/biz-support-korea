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

function toRow(d: Record<string, unknown>): ApplicationRow {
  return {
    lookupId: d.lookup_id as string,
    status: d.status as ApplicationStatus,
    result: (d.result as CaseResult | null) ?? null,
    errorMessage: (d.error_message as string | null) ?? null,
    inputQuery: d.input_query as ScoringRequest,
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
const STALE_PENDING_MINUTES = 30;

/**
 * 창(cutoff)을 **내 접수 시각 기준**으로 잡는다 — `Date.now()` 기준이 아니다.
 *
 * now 기준으로 잡으면 내 행이 창 밖으로 밀려나는 순간 범위가 비어 count=0이 되고,
 * `Math.max(1, 0)` 때문에 **한 시간 기다린 사람에게 "대기 1번째"가 표시된다**(더 나쁜 거짓말).
 * 내 시각 기준이면 내 행은 항상 범위에 들어가므로 순번이 1 미만으로 떨어질 수 없다.
 */
export async function getQueuePosition(createdAt: string): Promise<number | null> {
  // 오래된 pending은 큐가 아니라 "멈춘 건"이다 — 모델 서버가 응답하지 못한 채 남은 행은
  // 영구히 pending으로 남아 순번을 계속 부풀린다(실제로 이틀 전 행이 남아 있는 걸 확인).
  const cutoff = new Date(
    new Date(createdAt).getTime() - STALE_PENDING_MINUTES * 60_000,
  ).toISOString();
  const { count, error } = await supabase
    .from("new_applications")
    .select("lookup_id", { count: "exact", head: true })
    .eq("status", "pending")
    .lte("created_at", createdAt)
    .gte("created_at", cutoff);
  if (error || count == null) return null;
  return Math.max(1, count);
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
