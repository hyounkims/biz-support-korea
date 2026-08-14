/**
 * 표시용 라벨과 색상 토큰 정의.
 *
 * **업종 목록은 여기 없다.** 업종그룹·세부업종은 `detail-stats.json`(extract.py 산출물)이
 * 유일한 정의처이며 `adapters/taxonomy.ts`로 읽는다 — 코드에 업종명을 적었더니 전체의
 * 39.2%만 덮는 상태로 드리프트했다(설계 §9.2 ②).
 *
 * 밴드 경계·대표값은 `domain/bands.ts`에 있고, 아래 라벨은 그 경계와 짝이 맞아야 한다.
 */
import type { Grade, Verdict } from "./types";

export interface BandOption {
  key: string;
  label: string;
}

/** 업력 구간 — 경계 유지(실측 분포 12.4/30.7/35.2/21.7%로 이미 고름) */
export const BIZ_AGE_BANDS: BandOption[] = [
  { key: "lt1", label: "1년 미만" },
  { key: "y1_3", label: "1~3년" },
  { key: "y3_7", label: "3~7년" },
  { key: "ge7", label: "7년 이상" },
];

/** 연매출 구간 — 실데이터 스케일로 재조정(구 경계는 최상단에 50.7% 쏠림, 설계 §9.2 ③) */
export const SALES_BANDS: BandOption[] = [
  { key: "lt15k", label: "1.5억 미만" },
  { key: "k15_30", label: "1.5억~3억" },
  { key: "k30_70", label: "3억~7억" },
  { key: "ge70", label: "7억 이상" },
];

/** 희망금액 구간 — 구 최상단 `ge4k`에 59.3%가 몰려 4천만 이상을 둘로 쪼갰다 */
export const AMOUNT_BANDS: BandOption[] = [
  { key: "lt2k", label: "2천만원 미만" },
  { key: "k2_4", label: "2천만~4천만" },
  { key: "k4_6", label: "4천만~6천만" },
  { key: "ge6k", label: "6천만원 이상" },
];

/**
 * 사업장 소재지 — 17개 시·도.
 *
 * 이건 하드코딩해도 안전하다(업종 목록과 달리). 이유:
 *   (a) 통계 조회의 키가 아니다 — 표시·저장용이라 데이터와 문자열이 어긋나도 표본 0건이 되지 않는다
 *   (b) 원천 `사업장소재지`는 시/군/구 수준 자유 형식으로 **512종**이고 표기가 섞여 있다
 *       ("경기 화성시" vs "경기도 화성시"). 마스킹된 주소 조각 같은 값도 섞여 있어
 *       그대로 드롭다운에 노출할 수 없다.
 *   (c) 17개 시·도는 행정 구역이라 데이터와 무관하게 안정적이다
 */
export const REGIONS: string[] = [
  "서울특별시",
  "부산광역시",
  "대구광역시",
  "인천광역시",
  "광주광역시",
  "대전광역시",
  "울산광역시",
  "세종특별자치시",
  "경기도",
  "강원특별자치도",
  "충청북도",
  "충청남도",
  "전북특별자치도",
  "전라남도",
  "경상북도",
  "경상남도",
  "제주특별자치도",
];

/**
 * 판정 표시 라벨 + 색상 토큰 — **체험으로 접수된 신규 건 전용**.
 *
 * ⚠ **과거 이력(`client_results`)에는 절대 쓰지 않는다.** 그 42,655건은 전부 승인·실행된
 * 건이므로 "승인 유력/거절 유력"을 붙이면 통과된 건이 판정된 것처럼 읽힌다.
 * 과거 건에는 아래 `RISK_BAND_STYLE`(위험도 낮음/중간/높음)을 쓴다 (설계 §9.3 ⑨).
 *
 * **"자동승인/자동거절"이라는 표현도 쓰지 않는다.** 모형 판정은 참고 자료일 뿐이고
 * 최종 결정은 담당자가 직접 한다 — "자동"이라고 쓰면 시스템이 사람 없이 결정한다는
 * 뜻으로 읽혀 사실과 다르다. 그래서 "승인 유력 / 거절 유력"처럼 **경향**으로만 표기한다.
 *
 * 데이터(`자동판정`)의 값 자체는 그대로 두고 표시 라벨만 바꾼다 —
 * 모델링 존과의 스키마 계약(§5.2)을 건드리지 않기 위해서다.
 */
