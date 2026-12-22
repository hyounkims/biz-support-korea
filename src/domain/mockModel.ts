/**
 * mock 모델 결과 생성(순수 함수) — MODEL_MODE=mock에서 /api/score가 쓴다.
 *
 * Vercel 함수에서도 돌기 때문에 언어 런타임(`src/i18n`)에 의존하지 않는다. ko/en 문장과
 * 요인명 맵을 이 파일 안에 둔다. 로직 필드(risk_label·feature·factor_N_key)는 두 언어 모두 한국어,
 * 표시 필드만 영어로 바꾼다.
 */
import type { ScoringRequest } from "./types.js";
import { MOCK_TABLE } from "./mockModelTable.js";
import type { MockCell, MockTable } from "./mockModelTable.js";
import miscGlossary from "../i18n/glossary/misc.json" with { type: "json" };
import industriesGlossary1 from "../i18n/glossary/industries-1.json" with { type: "json" };
import industriesGlossary2 from "../i18n/glossary/industries-2.json" with { type: "json" };

type Lang = "ko" | "en";
type Band = "good" | "caution" | "risk";

const FACTORS = [
  "신용점수",
  "매출변동성",
  "상환부담",
  "업력",
  "업종",
  "자금유형",
  "기존이력",
  "씬파일러보정",
] as const;
type Factor = (typeof FACTORS)[number];

const FACTOR_EN: Record<Factor, string> = {
  신용점수: "Credit score",
  매출변동성: "Sales volatility",
  상환부담: "Repayment burden",
  업력: "Years in business",
  업종: "Industry",
  자금유형: "Fund type",
  기존이력: "Prior fund history",
  씬파일러보정: "Thin-filer adjustment",
};

const GROUP_EN: Record<string, string> = {
  food: "Food service",
  retail: "Retail",
  service: "Services",
  mfg: "Manufacturing",
  etc: "Other",
};
const GROUP_KO: Record<string, string> = {
  food: "음식업",
  retail: "소매업",
  service: "서비스업",
  mfg: "제조업",
  etc: "기타",
};

// ---------- 용어집(영문 표시) ----------
// src/i18n/glossary.ts와 같은 규칙(전체 일치 → 공백 토큰이 전부 있을 때만 토큰 번역)이지만,
// UI 언어 런타임에 의존하지 않도록 여기서 따로 구현한다.

const GLOSSARY: Record<string, string> = Object.assign(
  {},
  miscGlossary as Record<string, string>,
  industriesGlossary1 as Record<string, string>,
  industriesGlossary2 as Record<string, string>,
);
const hasKey = (k: string) => Object.prototype.hasOwnProperty.call(GLOSSARY, k);

/** 사전에 있으면 영어, 없으면 null */
function glossaryEn(ko: string | undefined | null): string | null {
  const s = (ko ?? "").trim();
  if (!s) return null;
  if (hasKey(s)) return GLOSSARY[s];
  const tokens = s.split(/\s+/).filter(Boolean);
  if (tokens.length < 2 || !tokens.every(hasKey)) return null;
  return tokens.map((t) => GLOSSARY[t]).join(" ");
}

const MODELS = [
  { name: "glm", display: "ML · GLM" },
  { name: "rf", display: "ML · RF" },
  { name: "lgbm", display: "ML · LightGBM" },
  { name: "xgb", display: "ML · XGBoost" },
  { name: "catboost", display: "ML · CatBoost" },
] as const;

// ---------- 결정적 난수 ----------

function hashSeed(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** mulberry32 — 시드마다 같은 수열 */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number, d: number) => {
  const m = 10 ** d;
  return Math.round(v * m) / m;
};

// ---------- 셀 선택·확률 ----------

/** 상세업종+자금 → 상세업종 → 그룹+자금 → 그룹 → all 순으로 내려간다 */
export function pickCell(table: MockTable, q: ScoringRequest): { key: string; cell: MockCell } {
  const keys: string[] = [];
  if (q.industryKey && q.fundType) keys.push(`detailFund:${q.industryKey}|${q.fundType}`);
  if (q.industryKey) keys.push(`detail:${q.industryKey}`);
  if (q.industryGroup && q.fundType) keys.push(`groupFund:${q.industryGroup}|${q.fundType}`);
  if (q.industryGroup) keys.push(`group:${q.industryGroup}`);
  for (const key of keys) {
    const cell = table.cells[key];
    if (cell) return { key, cell };
  }
  return { key: "all", cell: table.cells["all"] };
}

