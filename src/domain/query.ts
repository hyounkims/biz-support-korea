/**
 * MatchQuery ↔ ScoringRequest 변환의 단일 정의처.
 *
 * 두 타입은 거의 같은 정보를 담지만 용도가 다르다:
 *   - `MatchQuery`      — 통계 비교 입력 (화면 안에서만 씀, 수치는 null 허용)
 *   - `ScoringRequest`  — 모델 서버·DB 계약 (설계 §5.3, 수치는 optional)
 *
 * 왕복 변환이 두 군데 이상에 흩어지면 필드 하나가 조용히 누락된다 —
 * 실제로 `industryKey`가 빠지면 결과 화면에서 비교를 복원할 수 없다.
 */
import type { MatchQuery, ScoringRequest } from "./types";
import { pick } from "../i18n/lang";
import { adaptersDict } from "../i18n/dict/adapters";
import { bandOfAge, bandOfAmount, bandOfSales } from "./bands";

/**
 * `MatchQuery`에 없지만 스코어링에는 필요한 값들.
 *
 * 여기 있는 것들의 공통점: **통계 비교의 키가 아니다.** 소재지는 표시·저장용이고,
 * 신용점수·3개년 매출·정책자금 이력은 모델 피처 전용이다(집단 평균 비교에 쓰지 않는다).
 * `MatchQuery`에 섞으면 "이것도 비교 기준인가" 하는 오해가 생긴다.
 */
export interface ScoringExtras {
  region?: string;
  creditBand?: string;
  creditScore?: number | null;
  salesY1Manwon?: number;
  salesY2Manwon?: number;
  salesY3Manwon?: number;
  priorFundHistory?: "none" | "onTime" | "delinquent";

  /**
   * ---- 심사 신청 필수 항목 (2026-08-18, `/apply`) ----
   * 조건 입력만으로는 모형 8요인 중 4개만 채워진다. 실제 심사를 받는 시점에 나머지를
   * 전부 받는다(`domain/applyForm.ts`). 통계 비교에는 쓰이지 않으므로 여기 둔다.
   */
  /** SOHO신용평점. `creditScore`와 같은 이유로 "모름"이면 **null**(2026-08-19) */
  sohoScore?: number | null;
  /** 표준산업분류코드 5자리. rollup 업종은 사용자가 검색해 고른 값이다 */
  industryCode?: string;
  /** 총납입대상원금(원). 원천 컬럼이 원 단위라 그 단위로 받는다 */
  principalWon?: number;
  /** 개업일자 YYYYMM */
  openedYm?: string;
  /** 사업장소유구분 — 데이터에 있는 값만(임차/자가) */
  ownershipType?: string;
  /** 상시근로자수. **0명이 정상값**이다(전체의 43%) */
  employeeCount?: number;
}

/**
 * 비교 입력 → 저장·제출용 요청. null 수치는 필드를 아예 빼서 보낸다.
 *
 * `region`(사업장 소재지)은 `MatchQuery`에 없다 — 통계 조회의 키가 아니라 표시·저장용이기
 * 때문이다(설계 §5.4의 REGIONS 주석). 대신 폼에서 고른 값을 여기로 따로 넘긴다.
 * MatchQuery에 넣지 않는 이유: 통계 타입에 통계와 무관한 필드가 섞이면 "이것도 비교 기준인가"
 * 하는 오해가 생긴다.
 */
export function scoringRequestOf(q: MatchQuery, extra?: ScoringExtras): ScoringRequest {
  const { region, ...scoringOnly } = extra ?? {};
  return {
    ...(region ? { region } : {}),
    // 선택 입력은 들어온 것만 싣는다 — 안 고른 항목을 기본값으로 채워 보내면
    // 서버가 "사용자가 이 값을 답했다"로 읽는다(설계 §9.3 ⑥).
    ...scoringOnly,
    industryGroup: q.industryGroup,
    industryKey: q.industryKey,
    industryName: q.industryName,
    fundType: q.fundType,
    bizAgeBand: q.bizAgeBand,
    salesBand: q.salesBand,
    amountBand: q.amountBand,
    ...(q.bizAgeYears != null ? { bizAgeYears: q.bizAgeYears } : {}),
    ...(q.salesManwon != null ? { salesManwon: q.salesManwon } : {}),
    ...(q.amountManwon != null ? { amountManwon: q.amountManwon } : {}),
  };
}

