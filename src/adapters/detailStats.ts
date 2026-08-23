/**
 * 유사조건 통계 비교 어댑터 (설계 §5.4 / §7.1).
 *
 * 하는 일: "같은 세부업종·자금유형으로 대출받은 사람들의 **실제 스펙 평균**(업력 년 /
 * 연매출 만원 / 신청금액 만원) 대비 내가 입력한 실제 수치는 어디쯤인가"를 계산하고,
 * 모자란 부분에 대한 추천을 최대 2건 만든다.
 *
 * 하지 않는 일: **PD(부도확률) 추정.** 그건 모델 서버 몫이다. 과거 이 어댑터가 구간별
 * 평균 PD를 마진 집계해 보여줬는데, 신청자가 이해할 수 없는 숫자였고 모델과 역할이
 * 겹쳤다(설계 §9.2 ⑤). `pdPct`는 참고 수치로만 남아 있다.
 *
 * 이 계산은 100% 클라이언트에서 끝난다 — Supabase·모델 서버가 죽어도 동작해야 한다(설계 §7.1).
 */
import type {
  DetailMatchResult,
  DetailStat,
  DimensionCompare,
  DimensionKey,
  DimensionStat,
  FundMixEntry,
  LeverRecommendation,
  MatchQuery,
} from "../domain/types";
import {
  ageBandLabel,
  amountBandLabel,
  resolveAge,
  resolveAmount,
  resolveSales,
  salesBandLabel,
} from "../domain/bands";
import { formatManwon, formatYears } from "../lib/format";
import { loadDetailStats, resolveIndustryKey } from "./taxonomy";

/**
 * 평균 대비 ±10% 안이면 "비슷함"으로 본다.
 *
 * 비교 판정과 추천 하한이 **같은 상수를 공유**한다 — 화면에 "비슷함"으로 표시된 차원이
 * 추천에는 뜨는 모순을 구조적으로 막기 위해서다. 사소한 격차로 잔소리하지 않는 효과도 있다.
 */
export const NEAR_THRESHOLD_PCT = 10;

/** 추천 최대 개수 */
const MAX_RECOMMENDATIONS = 2;

const DIMENSION_LABEL: Record<DimensionKey, string> = {
  bizAge: "업력",
  sales: "연매출",
  amount: "희망금액",
};

/** 방향: 클수록 유리한가(업력·연매출) 작을수록 유리한가(희망금액) */
const HIGHER_IS_BETTER: Record<DimensionKey, boolean> = {
  bizAge: true,
  sales: true,
  amount: false,
};

/**
 * 폴백 사다리: 세부업종×자금유형 → 세부업종 → 업종그룹×자금유형 → 업종그룹.
 *
 * 세부업종×자금유형이 항상 있을 수는 없다 — 세부업종(n≥30) 270종 안에서 n≥30인
 * 자금유형은 평균 0.8개뿐이다. 어느 레벨이 쓰였는지는 `DetailStat.level`에 담겨
 * 화면이 근거 단위와 n을 함께 표기한다.
 */
async function resolveBaseline(
  industryKey: string,
  fundType: string,
  groupHint?: string,
): Promise<DetailStat | null> {
  const data = await loadDetailStats();
  // 원본 5자리 코드가 올 수 있다(담당자 화면) — 실제 존재하는 노드 키로 먼저 바꾼다.
  const resolved = (await resolveIndustryKey(industryKey, groupHint)) ?? industryKey;
  const group =
    data.industries.find((i) => i.key === resolved)?.group ?? groupHint ?? undefined;

  return (
    data.byDetailFund[`${resolved}|${fundType}`] ??
    data.byDetail[resolved] ??
    (group ? data.byGroupFund[`${group}|${fundType}`] : undefined) ??
    (group ? data.byGroup[group] : undefined) ??
    null
  );
}

/**
 * 한 차원 비교. 표본이 0이거나 평균이 0이면 비교를 포기하고 중립 처리한다.
 * `myValue`가 null이면 "원천에 정보 없음"이라 판정하지 않는다(담당자 화면의 매출 결측 건).
 *
 * 전례 한계는 **불리한 방향의 5% 분위**다. 업력·연매출은 낮을수록 불리해 p5,
 * 희망금액은 많을수록 불리해 p95를 쓴다. min/max를 쓰지 않는 이유는 types.ts 주석 참조.
 */