/** 확률(0~1). 셀 p50, CB 점수가 있으면 해당 3분위 PD, ±5% 상대 흔들림, [0.001, 0.99] */
export function mockProbability(
  table: MockTable,
  cell: MockCell,
  q: ScoringRequest,
  lookupId: string,
): number {
  let pd = cell.pd.p50;
  if (cell.pdByCredit && typeof q.creditScore === "number") {
    const [lo, hi] = table.creditCuts;
    pd = q.creditScore < lo ? cell.pdByCredit.low : q.creditScore < hi ? cell.pdByCredit.mid : cell.pdByCredit.high;
  }
  const rnd = prng(hashSeed(`${lookupId}:prob`));
  const jitter = 1 + (rnd() * 2 - 1) * 0.05;
  return clamp((pd / 100) * jitter, 0.001, 0.99);
}

function bandOf(p: number, table: MockTable): Band {
  if (p < table.cutLo / 100) return "good";
  if (p < table.cutHi / 100) return "caution";
  return "risk";
}

/** PD(%)가 pdDeciles(0~100 백분위 11점) 어디쯤인지 선형 보간 */
function percentileOf(pdPct: number, deciles: number[]): number {
  if (deciles.length < 2) return 50;
  if (pdPct <= deciles[0]) return 0;
  const last = deciles.length - 1;
  if (pdPct >= deciles[last]) return 100;
  for (let i = 1; i <= last; i++) {
    if (pdPct <= deciles[i]) {
      const span = deciles[i] - deciles[i - 1];
      const frac = span > 0 ? (pdPct - deciles[i - 1]) / span : 0;
      return ((i - 1 + frac) / last) * 100;
    }
  }
  return 100;
}

// ---------- 입력값 텍스트 ----------

function salesCv(q: ScoringRequest): number | null {
  const ys = [q.salesY1Manwon, q.salesY2Manwon, q.salesY3Manwon].filter(
    (v): v is number => typeof v === "number",
  );
  if (ys.length < 2) return null;
  const mean = ys.reduce((a, b) => a + b, 0) / ys.length;
  if (mean <= 0) return null;
  const sd = Math.sqrt(ys.reduce((a, b) => a + (b - mean) ** 2, 0) / ys.length);
  return (sd / mean) * 100;
}

const fmtNum = (n: number) => Math.round(n).toLocaleString("en-US");

function salesText(manwon: number, lang: Lang): string {
  return lang === "ko" ? `${fmtNum(manwon)}만원` : `${fmtNum(manwon)} (10k KRW)`;
}
function yearsText(y: number, lang: Lang): string {
  const v = round(y, 1);
  return lang === "ko" ? `${v}년` : `${v} yrs`;
}
function pointsText(n: number, lang: Lang): string {
  return lang === "ko" ? `${Math.round(n)}점` : `${Math.round(n)} pts`;
}

/** 업력(년): bizAgeYears 우선, 없으면 개업일자(YYYYMM)부터 지금까지 */
function yearsInBusiness(q: ScoringRequest, now: Date = new Date()): number | null {
  if (typeof q.bizAgeYears === "number" && Number.isFinite(q.bizAgeYears)) return q.bizAgeYears;
  const m = /^(\d{4})(0[1-9]|1[0-2])$/.exec(String(q.openedYm ?? "").trim());
  if (!m) return null;
  const months = now.getFullYear() * 12 + now.getMonth() - (Number(m[1]) * 12 + Number(m[2]) - 1);
  return months < 0 ? 0 : months / 12;
}
const salesOf = (q: ScoringRequest): number | null =>
  typeof q.salesManwon === "number" ? q.salesManwon : typeof q.salesY1Manwon === "number" ? q.salesY1Manwon : null;
