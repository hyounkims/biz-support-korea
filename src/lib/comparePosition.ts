/**
 * 현재 값(PD%)을 업종 분포 통계와 비교해 위치 라벨·해석문구를 산출한다.
 * PD는 낮을수록 좋은 값이므로, "평균보다 낮으면 긍정적" 방향으로 해석한다.
 */
import type { DistributionStat, PositionCompare, PositionLabel } from "../domain/types";
import { pick } from "../i18n/lang";
import { domainDict } from "../i18n/dict/domain";

/** "비슷하다" 판정에 쓰는 표준편차 배수 — 이 안이면 평균 수준으로 본다 */
const SIMILAR_BAND = 0.5;

export function comparePosition(stat: DistributionStat, currentValue: number): PositionCompare {
  const lowerBound = stat.mean - SIMILAR_BAND * stat.std;
  const upperBound = stat.mean + SIMILAR_BAND * stat.std;

  let label: PositionLabel;
  let message: string;
  const c = pick(domainDict).compare;

  if (currentValue > stat.max) {
    label = "outlierWorse";
    message = c.outlierWorse(stat.max.toFixed(1));
  } else if (currentValue < lowerBound) {
    label = "positive";
    message = c.positive(stat.mean.toFixed(1));
  } else if (currentValue > upperBound) {
    label = "caution";
    message = c.caution(stat.mean.toFixed(1));
  } else {
    label = "average";
    message = c.average(stat.mean.toFixed(1));
  }

  return { stat, currentValue, label, message };
}
