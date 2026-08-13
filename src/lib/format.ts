/** 만원 단위 금액 표기 — 1억(10,000만원) 이상은 억 단위로 */
export function formatManwon(v: number): string {
  if (v >= 10000) {
    const eok = v / 10000;
    return `${eok >= 10 ? eok.toFixed(0) : eok.toFixed(1)}억원`;
  }
  return `${Math.round(v).toLocaleString()}만원`;
}

/** 업력 표기 — 1년 미만은 개월로 */
export function formatYears(v: number): string {
  if (v < 1) return `${Math.max(1, Math.round(v * 12))}개월`;
  return `${v.toFixed(1)}년`;
}

/** 부호 있는 퍼센트 — 비교 문구용 */
export function formatSignedPct(v: number): string {
  return `${v >= 0 ? "+" : ""}${v.toFixed(0)}%`;
}