export const VERDICT_STYLE: Record<
  Verdict,
  { label: string; banner: string; badge: string; text: string; hint: string }
> = {
  자동승인: {
    label: "승인 유력",
    banner: "bg-emerald-50 border-emerald-200",
    badge: "bg-emerald-100 text-emerald-700",
    text: "text-emerald-700",
    hint: "모형이 위험도를 낮게 본 구간입니다. 승인 여부는 담당자가 서류를 직접 확인한 뒤 결정합니다.",
  },
  담당자검토: {
    label: "담당자 검토",
    banner: "bg-amber-50 border-amber-200",
    badge: "bg-amber-100 text-amber-700",
    text: "text-amber-700",
    hint: "허용 기준선에 가까워 담당자가 더 자세히 살펴보는 구간입니다.",
  },
  자동거절: {
    label: "거절 유력",
    banner: "bg-rose-50 border-rose-200",
    badge: "bg-rose-100 text-rose-700",
    text: "text-rose-700",
    hint: "모형이 위험도를 높게 본 구간입니다. 다만 모형이 보지 못한 사정이 있을 수 있어 담당자가 직접 확인합니다.",
  },
};

/**
 * 모형 위험구간 표시 — **과거 이력(client_results) 전용**.
 *
 * 같은 `자동판정` 컬럼이지만 대상에 따라 의미가 다르다:
 *   신규 접수건 → 모형의 **사전 판정** (`VERDICT_STYLE`, "승인 유력" 등)
 *   과거 이력   → 모형의 **사후 위험 구간** (여기, "위험도 높음" 등)
 * 과거 건은 이미 실행이 끝난 건이라 판정할 대상이 아니고, 대신 **실제 결말**을 함께 보여준다.
 */
export const RISK_BAND_STYLE: Record<
  Verdict,
  { label: string; badge: string; text: string }
> = {
  자동승인: {
    label: "위험도 낮음",
    badge: "bg-emerald-100 text-emerald-700",
    text: "text-emerald-700",
  },
  담당자검토: {
    label: "위험도 중간",
    badge: "bg-amber-100 text-amber-700",
    text: "text-amber-700",
  },
  자동거절: {
    label: "위험도 높음",
    badge: "bg-rose-100 text-rose-700",
    text: "text-rose-700",
  },
};

/** 실제 결말 배지 — 과거 이력에만 붙는다 */
export const OUTCOME_STYLE = {
  defaulted: { badge: "bg-rose-100 text-rose-700" },
  normal: { badge: "bg-slate-200 text-slate-700" },
} as const;

/**
 * 과거 이력 화면에 항상 붙이는 고지 — 이 데이터가 무엇인지 오해하지 않게.
 */
export const PAST_CASE_NOTICE =
  "이 건은 과거에 승인·실행된 대출입니다. 표시된 위험도는 모형이 사후에 다시 평가한 값이며 당시 심사 결과가 아닙니다.";

/** 판정 배지 호버 툴팁 — 어디에 표시되든 같은 문구를 쓴다 */
export const HUMAN_REVIEW_TOOLTIP =
  "모든 심사는 담당자가 직접 합니다. 이 표시는 모형이 본 경향일 뿐이어서 실제 결과와 다를 수 있습니다.";

/** 결과 화면 본문에 넣는 강조 문구 */
export const HUMAN_REVIEW_NOTICE =
  "이 결과는 최종 결정이 아닙니다. 모든 신청은 담당자가 서류와 사업 상황을 직접 확인한 뒤 심사하며, 모형 판정은 담당자가 참고하는 자료 중 하나입니다.";

/** 등급별 색상 (스펙트럼 바) */
export const GRADE_COLOR: Record<Grade, string> = {
  A: "bg-emerald-500",
  B: "bg-lime-500",
  C: "bg-yellow-500",
  D1: "bg-orange-500",
  D2: "bg-orange-600",
  E: "bg-rose-600",
};
