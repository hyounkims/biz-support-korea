import { getLang } from "../i18n/lang";

/** 만원 단위 금액 표기 — 1억(10,000만원) 이상은 억 단위로. en은 KRW + M/B */
export function formatManwon(v: number): string {
  if (getLang() === "en") {
    // 1만원 = 10,000원 → 만원 값 × 0.01 = 백만원(M)
    if (v >= 100000) {
      const b = v / 100000;
      return `KRW ${b >= 10 ? b.toFixed(0) : b.toFixed(1)}B`;
    }
    const m = v / 100;
    return `KRW ${m >= 10 ? m.toFixed(0) : m.toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (v >= 10000) {
    const eok = v / 10000;
    return `${eok >= 10 ? eok.toFixed(0) : eok.toFixed(1)}억원`;
  }
  return `${Math.round(v).toLocaleString()}만원`;
}

/** 업력 표기 — 1년 미만은 개월로 */
export function formatYears(v: number): string {
  if (getLang() === "en") {
    if (v < 1) return `${Math.max(1, Math.round(v * 12))} mo`;
    return `${v.toFixed(1)} yrs`;
  }
  if (v < 1) return `${Math.max(1, Math.round(v * 12))}개월`;
  return `${v.toFixed(1)}년`;
}

/** 부호 있는 퍼센트 — 비교 문구용 */
export function formatSignedPct(v: number): string {
  return `${v >= 0 ? "+" : ""}${v.toFixed(0)}%`;
}
