/**
 * 병합 조회 — 화면은 데이터 출처(정적 JSON vs Supabase)를 모른다 (설계 §4.5).
 * 정적 결과가 있으면 이의제기 상태만 Supabase에서 얹어 합치고,
 * 정적에 없으면(=신규 신청 건) Supabase new_applications에서 조회한다.
 * 신규 신청은 비동기 스코어링이라 pending/error 상태가 있을 수 있다.
 */
import type { CaseResult } from "../domain/types";
import { staticLookupAdapter } from "./lookup";
import { getApplicationRow } from "./applications";
import { supabase } from "./supabaseClient";

export type ResolveOutcome =
  | { kind: "ready"; result: CaseResult }
  | { kind: "pending" }
  | { kind: "error"; message: string }
  | { kind: "not_found" };

export async function resolveCase(lookupId: string): Promise<ResolveOutcome> {
  const staticResult = await staticLookupAdapter.getByLookupId(lookupId);
  if (staticResult) {
    const { data: appeal } = await supabase
      .from("appeals")
      .select("status, created_at")
      .eq("lookup_id", lookupId)
      .maybeSingle();
    return {
      kind: "ready",
      result: {
        ...staticResult,
        status: appeal
          ? { kind: "appealed", appealedAt: appeal.created_at }
          : { kind: "auto" },
      },
    };
  }

  const row = await getApplicationRow(lookupId);
  if (!row) return { kind: "not_found" };
  if (row.status === "pending") return { kind: "pending" };
  if (row.status === "error") {
    return { kind: "error", message: row.errorMessage ?? "심사 중 오류가 발생했습니다." };
  }
  if (!row.result) {
    return { kind: "error", message: "결과 데이터가 비어 있습니다." };
  }
  // FastAPI 응답엔 industryGroup이 없을 수 있어, 신청 당시 입력 조건에서 보충한다
  // (업종 분포 비교 화면 §DistributionChart 용).
  return {
    kind: "ready",
    result: {
      ...row.result,
      industryGroup: row.result.industryGroup ?? row.inputQuery.industryGroup,
    },
  };
}