const amountOf = (q: ScoringRequest): number | null =>
  typeof q.amountManwon === "number"
    ? q.amountManwon
    : typeof q.principalWon === "number"
      ? q.principalWon / 10000
      : null;

function industryLabel(q: ScoringRequest, lang: Lang): string {
  if (lang === "ko") return q.industryName ?? GROUP_KO[q.industryGroup] ?? "선택 업종";
  return glossaryEn(q.industryName) ?? GROUP_EN[q.industryGroup] ?? "Selected industry";
}
function fundLabel(q: ScoringRequest, lang: Lang): string {
  if (lang === "ko") return q.fundType ?? "선택 자금";
  return glossaryEn(q.fundType) ?? "Selected fund type";
}

function inputValueText(f: Factor, q: ScoringRequest, lang: Lang): string {
  const ko = lang === "ko";
  switch (f) {
    case "신용점수":
      return typeof q.creditScore === "number" ? pointsText(q.creditScore, lang) : ko ? "미입력" : "Not provided";
    case "매출변동성": {
      const sales = salesOf(q);
      if (sales != null) return salesText(sales, lang);
      const cv = salesCv(q);
      return cv != null ? `${round(cv, 1)}%` : ko ? "정보 없음" : "No data";
    }
    case "상환부담": {
      const amt = amountOf(q);
      return amt != null ? salesText(amt, lang) : ko ? "정보 없음" : "No data";
    }
    case "업력": {
      const y = yearsInBusiness(q);
      return y != null ? yearsText(y, lang) : ko ? "정보 없음" : "No data";
    }
    case "업종":
      return industryLabel(q, lang);
    case "자금유형":
      return fundLabel(q, lang);
    case "기존이력": {
      const h = q.priorFundHistory;
      if (ko) return h === "onTime" ? "성실상환" : h === "delinquent" ? "연체이력" : "이력없음";
      return h === "onTime" ? "Repaid on time" : h === "delinquent" ? "Delinquency history" : "No history";
    }
    case "씬파일러보정":
      return typeof q.creditScore === "number" ? (ko ? "해당 없음" : "Not applicable") : ko ? "해당" : "Applicable";
  }
}

// ---------- 문장 ----------

interface Ctx {
  lang: Lang;
  band: Band;
  pdPct: number;
  q: ScoringRequest;
  topNames: string[];
}

function bandWord(band: Band, lang: Lang): string {
  if (lang === "ko") return band === "good" ? "양호" : band === "caution" ? "주의" : "위험";
  return band === "good" ? "good" : band === "caution" ? "caution" : "high-risk";
}

function shapNarrative(
  lang: Lang,
  displayName: string,
  valueText: string,
  pp: number,
): string {
  const abs = round(Math.abs(pp), 2).toFixed(2);
  if (lang === "ko") {
    return pp >= 0
      ? `${displayName}(${valueText})은(는) 위험 점수를 ${abs}점 높이는 방향으로 작용했습니다.`
      : `${displayName}(${valueText})은(는) 위험 점수를 ${abs}점 낮추는 방향으로 작용했습니다.`;
  }
  return pp >= 0
    ? `${displayName} (${valueText}) pushed the risk score up by ${abs} points.`
    : `${displayName} (${valueText}) pulled the risk score down by ${abs} points.`;
}

