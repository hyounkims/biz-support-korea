import { afterEach, describe, expect, it } from "vitest";
import { composeTrackNotice, trackNoticeText } from "./notice";
import {
  humanReviewNotice,
  humanReviewTooltip,
  pastCaseNotice,
  pastTrackQualifier,
  REVIEW_TRACK_STYLE,
} from "./constants";
import { APPLY_LABEL, validateApplyForm } from "./applyForm";
import { setLang } from "../i18n/lang";
import { tr } from "../i18n/glossary";
import { MODEL_FACTORS, contributionsAsReasons } from "./pipeline";
import type { Verdict } from "./types";

// 수정 전 ko 출력을 캡처한 스냅샷
const KO_SNAPSHOT: Record<string, any> = {
 "자동승인": {
  "n": {
   "headline": "신속심사 대상입니다",
   "body": "모형이 위험 신호를 적게 본 구간이라, 담당자가 서류를 확인하는 절차가 비교적 간단합니다. 승인 여부는 담당자가 직접 확인한 뒤 결정합니다.",
   "measure": "예측 위험도 12.35% · B등급 · 전체 상위 23.4% · 허용 기준선 17.7%",
   "precedent": "과거 이 구간에서 실행된 대출의 실제 부실률은 7.3%였고, 나머지 92.7%는 정상 상환했습니다. 위험이 낮게 나와도 서류는 그대로 확인합니다."
  },
  "text": "신속심사 대상입니다.\n\n모형이 위험 신호를 적게 본 구간이라, 담당자가 서류를 확인하는 절차가 비교적 간단합니다. 승인 여부는 담당자가 직접 확인한 뒤 결정합니다.\n\n예측 위험도 12.35% · B등급 · 전체 상위 23.4% · 허용 기준선 17.7%\n\n과거 이 구간에서 실행된 대출의 실제 부실률은 7.3%였고, 나머지 92.7%는 정상 상환했습니다. 위험이 낮게 나와도 서류는 그대로 확인합니다.",
  "s": {
   "track": "신속심사",
   "newLabel": "신속심사 대상",
   "pastLabel": "신속심사 구간",
   "hint": "모형이 위험도를 낮게 본 구간이라 서류 확인이 비교적 간단한 트랙입니다. 승인 여부는 담당자가 직접 확인한 뒤 결정합니다."
  }
 },
 "담당자검토": {
  "n": {
   "headline": "일반심사 대상입니다",
   "body": "모형이 본 위험도가 경계 구간에 있어, 담당자가 통상 절차로 서류와 사업 상황을 살펴봅니다.",
   "measure": "예측 위험도 12.35% · B등급 · 전체 상위 23.4% · 허용 기준선 17.7%",
   "precedent": "과거 이 구간에서 실행된 대출의 실제 부실률은 21.1%였고, 나머지 78.9%는 정상 상환했습니다. 위험 요인과 상쇄 요인이 비슷해 결과가 갈리는 구간이라, 담당자가 통상 절차로 확인합니다."
  },
  "text": "일반심사 대상입니다.\n\n모형이 본 위험도가 경계 구간에 있어, 담당자가 통상 절차로 서류와 사업 상황을 살펴봅니다.\n\n예측 위험도 12.35% · B등급 · 전체 상위 23.4% · 허용 기준선 17.7%\n\n과거 이 구간에서 실행된 대출의 실제 부실률은 21.1%였고, 나머지 78.9%는 정상 상환했습니다. 위험 요인과 상쇄 요인이 비슷해 결과가 갈리는 구간이라, 담당자가 통상 절차로 확인합니다.",
  "s": {
   "track": "일반심사",
   "newLabel": "일반심사 대상",
   "pastLabel": "일반심사 구간",
   "hint": "위험도가 경계 구간에 있어 담당자가 통상 절차로 살펴보는 트랙입니다."
  }
 },
 "자동거절": {
  "n": {
   "headline": "정밀심사 대상입니다",
   "body": "모형이 위험 신호를 많이 본 구간이라, 담당자가 서류를 더 꼼꼼히 확인합니다. 다만 모형이 보지 못한 사정이 있을 수 있어 최종 판단은 담당자가 합니다.",
   "measure": "예측 위험도 12.35% · B등급 · 전체 상위 23.4% · 허용 기준선 17.7%",
   "precedent": "과거 이 구간에서 실행된 대출의 실제 부실률은 66.7%였고, 33.3%(3건 중 1건)는 끝까지 정상 상환했습니다. 거절이 아니라 더 자세히 보는 단계입니다."
  },
  "text": "정밀심사 대상입니다.\n\n모형이 위험 신호를 많이 본 구간이라, 담당자가 서류를 더 꼼꼼히 확인합니다. 다만 모형이 보지 못한 사정이 있을 수 있어 최종 판단은 담당자가 합니다.\n\n예측 위험도 12.35% · B등급 · 전체 상위 23.4% · 허용 기준선 17.7%\n\n과거 이 구간에서 실행된 대출의 실제 부실률은 66.7%였고, 33.3%(3건 중 1건)는 끝까지 정상 상환했습니다. 거절이 아니라 더 자세히 보는 단계입니다.",
  "s": {
   "track": "정밀심사",
   "newLabel": "정밀심사 대상",
   "pastLabel": "정밀심사 구간",
   "hint": "모형이 위험도를 높게 본 구간이라 담당자가 서류를 더 꼼꼼히 확인하는 트랙입니다. 거절이 아닙니다 — 과거 이 구간에서도 정상 상환한 사례가 상당수 있습니다."
  }
 },
 "min": {
  "headline": "신속심사 대상입니다",
  "body": "모형이 위험 신호를 적게 본 구간이라, 담당자가 서류를 확인하는 절차가 비교적 간단합니다. 승인 여부는 담당자가 직접 확인한 뒤 결정합니다.",
  "measure": "예측 위험도 1.00%",
  "precedent": null
 }
};

