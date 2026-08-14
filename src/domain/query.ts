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
import type { CaseResult, MatchQuery, ScoringRequest } from "./types";
import { bandOfAge, bandOfAmount, bandOfSales } from "./bands";

/**
 * 비교 입력 → 저장·제출용 요청. null 수치는 필드를 아예 빼서 보낸다.
 *
 * `region`(사업장 소재지)은 `MatchQuery`에 없다 — 통계 조회의 키가 아니라 표시·저장용이기
 * 때문이다(설계 §5.4의 REGIONS 주석). 대신 폼에서 고른 값을 여기로 따로 넘긴다.
 * MatchQuery에 넣지 않는 이유: 통계 타입에 통계와 무관한 필드가 섞이면 "이것도 비교 기준인가"
 * 하는 오해가 생긴다.
 */
export function scoringRequestOf(q: MatchQuery, extra?: { region?: string }): ScoringRequest {
  return {
    ...(extra?.region ? { region: extra.region } : {}),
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
 * `industryKey`가 없는 옛 행(이번 변경 이전 접수분)은 복원할 수 없으므로 null을 반환한다.
 */
export function matchQueryOf(input: ScoringRequest): MatchQuery | null {
  if (!input.industryKey || !input.fundType) return null;
  return {
    industryGroup: input.industryGroup,
    industryKey: input.industryKey,
    industryName: input.industryName ?? input.industryKey,
    fundType: input.fundType,
    bizAgeBand: input.bizAgeBand,
    salesBand: input.salesBand,
    amountBand: input.amountBand,
    bizAgeYears: input.bizAgeYears ?? null,
    salesManwon: input.salesManwon ?? null,
    amountManwon: input.amountManwon ?? null,
  };
}

/**
 * 심사 결과 1건 → 비교 입력 (담당자 화면).
 *
 * 밴드는 실제 수치에서 파생한다(`bands.ts` 재사용) — `CaseResult`에는 밴드가 없기 때문이다.
 * 연매출이 결측이면 **구간 대표값으로 폴백하지 않고 null을 그대로 둔다**: 담당자 화면에서
 * 폴백하면 남의 매출을 지어내 결정 근거로 제시하는 셈이다(신청자 화면과 다른 규칙).
 *
 * `industryKey`는 원본 5자리 코드라 taxonomy에 없을 수 있다 — 조회 전에
 * `resolveIndustryKey`(adapters/taxonomy.ts)를 거쳐야 한다. 여기서는 원본을 그대로 담는다.
 */
export function matchQueryOfCase(c: CaseResult): MatchQuery | null {
  if (!c.industryKey || !c.fundType) return null;
  const age = c.bizAgeYears ?? null;
  const sales = c.salesManwon ?? null;
  const amount = c.amountManwon;
  return {
    industryGroup: c.industryGroup ?? "",
    industryKey: c.industryKey,
    industryName: c.industryName,
    fundType: c.fundType,
    // 밴드는 표시·폴백용이라 값이 없으면 첫 밴드를 두되, 수치가 null이면 비교에서 제외되므로
    // 이 밴드가 비교 결과에 영향을 주지 않는다.
    bizAgeBand: age != null ? bandOfAge(age) : "lt1",
    salesBand: sales != null ? bandOfSales(sales) : "lt15k",
    amountBand: bandOfAmount(amount),
    bizAgeYears: age,
    salesManwon: sales,
    amountManwon: amount,
  };
}
