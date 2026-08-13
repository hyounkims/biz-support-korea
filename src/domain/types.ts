/**
 * 도메인 타입 — 화면 계층이 의존하는 유일한 계약.
 * 데이터가 정적 JSON(L1), Supabase(L2), 스코어링 API(L1.5) 어디서 오든
 * 이 형태로 변환되어 화면에 전달된다.
 */

export type Verdict = "자동승인" | "담당자검토" | "자동거절";

export type Grade = "A" | "B" | "C" | "D1" | "D2" | "E";

export const GRADE_ORDER: Grade[] = ["A", "B", "C", "D1", "D2", "E"];

/** 판정 사유 1건 — 텍스트와 PD 영향(pp) */
export interface Reason {
  text: string;
  /** 양수 = 위험 증가 요인, 음수 = 위험 감소(긍정) 요인 */
  impactPp: number;
}

/** 결과 객체 — client_results 1행에 대응 */
export interface CaseResult {
  /** 무작위 조회번호 (개인정보 아님) */
  lookupId: string;
  maskedName: string;
  industryName: string;
  region: string;
  fundType: string;
  appliedDate: string;      // YYYY-MM-DD
  amountManwon: number;

  pdPct: number;            // 예측 부도확률 (%)
  grade: Grade;
  thresholdPct: number;     // 허용 부실률 기준선 (%)
  verdict: Verdict;

  reasons: Reason[];        // 항상 1~3건, 영향 절대값 내림차순
  noticeText: string;       // 신청자 안내문 (판정별 템플릿)

  /** L2에서 채워짐: 담당자 확정/이의제기 상태. L1에서는 항상 undefined */
  status?: CaseStatus;

  /** 업종그룹 키(food/retail/...) — 업종 분포 비교(§DistributionChart)에 사용. 없을 수 있음 */
  industryGroup?: string;
}

/** 대표 사례 카드 (체험 시작 화면) */
export interface CuratedCase {
  result: CaseResult;
  /** 카드에 표시할 한 줄 스토리 */
  storyLine: string;
}

/** 유사매칭 입력 — 체험자가 고르는 5개 조건(세부업종·자금유형·업력·매출·금액) */
export interface MatchQuery {
  industryGroup: string;    // 업종 그룹 키 (폼 표시용)
  industryName: string;     // 세부업종명 — 통계 조회의 실제 키
  fundType: string;         // 정책자금 유형 — 통계 조회의 실제 키
  bizAgeBand: string;       // 업력 구간 키
  salesBand: string;        // 연매출 구간 키
  amountBand: string;       // 신청금액 구간 키
}

/** 마진 평균(다른 조건은 섞은 채 이 구간의 평균만) — n으로 신뢰도 판단 */
export interface MarginalMean {
  n: number;
  mean: number;
}

/** 평균·중위값 쌍 — 평균은 치우친 분포에서 왜곡될 수 있어 중위값을 함께 참고 */
export interface MeanMedian {
  mean: number;
  median: number;
}

/** 세부업종(×자금유형) 단위 통계 — Level 1(기준선) */
export interface DetailStat {
  n: number;
  mean: number;
  std: number;
  min: number;
  max: number;
  fellBackToIndustryOnly: boolean; // 세부업종×자금유형 표본 부족 시 세부업종 단독으로 대체됐는지
  // 위험도(PD)만으로는 매출 규모 등과 섞여 방향이 헷갈릴 수 있어(예: 희망금액),
  // 업력·연매출·금액 각각의 실제 값(연속값) 평균·중위값을 그대로 함께 제공한다.
  bizAgeYears: MeanMedian;
  salesManwon: MeanMedian;
  amountManwon: MeanMedian;
  byAge: Record<string, MarginalMean>;
  bySales: Record<string, MarginalMean>;
  byAmount: Record<string, MarginalMean>;
}

/** "무엇을 바꾸면 좋아지는지" 추천 1건 */
export interface LeverRecommendation {
  dimension: "bizAgeBand" | "salesBand" | "amountBand";
  label: string;
  currentBand: string;
  recommendedBand: string;
  currentMean: number;
  recommendedMean: number;
  improvementPp: number; // 양수(개선분)만 추천에 포함
}

/**
 * 유사 사례 조회 결과 — 세부업종×자금유형 기준선(Level 1) 대비, 신청자의 업력/매출/금액
 * 각각을 마진 평균으로 비교한 결과. 원천이 전부 승인·실행 대출이라(생존자 편향) 대표
 * 1건 방식은 항상 좋게 보이는 착시가 있었다 — 그래서 "평균 대비 내 위치"로 대체한다.
 */
export interface DetailMatchResult {
  query: MatchQuery;
  baseline: DetailStat;             // Level 1
  currentAgeMean: MarginalMean;      // 신청자의 업력 구간 마진 평균
  currentSalesMean: MarginalMean;
  currentAmountMean: MarginalMean;
  currentAverage: number;            // 위 3개 마진 평균의 평균 — "신청 조건의 종합 위치"
  worseThanBaseline: boolean;
  recommendations: LeverRecommendation[]; // worseThanBaseline일 때만 채워짐, 개선폭 내림차순
}

/** PD(%) 분포 히스토그램 구간 1개 */
export interface HistogramBin {
  binStart: number;
  binEnd: number;
  count: number;
}

/** 업종(그룹 또는 그룹×자금유형) 단위 PD 분포 통계 — 실제 히스토그램 기반(정규분포 가정 안 함) */
export interface DistributionStat {
  n: number;
  mean: number;
  std: number;
  min: number;
  max: number;
  histogram: HistogramBin[];
}

/** 분포 대비 현재 값의 위치 판정 */
export type PositionLabel = "positive" | "average" | "caution" | "outlierWorse";

/** 현재 값을 업종 분포와 비교한 결과 — 화면이 그래프+해석문구를 그리는 데 쓰는 계약 */
export interface PositionCompare {
  stat: DistributionStat;
  currentValue: number;
  label: PositionLabel;
  message: string;
}

/** ---------- 확장용 (L1에서는 스텁이 사용) ---------- */

/** L2: 상태 머신. 자동판정 이후의 후속 상태 */
export type CaseStatus =
  | { kind: "auto" }                                   // 자동판정 그대로
  | { kind: "appealed"; appealedAt: string }           // 이의제기 접수됨
  | { kind: "reviewed"; finalVerdict: "승인" | "거절"; reviewedAt: string };

/** L2: 이의제기 요청 */
export interface AppealRequest {
  lookupId: string;
  reasonText: string;
}

/** L1.5: 즉시 스코어링 요청 — AWS API 계약 (프론트는 호출부만 보유) */
export interface ScoringRequest {
  industryGroup: string;
  bizAgeBand: string;
  salesBand: string;
  amountBand: string;
  fundType?: string;
  /** 표시용 입력 필드 — 스코어링 피처가 아니라 결과 화면·저장에 그대로 반영된다 */
  industryName?: string;
  region?: string;
}
