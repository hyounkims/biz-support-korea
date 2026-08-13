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

export interface ApplicationRow {
  lookupId: string;
  status: ApplicationStatus;
  result: CaseResult | null;
  errorMessage: string | null;
  inputQuery: ScoringRequest;
  createdAt: string;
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

/** 신규 신청 건 1개 조회 (상태 포함 — 화면 폴링용) */
export async function getApplicationRow(lookupId: string): Promise<ApplicationRow | null> {
  const { data, error } = await supabase
    .from("new_applications")
    .select("lookup_id, result, input_query, status, error_message, created_at")
    .eq("lookup_id", lookupId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    lookupId: data.lookup_id,
    status: data.status as ApplicationStatus,
    result: data.result as CaseResult | null,
    errorMessage: data.error_message,
    inputQuery: data.input_query as ScoringRequest,
    createdAt: data.created_at,
  };
}

/**
 * 담당자용 신규 신청 큐 — 접수 최신순.
 * RLS select 정책이 `using (true)`라 anon 키로 전체 조회가 허용된다(설계 §4.5).
 */
export async function getApplicationQueue(): Promise<ApplicationRow[]> {
  const { data, error } = await supabase
    .from("new_applications")
    .select("lookup_id, result, input_query, status, error_message, created_at")
    .order("created_at", { ascending: false });
  if (error || !data) return [];
  return data.map((r) => ({
    lookupId: r.lookup_id,
    status: r.status as ApplicationStatus,
    result: r.result as CaseResult | null,
    errorMessage: r.error_message,
    inputQuery: r.input_query as ScoringRequest,
    createdAt: r.created_at,
  }));
}