const BANDS: any = [
  { verdict: "자동승인", defaultPct: 7.3 },
  { verdict: "담당자검토", defaultPct: 21.1 },
  { verdict: "자동거절", defaultPct: 66.7 },
];
const VERDICTS: Verdict[] = ["자동승인", "담당자검토", "자동거절"];
const input = (v: Verdict) =>
  ({ verdict: v, pdPct: 12.345, grade: "B", riskPercentile: 23.45, thresholdPct: 17.7 }) as any;
const HANGUL = /[가-힣]/;

afterEach(() => setLang("ko"));

describe("notice", () => {
  it("test_notice_ko_unchanged", () => {
    setLang("ko");
    for (const v of VERDICTS) {
      const n = composeTrackNotice(input(v), BANDS);
      expect(n).toEqual(KO_SNAPSHOT[v].n);
      expect(trackNoticeText(n)).toBe(KO_SNAPSHOT[v].text);
      expect(REVIEW_TRACK_STYLE[v].track).toBe(KO_SNAPSHOT[v].s.track);
      expect(REVIEW_TRACK_STYLE[v].newLabel).toBe(KO_SNAPSHOT[v].s.newLabel);
      expect(REVIEW_TRACK_STYLE[v].pastLabel).toBe(KO_SNAPSHOT[v].s.pastLabel);
      expect(REVIEW_TRACK_STYLE[v].hint).toBe(KO_SNAPSHOT[v].s.hint);
    }
    expect(composeTrackNotice({ verdict: "자동승인", pdPct: 1 } as any, null)).toEqual(KO_SNAPSHOT.min);
  });

  it("test_notice_en_no_hangul", () => {
    setLang("en");
    for (const v of VERDICTS) {
      const n = composeTrackNotice(input(v), BANDS);
      expect(JSON.stringify(n)).not.toMatch(HANGUL);
      expect(trackNoticeText(n)).not.toMatch(HANGUL);
      const s = REVIEW_TRACK_STYLE[v];
      expect(`${s.track}${s.newLabel}${s.pastLabel}${s.hint}`).not.toMatch(HANGUL);
    }
    expect(JSON.stringify(composeTrackNotice({ verdict: "자동승인", pdPct: 1 } as any, null))).not.toMatch(HANGUL);
  });

  it("en track label", () => {
    setLang("en");
    expect(REVIEW_TRACK_STYLE["자동승인"].newLabel).toBe("Fast-track review");
  });

  it("APPLY_LABEL en has no Hangul", () => {
    setLang("en");
    expect(Object.values(APPLY_LABEL).join("|")).not.toMatch(HANGUL);
  });

  it("validation messages en have no Hangul", () => {
    setLang("en");
    const ranges: any = {
      creditScore: { min: 1, max: 1000, p1: 10, allowZero: false },
      sohoScore: { min: 1, max: 1000, p1: 10, allowZero: false },
      employeeCount: { min: 0, max: 100, p1: 0, allowZero: true },
      principalWon: { min: 1, max: 1e9, p1: 1, allowZero: false },
      salesWon: { min: 1, max: 1e9, p1: 1, allowZero: false },
    };
    const empty: any = Object.fromEntries(Object.keys(APPLY_LABEL).map((k) => [k, ""]));
    const e = validateApplyForm({ ...empty, employeeCount: "x", principalWon: "5000000000", salesY1Won: "-1", openedYm: "209901", industryCode: "12" }, ranges, []);
    expect(Object.keys(e).length).toBeGreaterThan(3);
    expect(JSON.stringify(e)).not.toMatch(HANGUL);
  });
});

describe("constants function getters follow the runtime language", () => {
  const hangul = /[\u3131-\u318E\uAC00-\uD7A3]/;
  const getters = [pastTrackQualifier, pastCaseNotice, humanReviewTooltip, humanReviewNotice];
  afterEach(() => setLang("ko"));

  it("en is Hangul-free after toggle", () => {
    setLang("en");
    for (const g of getters) {
      expect(g().length).toBeGreaterThan(0);
      expect(g()).not.toMatch(hangul);
    }
  });

  it("ko is Korean after toggling back", () => {
    setLang("en");
    setLang("ko");
    for (const g of getters) expect(g()).toMatch(hangul);
  });
});

describe("MODEL_FACTORS names are translated in en", () => {
  afterEach(() => setLang("ko"));

  it("every factor name has no Hangul via tr() and the data key stays Korean", () => {
    setLang("en");
    for (const f of MODEL_FACTORS) {
      expect(f.name).toMatch(/[\u3131-\u318E\uAC00-\uD7A3]/);
      expect(tr(f.name)).not.toMatch(/[\u3131-\u318E\uAC00-\uD7A3]/);
    }
    const reasons = contributionsAsReasons(Object.fromEntries(MODEL_FACTORS.map((f) => [f.name, 1])));
    for (const r of reasons) expect(r.text).not.toMatch(/[\u3131-\u318E\uAC00-\uD7A3]/);
  });
});
