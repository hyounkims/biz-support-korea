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

/** 유사매칭 입력 — 체험자가 고르는 4개 조건 */
export interface MatchQuery {
  industryGroup: string;    // 업종 그룹 키
  bizAgeBand: string;       // 업력 구간 키
  salesBand: string;        // 연매출 구간 키
  amountBand: string;       // 신청금액 구간 키
}

/**
 * 유사 사례 조회 결과 — 개별 사례 1건이 아니라 해당 조건 버킷의 집계 통계다.
 * 원천 데이터가 전부 승인·실행된 대출이라(생존자 편향), 대표 1건을 보여주면
 * "이 조건은 항상 좋게 나온다"는 착시가 생긴다. 그래서 표본수·실제부실률을
 * 그대로 보여주고, 등급/판정은 그 실제부실률로부터 사후에 매긴다.
 */
export interface GroupMatchResult {
  query: MatchQuery;
  sampleSize: number;            // 이 조건과 일치하는 승인 사례 수
  actualDefaultRatePct: number;  // 그중 실제 부실률(%)
  predPdPct: number;             // 참고용 평균 예측부도확률(%)
  grade: Grade;
  thresholdPct: number;
  verdict: Verdict;
  reasons: Reason[];             // 버킷 평균 기여도 기준 top3
  noticeText: string;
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
