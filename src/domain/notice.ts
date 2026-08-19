/**
 * 신청자 안내문을 **웹에서 조립한다.**
 *
 * ## 왜 모델이 준 문장을 쓰지 않는가
 *
 * `client_results.신청자_안내문`(= 신규 접수건 결과의 `noticeText`)은
 * `serving_table2.py:180-188`이 구간별 템플릿으로 만든 문장이고, 이런 표현이 들어 있다:
 *
 *   자동승인   "심사 결과 지원 가능 기준을 충족하였습니다."
 *   담당자검토 "자동 판정 경계 구간에 해당하여 담당자 검토가 진행됩니다."
 *   자동거절   "이번 심사에서는 지원이 어렵습니다."
 *
 * 배지를 "정밀심사 대상"으로 고쳐도 본문이 "지원이 어렵습니다"면 교정이 무력해진다.
 * 모델이 만든 자연어는 표시 계층에서 통제할 수 없으므로 **구조화 필드로 다시 조립한다**
 * (설계 §9.3 ⑫).
 *
 * ## 트랙은 `verdict`에서만 읽는다 — 기준선으로 설명하지 않는다
 *
 * `허용부실률기준_pct`(17.7%)는 트랙 경계가 **아니다.** 경계는
 * `cut_lo = quantile(0.749)` / `cut_hi = quantile(0.854)`이고 17.7%는 그 둘의 평균이다
 * (`serving_table2.py:129-132`). 실측: 일반심사 4,479건 중 1,388건(31.0%)이 17.7%를 넘는다.
 * 그래서 "기준선보다 높아 이 트랙입니다"는 그 구간의 3분의 1에서 거짓이고,
 * "기준선 이내인데도"는 남은 3분의 2에서 거짓이다.
 *
 * 없는 작동 방식을 단정하는 것이 애초에 이 교정이 없애려는 문제이므로,
 * 트랙 설명(`body`)과 수치 서술(`measure`)을 **인과로 잇지 않고 분리한다**(설계 §9.3 ⑬).
 */
import type { RiskBandShare } from "./stats";
import type { CaseResult, Verdict } from "./types";
import { REVIEW_TRACK_STYLE } from "./constants";

export interface TrackNotice {
  /** "정밀심사 대상입니다" — verdict에서만 파생 */
  headline: string;
  /** 그 트랙이 무엇을 뜻하는지. 수치와 인과로 잇지 않는다 */
  body: string;
  /** 예측 위험도와 허용 기준선을 나란히 놓은 서술 문장 */
  measure: string;
  /** 과거 같은 구간의 실제 결말. 통계를 못 읽었으면 null (만들어내지 않는다) */
  precedent: string | null;
}

/** 트랙별 본문 — 배정 이유를 기준선 비교로 말하지 않는다 */
const TRACK_BODY: Record<Verdict, string> = {
  자동승인:
    "모형이 위험 신호를 적게 본 구간이라, 담당자가 서류를 확인하는 절차가 비교적 간단합니다. 승인 여부는 담당자가 직접 확인한 뒤 결정합니다.",
  담당자검토:
    "모형이 본 위험도가 경계 구간에 있어, 담당자가 통상 절차로 서류와 사업 상황을 살펴봅니다.",
  자동거절:
    "모형이 위험 신호를 많이 본 구간이라, 담당자가 서류를 더 꼼꼼히 확인합니다. 다만 모형이 보지 못한 사정이 있을 수 있어 최종 판단은 담당자가 합니다.",
};

/**
 * 과거 같은 구간의 실제 결말.
 *
 * 비율을 그대로 쓰고, **나누어떨어지는 경우에만** 분수를 덧붙인다 —
 * 33.3%는 "3건 중 1건"으로 읽어도 사실이지만 7.3%를 "약 14건 중 1건"으로 바꾸면
 * 반올림이 사실을 흔든다.
 */
