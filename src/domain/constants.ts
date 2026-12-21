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
import { pick } from "../i18n/lang";
import { domainDict } from "../i18n/dict/domain";

const d = () => pick(domainDict);

export interface BandOption {
  key: string;
  label: string;
}

/** 업력 구간 — 경계 유지(실측 분포 12.4/30.7/35.2/21.7%로 이미 고름) */
export const BIZ_AGE_BANDS: BandOption[] = [
  { key: "lt1", get label() { return d().bands.bizAge.lt1; } },
  { key: "y1_3", get label() { return d().bands.bizAge.y1_3; } },
  { key: "y3_7", get label() { return d().bands.bizAge.y3_7; } },
  { key: "ge7", get label() { return d().bands.bizAge.ge7; } },
];

/** 연매출 구간 — 실데이터 스케일로 재조정(구 경계는 최상단에 50.7% 쏠림, 설계 §9.2 ③) */
export const SALES_BANDS: BandOption[] = [
  { key: "lt15k", get label() { return d().bands.sales.lt15k; } },
  { key: "k15_30", get label() { return d().bands.sales.k15_30; } },
  { key: "k30_70", get label() { return d().bands.sales.k30_70; } },
  { key: "ge70", get label() { return d().bands.sales.ge70; } },
];

/** 희망금액 구간 — 구 최상단 `ge4k`에 59.3%가 몰려 4천만 이상을 둘로 쪼갰다 */
export const AMOUNT_BANDS: BandOption[] = [
  { key: "lt2k", get label() { return d().bands.amount.lt2k; } },
  { key: "k2_4", get label() { return d().bands.amount.k2_4; } },
  { key: "k4_6", get label() { return d().bands.amount.k4_6; } },
  { key: "ge6k", get label() { return d().bands.amount.ge6k; } },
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
 * 심사 트랙 표시 — **화면에 나가는 유일한 구간 어휘다.**
 *
 * 모형이 하는 일은 승인·거절 예측이 아니라 **어느 정도로 꼼꼼히 볼지를 나누는 것**이고
 * 실제 결정은 담당자가 한다(설계 §1.1-4). 그래서 판정이 아니라 트랙으로 표기한다:
 *
 *   자동승인   → 신속심사 (위험도 낮음, 과거 실측 부실률 7.3%)
 *   담당자검토 → 일반심사 (경계 구간, 21.1%)
 *   자동거절   → 정밀심사 (위험도 높음, 66.7%)
 *
 * **쓰지 않는 표현**: "승인 유력 / 거절 유력"(모형이 결정한다는 뜻으로 읽힌다),
 * "자동승인 / 자동거절 / 자동판정"(사람 없이 처리된다는 뜻으로 읽힌다).
 * 데이터(`자동판정`) 값은 그대로 두고 표시 라벨만 바꾼다 — 모델링 존과의
 * 스키마 계약(§5.2)을 건드리지 않기 위해서다.
 *
 * ## 라벨이 두 형태인 이유 — 시제
 *
 * 같은 구간이 대상에 따라 다른 것을 뜻한다:
 *   - `newLabel` "정밀심사 **대상**" — 신규 접수건. 앞으로 어떻게 볼지
 *   - `pastLabel` "정밀심사 **구간**" — 과거 이력. 지금 기준이라면 여기에 해당한다는 뜻
 *
 * 과거 42,655건은 **전부 승인·실행된 건이고 이 트랙 체계로 심사된 것이 아니다**(§9.3 ⑨).
 * 두 형태를 호출부에서 조립하면 이 구분이 곧 흐트러진다 — 어휘가 갈라졌던 것이
 * 애초에 이 문제의 원인이었으므로 상수에 함께 둔다.
 */
export const REVIEW_TRACK_STYLE: Record<
  Verdict,
  {
    /** 트랙명 단독 (표 행 라벨 등) */
    track: string;
    /** 신규 접수건용 — 앞으로 어떻게 볼지 */
    newLabel: string;
    /** 과거 이력용 — 지금 기준이라면 어느 구간인지 */
    pastLabel: string;
    banner: string;
    badge: string;
    text: string;
    hint: string;
  }
> = {
  자동승인: {
    get track() { return d().track.자동승인.track; },
    get newLabel() { return d().track.자동승인.newLabel; },
    get pastLabel() { return d().track.자동승인.pastLabel; },
    banner: "bg-emerald-50 border-emerald-200",
    badge: "bg-emerald-100 text-emerald-700",
    text: "text-emerald-700",
    get hint() { return d().track.자동승인.hint; },
  },
  담당자검토: {
    get track() { return d().track.담당자검토.track; },
    get newLabel() { return d().track.담당자검토.newLabel; },
    get pastLabel() { return d().track.담당자검토.pastLabel; },
    banner: "bg-amber-50 border-amber-200",
    badge: "bg-amber-100 text-amber-700",
    text: "text-amber-700",
    get hint() { return d().track.담당자검토.hint; },
  },
  자동거절: {
    get track() { return d().track.자동거절.track; },
    get newLabel() { return d().track.자동거절.newLabel; },
    get pastLabel() { return d().track.자동거절.pastLabel; },
    banner: "bg-rose-50 border-rose-200",
    badge: "bg-rose-100 text-rose-700",
    text: "text-rose-700",
    // 실제 부실률은 여기 적지 않는다 — 값이 하드코딩되면 데이터와 어긋난다.
    // 구체 수치는 stats.json에서 읽는 `composeTrackNotice`의 precedent가 말한다.
    get hint() { return d().track.자동거절.hint; },
  },
};

/**
 * 담당자 **결정**(승인/거절/보류) 배지 색 — 트랙 색과 **의도적으로 구분**한다.
 * 결정은 트랙이 아니다: 트랙은 "얼마나 자세히 볼지"였고 결정은 실제 결론이다.
 * 그래서 `REVIEW_TRACK_STYLE.badge`(-100/-700 연한 톤)와 다른 -600/white 진한 톤을 쓴다.
 *
 * ## 왜 여기 있는가
 *
 * 예전에는 화면마다 따로 정의돼 있었고, 검토 리스트(`StaffHome`)는 아예 정의가 없어서
 * **단계 배지 색(결정 완료=emerald)에 결정 라벨("거절 확정")을 얹어 버렸다** — 색은
 * `stage`에서, 글자는 `decision`에서 와 두 축이 어긋난 버그였다(거절인데 초록). 한 곳에
 * 모아 그 갈래를 없앤다 — `TrackBadge`가 문구를 한 컴포넌트로 모은 것과 같은 이유다.
 *
 * ⚠ `REVIEW_TRACK_STYLE.badge`의 토큰을 복사해 오지 말 것 — 색이 겹치는 순간
 * "결정은 트랙이 아니다"가 화면에서 다시 무너진다.
 */
export const DECISION_STYLE: Record<
  "approved" | "rejected" | "held",
  { banner: string; badge: string }
> = {
  approved: { banner: "bg-emerald-50 border-emerald-300", badge: "bg-emerald-600 text-white" },
  rejected: { banner: "bg-rose-50 border-rose-300", badge: "bg-rose-600 text-white" },
  held: { banner: "bg-slate-50 border-slate-300", badge: "bg-slate-600 text-white" },
};

/**
 * 과거 데이터에 트랙 라벨을 쓸 때 붙이는 시점 단서.
 *
 * 표 행 라벨과 CSV 헤더에도 들어가야 한다 — 발표 자료에 붙여넣기 되는 것은 그 문자열이고,
 * "신속심사" 한 단어만 남으면 과거 42,655건이 그 절차로 처리된 것처럼 읽힌다(§9.3 ⑨).
 */
export const PAST_TRACK_QUALIFIER = pick(domainDict).pastQualifier;
/** 언어 전환 후에도 맞는 값을 주는 함수형 — 컴포넌트 본문에서 쓴다 */
export const pastTrackQualifier = () => d().pastQualifier;

/** 실제 결말 배지 — 과거 이력에만 붙는다 */
export const OUTCOME_STYLE = {
  defaulted: { badge: "bg-rose-100 text-rose-700" },
  normal: { badge: "bg-slate-200 text-slate-700" },
} as const;

/**
 * 과거 이력 화면에 항상 붙이는 고지 — 이 데이터가 무엇인지 오해하지 않게.
 */
export const PAST_CASE_NOTICE = pick(domainDict).pastCaseNotice;
export const pastCaseNotice = () => d().pastCaseNotice;

/** 트랙 배지 호버 툴팁 — 어디에 표시되든 같은 문구를 쓴다 */
export const HUMAN_REVIEW_TOOLTIP = pick(domainDict).humanReviewTooltip;
export const humanReviewTooltip = () => d().humanReviewTooltip;

/** 결과 화면 본문에 넣는 강조 문구 */
export const HUMAN_REVIEW_NOTICE = pick(domainDict).humanReviewNotice;
export const humanReviewNotice = () => d().humanReviewNotice;

/** 등급별 색상 (스펙트럼 바) */
export const GRADE_COLOR: Record<Grade, string> = {
  A: "bg-emerald-500",
  B: "bg-lime-500",
  C: "bg-yellow-500",
  D1: "bg-orange-500",
  D2: "bg-orange-600",
  E: "bg-rose-600",
};
