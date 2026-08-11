/**
 * 신규 신청 어댑터 — L2 (설계 §4.5 new_applications) + 비동기 스코어링(웹훅 콜백).
 *
 * 흐름:
 *   1) lookupId 발급 → /api/score 로 FastAPI에 "제출"만 시도 (콜백 URL 동봉, 응답은 즉시 옴)
 *   2) 제출 성공 → "pending" 행 저장 → 화면은 폴링하며 대기
 *   3) 제출 실패(모델 서버 미가용) → 버킷 폴백으로 즉시 계산 → "done" 행 저장 (기존과 동일 UX)
 *   4) FastAPI가 나중에 /api/score-callback 으로 결과를 보내면 그 행이 "done"/"error"로 갱신됨
 */
import type { CaseResult, ScoringRequest } from "../domain/types";
import { bucketScoringAdapter, newLookupId } from "./scoring";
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

/** FastAPI에 비동기 제출만 시도 — 계산 완료를 기다리지 않는다. 수락 여부만 반환 */
async function tryRemoteSubmit(lookupId: string, req: ScoringRequest): Promise<boolean> {
  try {
    const res = await fetch("/api/score", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lookupId, ...req }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** 조건 입력 → 접수(제출 또는 즉시 폴백) → 조회번호 반환. 결과는 나중에 getApplicationRow로 조회 */
export async function submitApplication(req: ScoringRequest): Promise<{ lookupId: string }> {
  const lookupId = newLookupId();
  const accepted = await tryRemoteSubmit(lookupId, req);

  if (accepted) {
    const { error } = await supabase.from("new_applications").insert({
      lookup_id: lookupId,
      input_query: req,
      result: null,
      status: "pending",
    });
    if (error) throw new Error(`신청 접수에 실패했습니다: ${error.message}`);
    return { lookupId };
  }

  // 폴백: 모델 서버 미가용 — 버킷 대표값으로 즉시 완료 처리
  const result = await bucketScoringAdapter.score(req, lookupId);
  const { error } = await supabase.from("new_applications").insert({
    lookup_id: lookupId,
    input_query: req,
    result,
    status: "done",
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
