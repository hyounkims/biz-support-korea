/**
 * 현재 값(PD%)을 업종 분포 통계와 비교해 위치 라벨·해석문구를 산출한다.
 * PD는 낮을수록 좋은 값이므로, "평균보다 낮으면 긍정적" 방향으로 해석한다.
 */
import type { DistributionStat, PositionCompare, PositionLabel } from "../domain/types";

/** "비슷하다" 판정에 쓰는 표준편차 배수 — 이 안이면 평균 수준으로 본다 */
const SIMILAR_BAND = 0.5;

export function comparePosition(stat: DistributionStat, currentValue: number): PositionCompare {
  const lowerBound = stat.mean - SIMILAR_BAND * stat.std;
  const upperBound = stat.mean + SIMILAR_BAND * stat.std;

  let label: PositionLabel;
  let message: string;

  if (currentValue > stat.max) {
    label = "outlierWorse";
    message = `이 조건군에서 관측된 최댓값(${stat.max.toFixed(1)}%)보다도 위험도가 높습니다. 이 조건군 내에서 가장 위험한 축에 해당합니다.`;
  } else if (currentValue < lowerBound) {
    label = "positive";
    message = `이 조건군 평균(${stat.mean.toFixed(1)}%)보다 낮아 상대적으로 안정적인 편입니다.`;
  } else if (currentValue > upperBound) {
    label = "caution";
    message = `이 조건군 평균(${stat.mean.toFixed(1)}%)보다 높은 편입니다 — 서류·상환계획을 한 번 더 검토해 보세요.`;
  } else {
    label = "average";
    message = `이 조건군 평균(${stat.mean.toFixed(1)}%)과 비슷한 수준입니다 — 서류를 꼼꼼히 준비하면 좋습니다.`;
  }

  return { stat, currentValue, label, message };
}
