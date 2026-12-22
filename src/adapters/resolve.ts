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
import type { CaseOutcome, CaseResult, ScoringRequest } from "../domain/types";
import { staticLookupAdapter } from "./lookup";
import { getApplicationRow, type StaffDecision } from "./applications";
import { supabase } from "./supabaseClient";
import { pick } from "../i18n/lang";
import { adaptersDict } from "../i18n/dict/adapters";

/**
 * 결과의 출처. 화면이 라벨을 고르는 기준이다 —
 *   `pastCase`    = client_results에서 온 과거 실행 건 → 위험구간 + 실제 결말로 표기
 *   `application` = 체험으로 접수된 신규 건 → "신속/일반/정밀심사 대상"으로 표기
 * 예전에는 `inputQuery` 유무로 암묵 추론했는데, 두 라벨을 섞으면 안 되므로 명시한다.
 */
export type ResultOrigin = "pastCase" | "application";

export type ResolveOutcome =
  | {
      kind: "ready";
      result: CaseResult;
      origin: ResultOrigin;
      /** 과거 건(pastCase)의 실행 후 실제 결말. 신규 접수건에는 없다 */
      outcome?: CaseOutcome;
      /**
       * 담당자가 내린 최종 결정. 있으면 **모형 트랙보다 이것이 우선**이다 —
       * 트랙은 "얼마나 자세히 볼지"이고 이건 실제 결론이다.
       * 이 값이 없어서 신청자 화면의 진행 패널이 5단계(담당자 검토)에서 영원히 멈춰 있었다.
       */
      decision?: StaffDecision;
      inputQuery?: ScoringRequest;
      /** 소재지 폴백 재제출을 썼는가 — 신청자 화면은 이 값만 보고 "범위를 넓혔다"고 안내한다 */
      regionFallbackApplied?: boolean;
      /** en 화면인데 영문 사본이 아직 없어 한국어 원문을 보여 주는 중 */
      translationPending?: boolean;
    }
  /** createdAt: 접수 시각 — 화면이 "예상 N분"이 아니라 **실제 경과 시간**을 보여주기 위해 필요하다. */
  | {
      kind: "pending";
      inputQuery: ScoringRequest;
      regionFallbackApplied?: boolean;
      /**
       * 모델 서버가 준 실제 대기 순번(모르면 null). `queuePosition`(우리 DB의 pending
       * 카운트)과는 정의가 다르다 — 이 값이 오면 화면은 이걸 우선한다(설계 §5.2).
       * `model-poll` 배치 루프가 5초 간격으로 적어 두며, 브라우저는 이 3초 DB 폴링으로만
       * 읽는다(모델 서버에 직접 묻지 않는다).
       *
       * ⚠ 2026-08-20 현재 실제 모델 서버는 이 값을 거의/전혀 내려주지 않는다 — 화면은
       * 아래 `queueRank`를 폴백으로 쓴다.
       */
      serverQueuePosition: number | null;
      /**
       * 로컬(우리 DB) 대기 순번 — `model-poll`이 같은 5초 루프 안에서 pending 목록 순서로
       * 계산해 둔 값이다(정체 건은 null). `serverQueuePosition`이 없을 때 화면이 이걸 쓴다.
       */
      queueRank: number | null;
      /** mock 모드 결과 예약 시각(ISO), 아니면 null */
      mockReadyAt: string | null;
      createdAt: string;
    }
  | {
      kind: "error";
      message: string;
      inputQuery?: ScoringRequest;
      regionFallbackApplied?: boolean;
      translationPending?: boolean;
    }
  | { kind: "not_found" };

export async function resolveCase(lookupId: string): Promise<ResolveOutcome> {
  const curated = await staticLookupAdapter.getCuratedByLookupId(lookupId);
  if (curated) {
    const staticResult = curated.result;
    // 대표 사례(정적)는 체험자가 입력한 조건이 아니므로 inputQuery가 없다 —
    // 결과 화면의 비교 섹션은 이 경우 렌더되지 않는다.
    const { data: appeal } = await supabase
      .from("appeals")
      .select("status, created_at")
      .eq("lookup_id", lookupId)
      .maybeSingle();
    return {
      kind: "ready",
      origin: "pastCase",
      outcome: curated.outcome,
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
      serverQueuePosition: row.serverQueuePosition,
      queueRank: row.queueRank,
      mockReadyAt: row.mockReadyAt,
      createdAt: row.createdAt,
      regionFallbackApplied: row.regionFallbackApplied,
    };
  }
  if (row.status === "error") {
    return {
      kind: "error",
      message: row.errorMessage ?? pick(adaptersDict).scoringError,
      inputQuery: row.inputQuery,
      regionFallbackApplied: row.regionFallbackApplied,
      translationPending: row.translationPending,
    };
  }
  if (!row.result) {
    return {
      kind: "error",
      message: pick(adaptersDict).emptyResult,
      inputQuery: row.inputQuery,
      regionFallbackApplied: row.regionFallbackApplied,
      translationPending: row.translationPending,
    };
  }
  // 모델 서버 응답엔 industryGroup이 없을 수 있어, 신청 당시 입력 조건에서 보충한다
  // (업종 PD 분포 비교 화면용).
  return {
    kind: "ready",
    origin: "application",
    regionFallbackApplied: row.regionFallbackApplied,
    translationPending: row.translationPending,
    result: {
      ...row.result,
      industryGroup: row.result.industryGroup ?? row.inputQuery.industryGroup,
    },
    decision: row.decision ?? undefined,
    inputQuery: row.inputQuery,
  };
}
