/**
 * 병합 조회 — 화면은 데이터 출처(정적 JSON vs Supabase)를 모른다 (설계 §4.5).
 * 정적 결과가 있으면 이의제기 상태만 Supabase에서 얹어 합치고,
 * 정적에 없으면(=신규 신청 건) Supabase new_applications에서 조회한다.
 * 신규 신청은 비동기 스코어링이라 pending/error 상태가 있을 수 있다.
 *
 * `inputQuery`를 함께 반환하는 이유: 결과 화면의 통계 비교 섹션이 신청 당시 입력값
 * (업력·매출·금액 수치)을 필요로 한다. 화면 전환 시 nav state로 넘기지만 새로고침하면
 * 사라지고, localStorage는 금지돼 있다(설계 §11) — DB의 input_query가 유일한 복원 경로다.
 * pending 상태에서도 반환해야 한다: 심사 중에도 비교는 보여야 하므로.
 */
import type { CaseResult, ScoringRequest } from "../domain/types";
import { staticLookupAdapter } from "./lookup";
import { getApplicationRow, getQueuePosition } from "./applications";
import { supabase } from "./supabaseClient";

export type ResolveOutcome =
  | { kind: "ready"; result: CaseResult; inputQuery?: ScoringRequest }
  /**
   * queuePosition: 심사 대기 순번(구하지 못하면 null).
   * createdAt: 접수 시각 — 화면이 "예상 N분"이 아니라 **실제 경과 시간**을 보여주기 위해 필요하다.
   */
  | {
      kind: "pending";
      inputQuery: ScoringRequest;
      queuePosition: number | null;
      createdAt: string;
    }
  | { kind: "error"; message: string; inputQuery?: ScoringRequest }
  | { kind: "not_found" };

export async function resolveCase(lookupId: string): Promise<ResolveOutcome> {
  const staticResult = await staticLookupAdapter.getByLookupId(lookupId);
  if (staticResult) {
    // 대표 사례(정적)는 체험자가 입력한 조건이 아니므로 inputQuery가 없다 —
    // 결과 화면의 비교 섹션은 이 경우 렌더되지 않는다.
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
  if (row.status === "pending") {
    return {
      kind: "pending",
      inputQuery: row.inputQuery,
      queuePosition: await getQueuePosition(row.createdAt),
      createdAt: row.createdAt,
    };
  }
  if (row.status === "error") {
    return {
      kind: "error",
      message: row.errorMessage ?? "심사 중 오류가 발생했습니다.",
      inputQuery: row.inputQuery,
    };
  }
  if (!row.result) {
    return {
      kind: "error",
      message: "결과 데이터가 비어 있습니다.",
      inputQuery: row.inputQuery,
    };
  }
  // 모델 서버 응답엔 industryGroup이 없을 수 있어, 신청 당시 입력 조건에서 보충한다
  // (업종 PD 분포 비교 화면용).
  return {
    kind: "ready",
    result: {
      ...row.result,
      industryGroup: row.result.industryGroup ?? row.inputQuery.industryGroup,
    },
    inputQuery: row.inputQuery,
  };
}
