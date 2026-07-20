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
