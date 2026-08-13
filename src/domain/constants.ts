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

/** 금액구간 대표값(만원) — 구간 중앙값 근사. 희망금액 비교(평균 신청금액 대비)에 사용 */
export const AMOUNT_REPRESENTATIVE_MANWON: Record<string, number> = {
  lt2k: 1500,
  k2_4: 3000,
  ge4k: 5000,
};

/** 업종그룹별 세부 업종명 — 실데이터(client_results, 표준산업분류명) 최빈 업종 샘플 */
export const INDUSTRY_NAMES_BY_GROUP: Record<string, string[]> = {
  food: ["한식 일반 음식점업", "일식 음식점업", "커피 전문점", "중식 음식점업"],
  retail: ["전자상거래 소매업", "체인화 편의점", "그 외 기타 종합 소매업"],
  wholesale: ["상품 종합 도매업", "신선, 냉동 및 기타 수산물 도매업", "화장품 및 화장용품 도매업"],
  beauty: ["두발 미용업", "피부 미용업", "기타 미용업"],
  manuf: ["그 외 기타 금속가공업", "화장품 제조업", "주형 및 금형 제조업"],
  constr: ["일반 화물자동차 운송업", "택배업", "도배, 실내장식 및 내장 목공사업"],
  it: ["인테리어 디자인업", "응용 소프트웨어 개발 및 공급업", "광고 대행업"],
  edu: ["일반 교과 학원", "체력단련시설 운영업", "기타 교육지원 서비스업"],
};

/** 정책자금 유형 — 실데이터(client_results)에 존재하는 10종 */
export const FUND_TYPES: string[] = [
  "혁신성장촉진자금(운전)",
  "소공인특화자금(운전자금)",
  "재도전특별자금(II)",
  "재도전특별자금(III)",
  "재도전특별자금(IV)",
  "스마트자금(운전)",
  "일시적경영애로자금",
  "일시적경영애로자금(II)",
  "성장촉진자금",
  "신사업창업사관학교연계자금",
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
