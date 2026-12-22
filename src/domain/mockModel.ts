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

function inputValueText(f: Factor, q: ScoringRequest, lang: Lang): string {
  const ko = lang === "ko";
  switch (f) {
    case "신용점수":
      return typeof q.creditScore === "number" ? pointsText(q.creditScore, lang) : ko ? "미입력" : "Not provided";
    case "매출변동성": {
      const cv = salesCv(q);
      if (cv != null) return `${round(cv, 1)}%`;
      return typeof q.salesManwon === "number" ? salesText(q.salesManwon, lang) : ko ? "정보 없음" : "No data";
    }
    case "상환부담":
      return typeof q.amountManwon === "number" ? salesText(q.amountManwon, lang) : ko ? "정보 없음" : "No data";
    case "업력":
      return typeof q.bizAgeYears === "number" ? yearsText(q.bizAgeYears, lang) : ko ? "정보 없음" : "No data";
    case "업종":
      return ko
        ? (q.industryName ?? GROUP_KO[q.industryGroup] ?? "선택 업종")
        : (GROUP_EN[q.industryGroup] ?? "Selected industry");
    case "자금유형":
      return ko ? (q.fundType ?? "선택 자금") : "Selected fund type";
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
  const sales = typeof c.q.salesManwon === "number" ? salesText(c.q.salesManwon, c.lang) : null;
  const years = typeof c.q.bizAgeYears === "number" ? yearsText(c.q.bizAgeYears, c.lang) : null;
  const credit = typeof c.q.creditScore === "number" ? pointsText(c.q.creditScore, c.lang) : null;
  const names = c.topNames.join(", ");
  if (c.lang === "ko") {
    const inputs = [credit && `신용점수 ${credit}`, sales && `매출 ${sales}`, years && `업력 ${years}`]
      .filter(Boolean)
      .join(", ");
    return {
      message: `예측 부실확률은 ${p}%로 ${bandWord(c.band, "ko")} 구간입니다.`,
      explanation: `${inputs ? `입력하신 ${inputs} 등을 종합해 ` : ""}${names}이(가) 결과에 가장 크게 작용했습니다.`,
      disclaimer: "본 결과는 데모용 모의 모델이 산출한 참고값이며 실제 심사 결과가 아닙니다.",
    };
  }
  const inputs = [credit && `credit score ${credit}`, sales && `sales ${sales}`, years && `business age ${years}`]
    .filter(Boolean)
    .join(", ");
  return {
    message: `The predicted default probability is ${p}%, in the ${bandWord(c.band, "en")} band.`,
    explanation: `${inputs ? `Based on your inputs (${inputs}) among others, ` : ""}${names} had the largest effect on the result.`,
    disclaimer: "This result is a reference value from a demo mock model and is not an actual review outcome.",
  };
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

  // SHAP 상위 3 — contrib 절댓값 기준
  const sr = prng(hashSeed(`${lookupId}:shap`));
  const ranked = FACTORS.map((f) => ({ f, pp: cell.contrib[f] ?? 0 }))
    .sort((a, b) => Math.abs(b.pp) - Math.abs(a.pp))
    .slice(0, 3);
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

  // counterfactual — 위험을 높이는 요인 중 good 값이 있는 것은 보완점, 나머지는 참고 요인
  const goodText = (f: Factor): string | null => {
    const g = cell.good;
    if (f === "신용점수") return g.creditScore != null ? pointsText(g.creditScore, lang) : null;
    if (f === "매출변동성") return g.salesManwon != null ? salesText(g.salesManwon, lang) : null;
    if (f === "업력") return g.bizAgeYears != null ? yearsText(g.bizAgeYears, lang) : null;
    return null;
  };
  const byContrib = FACTORS.map((f) => ({ f, pp: cell.contrib[f] ?? 0 })).sort((a, b) => b.pp - a.pp);
  const improvable = byContrib.filter((x) => x.pp > 0 && goodText(x.f) != null);
  const others = byContrib
    .filter((x) => !improvable.includes(x))
    .sort((a, b) => Math.abs(b.pp) - Math.abs(a.pp));
  const cfPicked = [...improvable, ...others].slice(0, 3);

  const cf: Record<string, unknown> = {};
  cfPicked.forEach(({ f, pp }, idx) => {
    const n = idx + 1;
    const gt = improvable.some((x) => x.f === f) ? goodText(f) : null;
    const vt = inputValueText(f, q, lang);
    const name = displayOf(f);
    const rising = pp >= 0;
    cf[`factor_${n}_key`] = f;
    cf[`factor_${n}_name_ko`] = name;
    cf[`factor_${n}_direction_ko`] = ko ? (rising ? "위험을 높임" : "위험을 낮춤") : rising ? "Raises risk" : "Lowers risk";
    cf[`factor_${n}_effect_score`] = round(pp, 2);
    cf[`factor_${n}_input_value_text`] = vt;
    cf[`factor_${n}_cf_value_text`] = gt ?? vt;
    cf[`factor_${n}_interpretation_ko`] = ko ? (gt ? "보완점" : "참고 요인") : gt ? "Points to improve" : "Reference factor";
    cf[`factor_${n}_explanation_ko`] = gt
      ? ko
        ? `${name}이(가) ${vt}에서 ${gt} 수준이 되면 위험 점수가 낮아질 수 있습니다.`
        : `If ${name} moved from ${vt} to about ${gt}, the risk score could drop.`
      : ko
        ? `${name}(${vt})은(는) 바꾸기 어려운 정보라 참고용으로만 표시합니다.`
        : `${name} (${vt}) is hard to change, so it is shown for reference only.`;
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
