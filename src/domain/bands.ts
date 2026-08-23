/**
 * 숫자 ↔ 구간(밴드) 변환의 유일한 정의처 (설계 §5.4-(3)).
 *
 * 밴드는 **비교의 기준이 아니다.** 비교·추천은 사용자가 입력한 실제 수치로 한다.
 * 밴드가 남아 있는 이유는 세 가지뿐이다:
 *   (a) 폼 셀렉트 표시 — 대략적인 규모를 빠르게 고르는 용도
 *   (b) 숫자 미입력 시 대표값 폴백 (representativeOf)
 *   (c) 기존 ScoringRequest 계약 유지 (모델 서버가 밴드 키를 받고 있을 수 있음)
 *
 * 경계와 대표값은 전부 실데이터(42,655건)에서 뽑았다 — extract.py가 빌드마다
 * "밴드 경계 참고 분위수"를 출력하므로, 데이터가 교체되면 그 출력으로 재조정할 것.
 */
import { AMOUNT_BANDS, BIZ_AGE_BANDS, SALES_BANDS } from "./constants";

/** 밴드 정의: [키, 상한(미포함)]. 마지막 밴드의 상한은 Infinity */
type BandEdges = readonly (readonly [string, number])[];

/**
 * 업력(년) — 현행 경계 유지. 실측 분포가 이미 고르다: 12.4 / 30.7 / 35.2 / 21.7%
 */
const AGE_EDGES: BandEdges = [
  ["lt1", 1],
  ["y1_3", 3],
  ["y3_7", 7],
  ["ge7", Infinity],
] as const;

/**
 * 연매출(만원) — **재조정됨**. mock 시절 경계(5천만/1.5억/3억)는 최상단 구간에 50.7%가
 * 몰려 구분 기능을 못 했다(설계 §9.2 ③). 새 경계 1.5억/3억/7억의 실측 분포:
 * 27.1 / 22.1 / 27.3 / 23.4%
 */
const SALES_EDGES: BandEdges = [
  ["lt15k", 15000],
  ["k15_30", 30000],
  ["k30_70", 70000],
  ["ge70", Infinity],
] as const;

/**
 * 희망금액(만원) — **재조정됨**. 기존 최상단 `ge4k`(4천만 이상)에 59.3%가 몰려 있어
 * 4천만 이상을 둘로 쪼갰다. 하위 두 키(lt2k/k2_4)는 의미가 그대로라 유지한다.
 * 새 경계 2천/4천/6천의 실측 분포: 10.3 / 30.4 / 29.5 / 29.8%
 */
const AMOUNT_EDGES: BandEdges = [
  ["lt2k", 2000],
  ["k2_4", 4000],
  ["k4_6", 6000],
  ["ge6k", Infinity],
] as const;

/**
 * 밴드별 대표값 — 각 구간의 **실제 중위값**이다(임의의 구간 중앙값이 아니다).
 * 숫자를 입력하지 않은 사용자의 비교 기준으로 쓰이므로 실측이어야 한다.
 */
const AGE_REPRESENTATIVE: Record<string, number> = {
  lt1: 0.7,
  y1_3: 1.8,
  y3_7: 4.6,
  ge7: 11,
};

const SALES_REPRESENTATIVE: Record<string, number> = {
  lt15k: 8166,
  k15_30: 21574,
  k30_70: 44883,
  ge70: 121823,
};

const AMOUNT_REPRESENTATIVE: Record<string, number> = {
  lt2k: 1000,
  k2_4: 3000,
  k4_6: 5000,
  ge6k: 7000,
};

/**
 * 폼 placeholder **화면 힌트 전용** 값 — 실측 중위값(예: 21,574만원)이 아니라 사람이
 * 보기 좋은 근사값이다(사용자 결정: 힌트는 깔끔하게, 계산은 그대로).
 *
 * ⚠ **이 값은 계산에 쓰이지 않는다.** 값을 비워둔 채 제출하면 여전히 `representativeAge`/
 * `representativeSales`(실측 중위값)가 쓰인다 — 그래서 화면 힌트와 실제 비교·심사에 쓰인
 * 값이 미세하게 달라질 수 있다(예: 힌트 "2년" / 실제 계산 1.8년). 희망금액은 대표값 자체가
 * 이미 깔끔한 값이라(1000/3000/5000/7000) 별도 힌트 맵이 없다.
 */
