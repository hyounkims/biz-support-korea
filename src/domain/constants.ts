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

/** 판정별 색상/스타일 토큰 (Tailwind 클래스) */
export const VERDICT_STYLE: Record<
  Verdict,
  { label: string; banner: string; badge: string; text: string }
> = {
  자동승인: {
    label: "자동승인",
    banner: "bg-emerald-50 border-emerald-200",
    badge: "bg-emerald-100 text-emerald-700",
    text: "text-emerald-700",
  },
  담당자검토: {
    label: "담당자검토",
    banner: "bg-amber-50 border-amber-200",
    badge: "bg-amber-100 text-amber-700",
    text: "text-amber-700",
  },
  자동거절: {
    label: "자동거절",
    banner: "bg-rose-50 border-rose-200",
    badge: "bg-rose-100 text-rose-700",
    text: "text-rose-700",
  },
};

/** 등급별 색상 (스펙트럼 바) */
export const GRADE_COLOR: Record<Grade, string> = {
  A: "bg-emerald-500",
  B: "bg-lime-500",
  C: "bg-yellow-500",
  D1: "bg-orange-500",
  D2: "bg-orange-600",
  E: "bg-rose-600",
};