/**
 * 저장된 신청 조건 → 비교 입력. 새로고침·URL 재방문 시 비교를 복원하는 경로다.
 *
 * `industryKey`가 없는 옛 행(그 필드를 보내기 전에 접수된 건)도 **버리지 않는다** —
 * `industryGroup`만 있어도 폴백 사다리가 업종그룹 단위 통계까지 내려가 비교가 가능하고,
 * 화면에는 근거 레벨이 "업종그룹"으로 표기되어 거친 비교임이 드러난다.
 * 둘 다 없으면 기준 집단을 찾을 수 없어 null을 반환한다.
 */
/**
 * `MatchQuery`의 업력·연매출·희망금액을 더 정확한 값으로 덮어쓴다.
 *
 * `/apply`(3단계)는 1단계 조건(구간 대표값)을 원금·매출·개업일자로 **근사해 미리
 * 채우고**, 사용자가 정확한 값으로 고치도록 안내한다(`applyForm.ts`의 "프리필은 근사임을
 * 밝힌다" 참조). 그런데 좌측 내비 "2. 유사 집단 비교"가 그 고친 값을 무시하고 1단계의
 * 옛 근사값을 그대로 쓰면, 방금 5천만원으로 고친 희망금액이 되돌아간 화면엔 1단계의
 * 구간 대표값(예: 1천만원)으로 보이는 오류가 난다. 덮어쓸 값이 없으면(아직 그 칸을
 * 못 봤거나 비어 있으면) 원래 값을 그대로 둔다 — 폼이 덜 채워졌다고 비교가 깨지면 안 된다.
 */
export function matchQueryWithOverrides(
  base: MatchQuery,
  overrides: {
    bizAgeYears?: number | null;
    salesManwon?: number | null;
    amountManwon?: number | null;
  },
): MatchQuery {
  const { bizAgeYears, salesManwon, amountManwon } = overrides;
  return {
    ...base,
    bizAgeYears: bizAgeYears ?? base.bizAgeYears,
    salesManwon: salesManwon ?? base.salesManwon,
    amountManwon: amountManwon ?? base.amountManwon,
    // 밴드도 새 값에 맞춰 다시 구한다 — 안 그러면 나중에 1단계로 또 돌아갔을 때
    // "고른 구간"과 "입력한 수치"가 어긋나 헛된 ⚠(구간 불일치) 경고가 뜬다.
    bizAgeBand: bizAgeYears != null ? bandOfAge(bizAgeYears) : base.bizAgeBand,
    salesBand: salesManwon != null ? bandOfSales(salesManwon) : base.salesBand,
    amountBand: amountManwon != null ? bandOfAmount(amountManwon) : base.amountBand,
  };
}

export function matchQueryOf(input: ScoringRequest): MatchQuery | null {
  if (!input.fundType) return null;
  if (!input.industryKey && !input.industryGroup) return null;
  return {
    industryGroup: input.industryGroup,
    industryKey: input.industryKey ?? "",
    industryName: input.industryName ?? input.industryKey ?? pick(adaptersDict).industryUnset,
    fundType: input.fundType,
    bizAgeBand: input.bizAgeBand,
    salesBand: input.salesBand,
    amountBand: input.amountBand,
    bizAgeYears: input.bizAgeYears ?? null,
    salesManwon: input.salesManwon ?? null,
    amountManwon: input.amountManwon ?? null,
  };
}