const AGE_DISPLAY: Record<string, number> = {
  lt1: 0.5,
  y1_3: 2,
  y3_7: 5,
  ge7: 10,
};

const SALES_DISPLAY: Record<string, number> = {
  lt15k: 10000,
  k15_30: 20000,
  k30_70: 50000,
  ge70: 100000,
};

function bandOf(edges: BandEdges, value: number): string {
  for (const [key, upper] of edges) {
    if (value < upper) return key;
  }
  return edges[edges.length - 1][0];
}

export function bandOfAge(years: number): string {
  return bandOf(AGE_EDGES, years);
}

export function bandOfSales(manwon: number): string {
  return bandOf(SALES_EDGES, manwon);
}

export function bandOfAmount(manwon: number): string {
  return bandOf(AMOUNT_EDGES, manwon);
}

/** 숫자 미입력 시 폴백값. 알 수 없는 키면 첫 밴드의 대표값 */
export function representativeAge(band: string): number {
  return AGE_REPRESENTATIVE[band] ?? AGE_REPRESENTATIVE[AGE_EDGES[0][0]];
}

export function representativeSales(band: string): number {
  return SALES_REPRESENTATIVE[band] ?? SALES_REPRESENTATIVE[SALES_EDGES[0][0]];
}

export function representativeAmount(band: string): number {
  return AMOUNT_REPRESENTATIVE[band] ?? AMOUNT_REPRESENTATIVE[AMOUNT_EDGES[0][0]];
}

/**
 * 입력값 확정 — 숫자가 있으면 그대로, 없으면 밴드 대표값.
 * 화면(폼)과 어댑터가 같은 규칙을 쓰게 하려고 여기 둔다.
 */
export function resolveAge(years: number | null, band: string): number {
  return years != null && years > 0 ? years : representativeAge(band);
}

export function resolveSales(manwon: number | null, band: string): number {
  return manwon != null && manwon > 0 ? manwon : representativeSales(band);
}

export function resolveAmount(manwon: number | null, band: string): number {
  return manwon != null && manwon > 0 ? manwon : representativeAmount(band);
}

/**
 * 입력한 숫자에서 파생된 밴드가 사용자가 고른 밴드와 다른지 — 폼의 ⚠ 표시용.
 * 숫자를 입력하지 않았으면 불일치가 아니다(폴백이 정상 동작).
 */
export function bandMismatch(
  value: number | null,
  selectedBand: string,
  derive: (v: number) => string,
): boolean {
  if (value == null || value <= 0) return false;
  return derive(value) !== selectedBand;
}

/**
 * 폼 placeholder용 문자열. 단위는 입력칸 우측에 따로 붙으므로 여기서는 숫자만 낸다.
 *
 * 업력·연매출은 `*_DISPLAY`(화면용 근사값)를 쓴다 — 비워두고 제출했을 때 실제로 쓰이는
 * 값(`representativeAge`/`representativeSales`, 실측 중위값)과 **다를 수 있다**(위
 * `AGE_DISPLAY` 주석 참조). 희망금액은 대표값 자체가 이미 깔끔해 그대로 쓴다.
 */
export function placeholderAge(band: string): string {
  return String(AGE_DISPLAY[band] ?? Math.round(representativeAge(band)));
}

export function placeholderSales(band: string): string {
  return String(SALES_DISPLAY[band] ?? Math.round(representativeSales(band)));
}

export function placeholderAmount(band: string): string {
  return String(Math.round(representativeAmount(band)));
}

/** 라벨 조회 — 밴드 키 → 사람이 읽는 문구 */
export function ageBandLabel(key: string): string {
  return BIZ_AGE_BANDS.find((b) => b.key === key)?.label ?? key;
}

export function salesBandLabel(key: string): string {
  return SALES_BANDS.find((b) => b.key === key)?.label ?? key;
}

export function amountBandLabel(key: string): string {
  return AMOUNT_BANDS.find((b) => b.key === key)?.label ?? key;
}
