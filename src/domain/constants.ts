/**
 * 유사매칭 폼과 표시용 라벨 정의.
 * 버킷 키는 PROJECT_DESIGN.md §5.4 와 build 스크립트(extract.py)의 정의와 일치해야 한다.
 * 이 파일이 프론트 폼과 버킷 키 매핑의 유일한 정의처다.
 */
import type { Grade, Verdict } from "./types";

export interface BandOption {
  key: string;
  label: string;
}

export const INDUSTRY_GROUPS: BandOption[] = [
  { key: "food", label: "음식점" },
  { key: "retail", label: "소매" },
  { key: "wholesale", label: "도매" },
  { key: "beauty", label: "미용·개인서비스" },
  { key: "manuf", label: "제조" },
  { key: "constr", label: "건설·운송" },
  { key: "it", label: "IT·전문서비스" },
  { key: "edu", label: "교육·보건·여가" },
];

export const BIZ_AGE_BANDS: BandOption[] = [
  { key: "lt1", label: "1년 미만" },
  { key: "y1_3", label: "1~3년" },
  { key: "y3_7", label: "3~7년" },
  { key: "ge7", label: "7년 이상" },
];

export const SALES_BANDS: BandOption[] = [
  { key: "lt5k", label: "5천만원 미만" },
  { key: "k5_15", label: "5천만~1.5억" },
  { key: "k15_30", label: "1.5억~3억" },
  { key: "ge30", label: "3억 이상" },
];

export const AMOUNT_BANDS: BandOption[] = [
  { key: "lt2k", label: "2천만원 미만" },
  { key: "k2_4", label: "2천만~4천만" },
  { key: "ge4k", label: "4천만원 이상" },
];

/** 업종그룹별 세부 업종명 — 원천 데이터(client_results)에 존재하는 업종만 노출 */
export const INDUSTRY_NAMES_BY_GROUP: Record<string, string[]> = {
  food: ["한식 음식점업", "외국식 음식점업", "기타 간이 음식점업"],
  retail: ["종합 소매업", "음식료품 소매업"],
  wholesale: ["생활용품 도매업"],
  beauty: ["이용 및 미용업", "건물 청소업"],
  manuf: ["떡·빵 제조업", "기타 금속가공업"],
  constr: ["건물건설 하도급", "소화물 운송업"],
  it: ["소프트웨어 개발업", "광고업", "부동산 중개업"],
  edu: ["교육 서비스업(학원)", "기타 보건업", "스포츠 시설 운영업"],
};

/** 정책자금 유형 — 원천 데이터에 존재하는 12종 */
export const FUND_TYPES: string[] = [
  "일반경영안정자금(운전자금)",
  "일반경영안정자금(시설자금)",
  "긴급경영안정자금(운전자금)",
  "긴급경영안정자금(시설자금)",
  "창업기반지원자금(운전자금)",
  "창업기반지원자금(시설자금)",
  "소공인특화자금(운전자금)",
  "소공인특화자금(시설자금)",
  "스마트소상공인자금(운전자금)",
  "스마트소상공인자금(시설자금)",
  "재도전특별자금(운전자금)",
  "재도전특별자금(시설자금)",
];

/** 사업장 소재지 — 17개 시·도 */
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
