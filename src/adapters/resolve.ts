/**
 * 병합 조회 — 화면은 데이터 출처(정적 JSON vs Supabase)를 모른다 (설계 §4.5).
 * 정적 결과가 있으면 이의제기 상태만 Supabase에서 얹어 합치고,
 * 정적에 없으면(=신규 신청 건) Supabase new_applications에서 조회한다.
 */
import type { CaseResult } from "../domain/types";
import { staticLookupAdapter } from "./lookup";
import { getApplication } from "./applications";
import { supabase } from "./supabaseClient";

export async function resolveCase(lookupId: string): Promise<CaseResult | null> {
  const staticResult = await staticLookupAdapter.getByLookupId(lookupId);
  if (staticResult) {
    const { data: appeal } = await supabase
      .from("appeals")
      .select("status, created_at")
      .eq("lookup_id", lookupId)
      .maybeSingle();
    return {
      ...staticResult,
      status: appeal
        ? { kind: "appealed", appealedAt: appeal.created_at }
        : { kind: "auto" },
    };
  }
  return getApplication(lookupId);
}