function summary(c: Ctx): { message: string; explanation: string; disclaimer: string } {
  const p = round(c.pdPct, 2).toFixed(2);
  const salesV = salesOf(c.q);
  const sales = salesV != null ? salesText(salesV, c.lang) : null;
  const yearsV = yearsInBusiness(c.q);
  const years = yearsV != null ? yearsText(yearsV, c.lang) : null;
  const credit = typeof c.q.creditScore === "number" ? pointsText(c.q.creditScore, c.lang) : null;
  const names = c.topNames.join(", ");
  if (c.lang === "ko") {
    const inputs = [credit && `신용점수 ${credit}`, sales && `매출 ${sales}`, years && `업력 ${years}`, c.q.region && `지역 ${c.q.region}`]
      .filter(Boolean)
      .join(", ");
    return {
      message: `예측 부실확률은 ${p}%로 ${bandWord(c.band, "ko")} 구간입니다.`,
      explanation: `${inputs ? `입력하신 ${inputs} 등을 종합해 ` : ""}${names}이(가) 결과에 가장 크게 작용했습니다.`,
      disclaimer: "본 결과는 참고용 예측값이며, 최종 결정은 담당자 검토를 거쳐 이루어집니다.",
    };
  }
  const regionEn = glossaryEn(c.q.region);
  const inputs = [
    credit && `credit score ${credit}`,
    sales && `sales ${sales}`,
    years && `business age ${years}`,
    regionEn && `region ${regionEn}`,
  ]
    .filter(Boolean)
    .join(", ");
  return {
    message: `The predicted default probability is ${p}%, in the ${bandWord(c.band, "en")} band.`,
    explanation: `${inputs ? `Based on your inputs (${inputs}) among others, ` : ""}${names} had the largest effect on the result.`,
    disclaimer: "This result is a reference prediction; the final decision is made after a reviewer's check.",
  };
}

// ---------- 사람별 영향 ----------

/** 신용점수 영향(%p) = 본인 CB 3분위 PD − 셀 p50. 점수가 없거나 3분위 PD가 없으면 셀 기여도 */
function creditImpact(table: MockTable, cell: MockCell, q: ScoringRequest): number {
  const fallback = cell.contrib["신용점수"] ?? 0;
  if (typeof q.creditScore !== "number") return fallback;
  const by = cell.pdByCredit ?? table.cells["all"]?.pdByCredit;
  if (!by) return fallback;
  const [lo, hi] = table.creditCuts;
  const pd = q.creditScore < lo ? by.low : q.creditScore < hi ? by.mid : by.high;
  return round(pd - cell.pd.p50, 4);
}

/** good 중앙값 대비 부족 비율 × max(|기여도|, 1.5%p), ±6%p 상한. 입력·기준이 없으면 셀 기여도 */
function shortfallImpact(input: number | null, goodMedian: number | null, contrib: number): number {
  if (input == null || goodMedian == null || goodMedian <= 0) return contrib;
  const ratio = clamp((goodMedian - input) / goodMedian, -1, 1);
  return round(clamp(ratio * Math.max(Math.abs(contrib), 1.5), -6, 6), 4);
}

// ---------- 본체 ----------

