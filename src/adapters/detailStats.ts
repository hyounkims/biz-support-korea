/**
 * 세부업종 통계 어댑터 — extract.py가 빌드 타임에 뽑은 detail-stats.json을 fetch.
 * 유사사례 조회를 "4조건 버킷 매칭"에서 "세부업종×자금유형 평균(Level 1) 대비 내 위치"로
 * 대체한다. 화면은 이 어댑터를 통해서만 접근한다.
 */
import type { DetailStat, DetailMatchResult, LeverRecommendation, MatchQuery } from "../domain/types";

const DATA_BASE = "/data";

interface DetailStatsFile {
  byDetailFund: Record<string, DetailStat>;
  byDetail: Record<string, DetailStat>;
}

let cache: DetailStatsFile | null = null;

async function load(): Promise<DetailStatsFile> {
  if (!cache) {
    const res = await fetch(`${DATA_BASE}/detail-stats.json`);
    cache = (await res.json()) as DetailStatsFile;
  }
  return cache;
}

/** 세부업종×자금유형 우선, 표본 부족(빌드 시 제외)이면 세부업종 단독으로 폴백 */
async function resolveBaseline(industryName: string, fundType: string): Promise<DetailStat | null> {
  const data = await load();
  return data.byDetailFund[`${industryName}|${fundType}`] ?? data.byDetail[industryName] ?? null;
}

// 방향: age/sales는 값이 클수록(뒤 인덱스) 유리.
// amount(희망금액)는 추천 대상에서 제외한다 — 실데이터 확인 결과 마진 평균이 반대로 나옴
// (작은 금액 요청 집단이 오히려 위험도가 높음). 이는 "적게 신청하면 안전해진다"는 인과가
// 아니라 "원래 큰 금액을 받아간 사업체가 더 크고 안정적이었다"는 교란(상환부담=금액/매출을
// 매출과 분리해서 보면 생기는 왜곡)이라 방향성 추천으로 쓸 수 없다. 화면에는 비교 값만 보여준다.
const AGE_ORDER = ["lt1", "y1_3", "y3_7", "ge7"];
const SALES_ORDER = ["lt5k", "k5_15", "k15_30", "ge30"];

const AGE_LABEL: Record<string, string> = { lt1: "1년 미만", y1_3: "1~3년", y3_7: "3~7년", ge7: "7년 이상" };
const SALES_LABEL: Record<string, string> = {
  lt5k: "5천만원 미만", k5_15: "5천만~1.5억", k15_30: "1.5억~3억", ge30: "3억 이상",
};

function bestFavorable(
  order: string[],
  direction: "higher" | "lower",
  marginal: Record<string, { n: number; mean: number }>,
  currentBand: string,
): { band: string; n: number; mean: number } | null {
  const idx = order.indexOf(currentBand);
  const candidateBands = direction === "higher" ? order.slice(idx + 1) : order.slice(0, idx);
  let best: { band: string; n: number; mean: number } | null = null;
  for (const band of candidateBands) {
    const m = marginal[band];
    if (!m) continue;
    if (!best || m.mean < best.mean) best = { band, ...m };
  }
  return best;
}

function buildRecommendations(baseline: DetailStat, query: MatchQuery): LeverRecommendation[] {
  const recs: LeverRecommendation[] = [];

  const ageCur = baseline.byAge[query.bizAgeBand];
  const ageBest = bestFavorable(AGE_ORDER, "higher", baseline.byAge, query.bizAgeBand);
  if (ageCur && ageBest && ageBest.mean < ageCur.mean) {
    recs.push({
      dimension: "bizAgeBand",
      label: `업력을 늘려보세요 (${AGE_LABEL[query.bizAgeBand]} → ${AGE_LABEL[ageBest.band]})`,
      currentBand: query.bizAgeBand,
      recommendedBand: ageBest.band,
      currentMean: ageCur.mean,
      recommendedMean: ageBest.mean,
      improvementPp: Math.round((ageCur.mean - ageBest.mean) * 100) / 100,
    });
  }

  const salesCur = baseline.bySales[query.salesBand];
  const salesBest = bestFavorable(SALES_ORDER, "higher", baseline.bySales, query.salesBand);
  if (salesCur && salesBest && salesBest.mean < salesCur.mean) {
    recs.push({
      dimension: "salesBand",
      label: `연매출 규모가 더 커지면 유리합니다 (${SALES_LABEL[query.salesBand]} → ${SALES_LABEL[salesBest.band]})`,
      currentBand: query.salesBand,
      recommendedBand: salesBest.band,
      currentMean: salesCur.mean,
      recommendedMean: salesBest.mean,
      improvementPp: Math.round((salesCur.mean - salesBest.mean) * 100) / 100,
    });
  }

  // 희망금액은 추천하지 않음(위 주석 참조) — 비교 화면에는 별도로 그대로 노출.

  return recs.sort((a, b) => b.improvementPp - a.improvementPp);
}

export async function getDetailMatch(query: MatchQuery): Promise<DetailMatchResult | null> {
  const baseline = await resolveBaseline(query.industryName, query.fundType);
  if (!baseline) return null;

  const ageM = baseline.byAge[query.bizAgeBand];
  const salesM = baseline.bySales[query.salesBand];
  const amountM = baseline.byAmount[query.amountBand];
  if (!ageM || !salesM || !amountM) return null; // 이 조합에 대한 마진 데이터 없음

  const currentAverage = (ageM.mean + salesM.mean + amountM.mean) / 3;
  const worseThanBaseline = currentAverage > baseline.mean;

  return {
    query,
    baseline,
    currentAgeMean: ageM,
    currentSalesMean: salesM,
    currentAmountMean: amountM,
    currentAverage: Math.round(currentAverage * 100) / 100,
    worseThanBaseline,
    recommendations: worseThanBaseline ? buildRecommendations(baseline, query) : [],
  };
}