function fractionHint(pct: number): string {
  // 2~10 사이의 정수 분모로 0.3%p 안에서 떨어질 때만 분수를 병기한다.
  // 33.3% → "3건 중 1건"은 정확하지만 7.3% → "14건 중 1건"은 반올림이 커진다.
  for (let d = 2; d <= 10; d += 1) {
    if (Math.abs(100 / d - pct) <= 0.3) return `(${d}건 중 1건)`;
  }
  return "";
}

/**
 * 맺음 문장은 **세 트랙이 각각 다르다.**
 * 공유하면 안 되는 이유: 일반심사 구간의 부실률(21.1%)은 신속(7.3%)의 3배라
 * "위험이 낮게 나와도"라고 맺으면 본인 위험도를 잘못 말해 준다. 그 구간의 성격은
 * "낮다"가 아니라 "경계에 있어 갈린다"다.
 */
const PRECEDENT_TAIL: Record<Verdict, string> = {
  자동승인: "위험이 낮게 나와도 서류는 그대로 확인합니다.",
  담당자검토:
    "위험 요인과 상쇄 요인이 비슷해 결과가 갈리는 구간이라, 담당자가 통상 절차로 확인합니다.",
  자동거절: "거절이 아니라 더 자세히 보는 단계입니다.",
};

function precedentOf(verdict: Verdict, bands: RiskBandShare[]): string | null {
  const band = bands.find((b) => b.verdict === verdict);
  if (!band) return null;

  const normalPct = Math.round((100 - band.defaultPct) * 10) / 10;
  const normal =
    verdict === "자동거절"
      ? `${normalPct}%${fractionHint(normalPct)}는 끝까지 정상 상환했습니다`
      : `나머지 ${normalPct}%는 정상 상환했습니다`;

  return (
    `과거 이 구간에서 실행된 대출의 실제 부실률은 ${band.defaultPct}%였고, ` +
    `${normal}. ${PRECEDENT_TAIL[verdict]}`
  );
}

/**
 * 신청자 안내문 조립. 신청자 화면과 담당자 화면이 같은 문장을 쓰도록 순수 함수로 둔다.
 *
 * @param bands `stats.json`의 `riskBands`. 못 읽었으면 `null`을 넘긴다 —
 *              `precedent`만 비고 나머지는 결과 필드만으로 만들어진다.
 */
export function composeTrackNotice(
  result: Pick<CaseResult, "verdict" | "pdPct"> &
    Partial<Pick<CaseResult, "grade" | "thresholdPct" | "riskPercentile">>,
  bands: RiskBandShare[] | null,
): TrackNotice {
  const track = REVIEW_TRACK_STYLE[result.verdict];
  return {
    headline: `${track.newLabel}입니다`,
    body: TRACK_BODY[result.verdict],
    measure: measureOf(result),
    precedent: bands ? precedentOf(result.verdict, bands) : null,
  };
}

/**
 * 수치 서술 — **있는 것만 말한다.**
 *
 * 실제 모델 서버는 등급도 허용 기준선도 주지 않는다(대신 `risk_percentile`). 없는 값을
 * "undefined등급"으로 흘리거나 0으로 채우면 근거 없는 수치가 화면에 나간다.
 */
function measureOf(
  r: Pick<CaseResult, "pdPct"> &
    Partial<Pick<CaseResult, "grade" | "thresholdPct" | "riskPercentile">>,
): string {
  const parts = [`예측 위험도 ${r.pdPct.toFixed(2)}%`];
  if (r.grade) parts.push(`${r.grade}등급`);
  if (r.riskPercentile != null) parts.push(`전체 상위 ${r.riskPercentile.toFixed(1)}%`);
  if (r.thresholdPct != null) parts.push(`허용 기준선 ${r.thresholdPct.toFixed(1)}%`);
  return parts.join(" · ");
}

/** 담당자 화면의 안내문 편집칸 초기값 — 조립 문장을 한 덩어리로 합친다 */
export function trackNoticeText(n: TrackNotice): string {
  return [n.headline + ".", n.body, n.measure, n.precedent]
    .filter(Boolean)
    .join("\n\n");
}