export function buildMockResult(
  q: ScoringRequest,
  lookupId: string,
  lang: Lang,
  table: MockTable = MOCK_TABLE,
): Record<string, unknown> {
  const { cell } = pickCell(table, q);
  const prob = mockProbability(table, cell, q, lookupId);
  const pdPct = prob * 100;
  const band = bandOf(prob, table);
  const ko = lang === "ko";
  const now = new Date().toISOString();

  const label = band === "good" ? "양호" : band === "caution" ? "주의" : "위험";
  const color = band === "good" ? "GREEN" : band === "caution" ? "ORANGE" : "RED";

  // 개별 모형 — 앙상블 확률 ±3%p 이내의 결정적 흔들림
  const mr = prng(hashSeed(`${lookupId}:models`));
  const models = MODELS.map((m) => {
    const mp = clamp(prob + (mr() * 2 - 1) * 0.03, 0.001, 0.99);
    return {
      name: m.name,
      display_name: m.display,
      probability: round(mp, 4),
      prediction: mp >= 0.5 ? 1 : 0,
      threshold: 0.5,
    };
  });

  // 사람별 부호 있는 영향(%p) — 신용점수는 본인 CB 3분위 PD − 셀 p50, 매출·업력은 good 중앙값 대비 부족분
  const years = yearsInBusiness(q);
  const sales = salesOf(q);
  const impacts = {} as Record<Factor, number>;
  for (const f of FACTORS) impacts[f] = cell.contrib[f] ?? 0;
  impacts["신용점수"] = creditImpact(table, cell, q);
  impacts["매출변동성"] = shortfallImpact(sales, cell.good.salesManwon, cell.contrib["매출변동성"] ?? 0);
  impacts["업력"] = shortfallImpact(years, cell.good.bizAgeYears, cell.contrib["업력"] ?? 0);
  const byImpact = FACTORS.map((f) => ({ f, pp: impacts[f] })).sort(
    (a, b) => Math.abs(b.pp) - Math.abs(a.pp),
  );

  // SHAP 상위 3 — 사람별 영향 절댓값 기준
  const sr = prng(hashSeed(`${lookupId}:shap`));
  const ranked = byImpact.slice(0, 3);
  const displayOf = (f: Factor) => (ko ? f : FACTOR_EN[f]);
  const shap = ranked.map(({ f, pp }, i) => {
    const rising = pp >= 0 ? 5 : 0;
    // 모형 5개 중 한 개쯤 반대 방향이 되도록 결정적으로 흔든다
    const flip = sr() < 0.4 ? 1 : 0;
    const inc = clamp(rising - (pp >= 0 ? flip : -flip), 0, 5);
    const vt = inputValueText(f, q, lang);
    const shapVal = round(pp / 100, 4);
    return {
      rank: i + 1,
      feature: f,
      factor_name: displayOf(f),
      input_value_text: vt,
      mean_shap_value: shapVal,
      absolute_mean_shap: Math.abs(shapVal),
      mean_abs_shap_value: Math.abs(shapVal),
      risk_increasing_model_count: inc,
      risk_decreasing_model_count: 5 - inc,
      narrative: shapNarrative(lang, displayOf(f), vt, pp),
    };
  });

  // counterfactual — 입력값이 있고 good 중앙값보다 나쁜 요인만 보완점(구체 목표 포함).
  // 입력이 없는 요인은 "입력하면 비교할 수 있다"는 참고 요인, 나머지는 참고 요인.
  const good = cell.good;
  const compare: Partial<Record<Factor, { input: number | null; good: number | null }>> = {
    신용점수: { input: typeof q.creditScore === "number" ? q.creditScore : null, good: good.creditScore },
    매출변동성: { input: sales, good: good.salesManwon },
    업력: { input: years, good: good.bizAgeYears },
  };
  const goodText = (f: Factor): string | null => {
    const g = compare[f]?.good;
    if (g == null) return null;
    if (f === "신용점수") return pointsText(g, lang);
    if (f === "매출변동성") return salesText(g, lang);
    return yearsText(g, lang);
  };
  const kindOf = (f: Factor): "improve" | "enter" | "ok" | "ref" => {
    const c = compare[f];
    if (!c || c.good == null) return "ref";
    if (c.input == null) return "enter";
    return c.input < c.good ? "improve" : "ok";
  };
  const withKind = byImpact.map((x) => ({ ...x, kind: kindOf(x.f) }));
  const improvable = withKind.filter((x) => x.kind === "improve").sort((a, b) => b.pp - a.pp);
  const enters = withKind.filter((x) => x.kind === "enter");
  const others = withKind.filter((x) => x.kind === "ok" || x.kind === "ref");
  const cfPicked = [...improvable, ...enters, ...others].slice(0, 3);

  const ACTION_KO: Partial<Record<Factor, string>> = {
    신용점수: "연체 없이 카드·대출을 상환하고 단기간 여러 곳의 대출 조회를 피하면 점수 관리에 도움이 됩니다.",
    매출변동성: "카드 매출·부가세 신고 등 매출 증빙을 꾸준히 남기면 매출이 더 정확히 반영됩니다.",
    업력: "업력은 시간이 지나야 늘어나므로, 사업을 꾸준히 이어 온 근거(임대차 계약·거래 내역 등)를 준비해 두세요.",
  };
  const ACTION_EN: Partial<Record<Factor, string>> = {
    신용점수: "Repaying cards and loans on time and avoiding many loan inquiries in a short period helps your score.",
    매출변동성: "Keeping sales records such as card sales and VAT filings helps your sales be reflected accurately.",
    업력: "Business age only grows with time, so prepare proof that you have run the business steadily (lease, transaction records).",
  };
  const enterEn: Partial<Record<Factor, string>> = { 신용점수: "credit score", 매출변동성: "annual sales", 업력: "opening date" };
  const enterKo: Partial<Record<Factor, string>> = { 신용점수: "신용점수를", 매출변동성: "연 매출을", 업력: "개업일자를" };

  const cf: Record<string, unknown> = {};
  cfPicked.forEach(({ f, pp, kind }, idx) => {
    const n = idx + 1;
    const gt = kind === "improve" ? goodText(f) : null;
    const vt = inputValueText(f, q, lang);
    // 매출 요인은 금액(연 매출)을 비교하므로 보완점 문장에서는 "연 매출"이라고 부른다
    const name = f === "매출변동성" ? (ko ? "연 매출" : "annual sales") : displayOf(f);
    const rising = pp >= 0;
    let explanation: string;
    if (kind === "improve") {
      explanation = ko
        ? `같은 업종·자금유형에서 양호 판정을 받은 사업자의 ${name} 중앙값은 ${gt}입니다. 현재 ${vt}에서 그 수준까지 개선되면 위험 점수가 낮아질 수 있습니다. ${ACTION_KO[f] ?? ""}`.trim()
        : `Among businesses rated good in the same industry and fund type, the median ${name} is about ${gt}. If yours moved from ${vt} toward that level, the risk score could drop. ${ACTION_EN[f] ?? ""}`.trim();
    } else if (kind === "enter") {
      explanation = ko
        ? `${enterKo[f]} 입력하면 양호 판정 사업자 중앙값(${goodText(f)})과 비교해 볼 수 있습니다.`
        : `Enter your ${enterEn[f]} to compare it with the median of businesses rated good (about ${goodText(f)}).`;
    } else if (kind === "ok") {
      explanation = ko
        ? `${name}(${vt})은(는) 양호 판정 사업자 중앙값 이상이라 따로 보완할 필요가 없습니다.`
        : `${name} (${vt}) is at or above the median of businesses rated good, so no improvement is needed.`;
    } else {
      explanation = ko
        ? `${name}(${vt})은(는) 바꾸기 어려운 정보라 참고용으로만 표시합니다.`
        : `${name} (${vt}) is hard to change, so it is shown for reference only.`;
    }
    cf[`factor_${n}_key`] = f;
    cf[`factor_${n}_name_ko`] = name;
    cf[`factor_${n}_direction_ko`] = ko ? (rising ? "위험을 높임" : "위험을 낮춤") : rising ? "Raises risk" : "Lowers risk";
    cf[`factor_${n}_effect_score`] = round(pp, 2);
    cf[`factor_${n}_input_value_text`] = vt;
    cf[`factor_${n}_cf_value_text`] = gt ?? vt;
    cf[`factor_${n}_interpretation_ko`] = ko
      ? kind === "improve" ? "보완점" : "참고 요인"
      : kind === "improve" ? "Points to improve" : "Reference factor";
    cf[`factor_${n}_explanation_ko`] = explanation;
  });

  const text = summary({ lang, band, pdPct, q, topNames: ranked.map((r) => displayOf(r.f)) });

  return {
    service_id: `mock-${lookupId}`,
    input_id: lookupId,
    status: "completed",
    mock: true,
    created_at: now,
    completed_at: now,
    ensemble: {
      probability: round(prob, 4),
      score: round(pdPct, 2),
      risk_band: band,
      risk_label: label,
      service_color: color,
      risk_percentile: round(percentileOf(pdPct, table.pdDeciles), 1),
      caution_threshold: table.cutLo / 100,
      risk_threshold: table.cutHi / 100,
    },
    models,
    shap_top3: shap,
    opendata_CF: {
      ...cf,
      comparison_label_ko: ko ? "양호 판정을 받은 비슷한 사업자" : "Similar businesses rated good",
      comparison_scope_ko: ko ? "같은 업종·자금 유형 기준" : "Same industry and fund type",
      table_explanation_ko: ko
        ? "위험을 높이는 요인을 양호 판정 사업자의 중앙값과 비교한 표입니다."
        : "Compares the factors that raise your risk with the median of businesses rated good.",
      fallback_used: 0,
    },
    message: text.message,
    explanation: text.explanation,
    disclaimer: text.disclaimer,
  };
}
