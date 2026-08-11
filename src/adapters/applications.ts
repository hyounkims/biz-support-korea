/**
 * 신규 신청 어댑터 — L2 (설계 §4.5 new_applications) + 비동기 스코어링(웹훅 콜백).
 *
 * 흐름:
 *   1) lookupId 발급 → /api/score 로 FastAPI에 "제출" 요청 (콜백 URL 동봉)
 *   2) 결과와 무관하게 항상 "pending" 행 저장 → 화면은 폴링하며 "심사 중" 표시
 *   3) FastAPI가 실제로 계산을 끝내고 /api/score-callback 으로 결과를 보내야만
 *      그 행이 "done"/"error"로 갱신된다 — 클라이언트에서 임의로 즉시 완료 처리하지 않는다
 *      (모델 서버 미가용 시에도 가짜 결과를 만들지 않고 계속 "심사 중"으로 남긴다).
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

/** FastAPI에 비동기 제출 시도 — 계산 완료를 기다리지 않는다. 실패해도 접수 자체는 진행한다 */
async function tryRemoteSubmit(lookupId: string, req: ScoringRequest): Promise<void> {
  try {
    await fetch("/api/score", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lookupId, ...req }),
    });
  } catch {
    // best-effort — 제출 실패해도 아래에서 pending 접수는 그대로 진행한다.
  }
}

/** 조건 입력 → 접수(항상 pending) → 조회번호 반환. 결과는 서버 콜백 이후 getApplicationRow로 조회 */
export async function submitApplication(req: ScoringRequest): Promise<{ lookupId: string }> {
  const lookupId = newLookupId();
  await tryRemoteSubmit(lookupId, req);

  const { error } = await supabase.from("new_applications").insert({
    lookup_id: lookupId,
    input_query: req,
    result: null,
    status: "pending",
  });
  if (error) throw new Error(`신청 접수에 실패했습니다: ${error.message}`);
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