function compareDimension(
  dimension: DimensionKey,
  myValue: number | null,
  isFallback: boolean,
  stat: DimensionStat,
): DimensionCompare {
  const higherIsBetter = HIGHER_IS_BETTER[dimension];
  const precedentLimit = higherIsBetter ? stat.p5 : stat.p95;
  const base = {
    dimension,
    label: DIMENSION_LABEL[dimension],
    myValue,
    isFallback,
    stat,
    precedentLimit,
  };

  // 값이 없으면 비교도 전례 판정도 불가
  if (myValue == null) {
    return { ...base, diffPct: 0, verdict: "near" as const, shortfallPct: 0, withinPrecedent: null };
  }

  // 전례 범위: 불리한 방향으로 한계를 넘지 않았으면 "전례 있음"
  const withinPrecedent =
    stat.n === 0
      ? null
      : higherIsBetter
        ? myValue >= precedentLimit
        : myValue <= precedentLimit;

  if (stat.n === 0 || stat.mean <= 0) {
    return { ...base, diffPct: 0, verdict: "near" as const, shortfallPct: 0, withinPrecedent };
  }

  const diffPct = ((myValue - stat.mean) / stat.mean) * 100;
  if (Math.abs(diffPct) <= NEAR_THRESHOLD_PCT) {
    return { ...base, diffPct, verdict: "near" as const, shortfallPct: 0, withinPrecedent };
  }

  // 불리한 방향의 격차만 shortfall로 센다.
  const shortfallPct = higherIsBetter ? Math.max(0, -diffPct) : Math.max(0, diffPct);

  return {
    ...base,
    diffPct,
    verdict: diffPct > 0 ? ("above" as const) : ("below" as const),
    shortfallPct,
    withinPrecedent,
  };
}

/** 상환부담 비율(신청금액 ÷ 연매출) — 금액 추천 문구의 보조 근거 */
function burdenRatioPct(amount: number, sales: number): number | null {
  if (sales <= 0) return null;
  return (amount / sales) * 100;
}

/**
 * 추천 문구에서 "내 값"을 어떻게 부를지.
 *
 * 숫자를 입력하지 않은 사용자에게 "귀하는 1.8년입니다"라고 쓰면 **사용자가 말하지 않은 수치를
 * 사실처럼 주장**하는 것이 된다(1.8은 구간 대표값일 뿐이다). 폴백일 때는 고른 구간을 그대로
 * 인용한다 — 화면 막대에 "(구간 대표값으로 비교)"를 붙인 것과 같은 이유다.
 */
function myValuePhrase(
  d: DimensionCompare,
  bandLabel: string,
  format: (v: number) => string,
): string {
  if (d.myValue == null) return "이 건은 해당 정보가 원천에 없습니다";
  return d.isFallback
    ? `선택하신 구간은 '${bandLabel}'입니다`
    : `귀하는 ${format(d.myValue)}입니다`;
}

function buildRecommendations(
  dimensions: DimensionCompare[],
  baseline: DetailStat,
  query: MatchQuery,
): LeverRecommendation[] {
  const byKey = new Map(dimensions.map((d) => [d.dimension, d]));
  const candidates: LeverRecommendation[] = [];

  const age = byKey.get("bizAge");
  if (age && age.shortfallPct > 0) {
    // 업력은 단기간에 바꿀 수 없는 값이라 "늘리세요"가 실행 가능한 조언이 아니다.
    // 그래서 업력 부족은 서류 준비 추천으로 흡수한다.
    candidates.push({
      kind: "documents",
      title: "업력이 짧은 편입니다 — 안정성을 보여주는 서류를 꼼꼼히 준비하세요",
      detail:
        `같은 조건 신청자의 평균 업력은 ${formatYears(baseline.bizAgeYears.mean)}` +
        `(중위값 ${formatYears(baseline.bizAgeYears.median)})인데 ` +
        `${myValuePhrase(age, ageBandLabel(query.bizAgeBand), formatYears)}. ` +
        `업력은 단기간에 늘릴 수 없으므로, 매출 증빙·거래처 계약서·임대차 계약서처럼 ` +
        `사업의 지속성과 안정성을 보여주는 자료를 빠짐없이 준비하는 것이 도움이 됩니다.`,
      shortfallPct: age.shortfallPct,
    });
  }

  const sales = byKey.get("sales");
  if (sales && sales.shortfallPct > 0) {
    candidates.push({
      kind: "sales",
      title: "연매출 규모가 평균보다 작습니다",
      detail:
        `같은 조건 신청자의 평균 연매출은 ${formatManwon(baseline.salesManwon.mean)}` +
        `(중위값 ${formatManwon(baseline.salesManwon.median)})인데 ` +
        `${myValuePhrase(sales, salesBandLabel(query.salesBand), formatManwon)}. ` +
        `카드·현금·온라인 매출이 신고 매출에 모두 반영됐는지 먼저 확인해 보세요. ` +
        `최근 매출이 늘고 있다면 그 추세를 함께 제출하는 것이 유리할 수 있습니다.`,
      shortfallPct: sales.shortfallPct,
    });
  }

  const amount = byKey.get("amount");
  if (amount && amount.shortfallPct > 0) {
    // 상환부담 비율은 두 값이 **모두 실제 입력**일 때만 제시한다 —
    // 구간 대표값끼리 나눈 비율을 "귀하의 비율"로 말할 수는 없다.
    const groupRatio = burdenRatioPct(
      baseline.amountManwon.mean,
      baseline.salesManwon.mean,
    );
    const myRatio =
      sales?.myValue != null &&
      amount.myValue != null &&
      !sales.isFallback &&
      !amount.isFallback
        ? burdenRatioPct(amount.myValue, sales.myValue)
        : null;
    let ratioNote = "";
    if (myRatio != null && groupRatio != null) {
      ratioNote =
        ` 매출 대비 신청금액 비율로 보면 귀하는 ${myRatio.toFixed(0)}%, ` +
        `이 집단 평균은 ${groupRatio.toFixed(0)}%입니다.` +
        (myRatio <= groupRatio
          ? " 비율 자체는 평균보다 낮아 상환부담이 무리한 수준은 아닙니다."
          : "");
    }
    candidates.push({
      kind: "amount",
      title: "희망금액이 평균보다 큽니다",
      detail:
        `같은 조건 신청자의 평균 신청금액은 ${formatManwon(baseline.amountManwon.mean)}` +
        `(중위값 ${formatManwon(baseline.amountManwon.median)})인데 ` +
        `${myValuePhrase(amount, amountBandLabel(query.amountBand), formatManwon)}.` +
        ratioNote +
        ` 금액을 조정하면 상환부담이 줄어 심사에 유리할 수 있습니다.`,
      shortfallPct: amount.shortfallPct,
    });
  }

  return candidates
    .sort((a, b) => b.shortfallPct - a.shortfallPct)
    .slice(0, MAX_RECOMMENDATIONS);
}

