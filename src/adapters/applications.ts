/**
 * 신규 신청 어댑터 — L2 (설계 §4.5 new_applications).
 * 스코어링 결과를 Supabase에 저장하고 조회번호로 재조회한다.
 * 스코어링 산출은 scoring 어댑터에 위임 — 서버 스코어링 교체 시 이 파일은 무변경.
 */
import type { CaseResult, ScoringRequest } from "../domain/types";
import { bucketScoringAdapter } from "./scoring";
import { supabase } from "./supabaseClient";

/** 조건 입력 → 즉석 스코어링 → 저장 → 결과 반환 (조회번호 발급됨) */
export async function submitApplication(req: ScoringRequest): Promise<CaseResult> {
  const result = await bucketScoringAdapter.score(req);
  const { error } = await supabase.from("new_applications").insert({
    lookup_id: result.lookupId,
    input_query: req,
    result,
  });
  if (error) {
    throw new Error(`신청 접수에 실패했습니다: ${error.message}`);
  }
  return result;
}

/** 저장된 신규 신청 건 조회 */
export async function getApplication(lookupId: string): Promise<CaseResult | null> {
  const { data, error } = await supabase
    .from("new_applications")
    .select("result")
    .eq("lookup_id", lookupId)
    .maybeSingle();
  if (error || !data) return null;
  return data.result as CaseResult;
}