/**
 * `fundMixByGroup`엔 표본 10건 이상인 자금유형만 있다(extract.py의 `MIN_N_FUND_MIX`,
 * 신뢰할 수 없는 평균을 보여주지 않으려는 안전장치). 그런데 그대로 쓰면 목록에서 몇
 * 개가 통째로 빠져, 신청자가 고른 자금유형이 자기 업종에 아예 없는 것처럼 보이거나
 * (그 항목이 빠진 채로는 "선택" 표시도 뜰 곳이 없다) 총 10개 중 일부만 보이는 이유가
 * 안 밝혀진다. 빠진 자금유형도 행으로 넣되 `insufficientSample`을 달아, 화면이 수치
 * 대신 "표본 부족"이라고 말하게 한다 — 안전장치는 그대로 두고 이유만 보여주는 것이다.
 */
function withAllFundTypes(mix: FundMixEntry[], allFundTypes: string[]): FundMixEntry[] {
  const present = new Set(mix.map((f) => f.fundType));
  const missing: FundMixEntry[] = allFundTypes
    .filter((name) => !present.has(name))
    .map((name) => ({
      fundType: name,
      n: 0,
      bizAgeMean: 0,
      salesMean: 0,
      amountMean: 0,
      insufficientSample: true,
    }));
  return [...mix, ...missing];
}

export async function getDetailMatch(query: MatchQuery): Promise<DetailMatchResult | null> {
  const data = await loadDetailStats();
  const baseline = await resolveBaseline(
    query.industryKey,
    query.fundType,
    query.industryGroup,
  );
  if (!baseline) return null;

  // 숫자를 입력하지 않았으면 밴드 대표값으로 폴백한다 — 폼 placeholder에 보이던 값과
  // 정확히 같은 수치다(domain/bands.ts 대표값 주석 참조).
  // 신청자용·담당자용 모두 비교 대상은 **신청자가 제출한 조건**이므로 같은 규칙을 쓴다 —
  // 본인이 고른 구간의 대표값이라 지어낸 값이 아니고, 화면에 폴백임이 표기된다.
  const myAge = resolveAge(query.bizAgeYears, query.bizAgeBand);
  const mySales = resolveSales(query.salesManwon, query.salesBand);
  const myAmount = resolveAmount(query.amountManwon, query.amountBand);

  const dimensions: DimensionCompare[] = [
    compareDimension("bizAge", myAge, query.bizAgeYears == null, baseline.bizAgeYears),
    compareDimension("sales", mySales, query.salesManwon == null, baseline.salesManwon),
    compareDimension("amount", myAmount, query.amountManwon == null, baseline.amountManwon),
  ];

  // 자금유형 현황은 업종그룹 단위로만 신뢰할 수 있다(세부업종 단위는 표본 부족).
  const resolvedKey =
    (await resolveIndustryKey(query.industryKey, query.industryGroup)) ?? query.industryKey;
  const group =
    data.industries.find((i) => i.key === resolvedKey)?.group ?? query.industryGroup;
  const fundMix = group
    ? withAllFundTypes(
        data.fundMixByGroup[group] ?? [],
        data.fundTypes.map((f) => f.name),
      )
    : [];

  return {
    query,
    baseline,
    dimensions,
    recommendations: buildRecommendations(dimensions, baseline, query),
    fundMix,
  };
}
