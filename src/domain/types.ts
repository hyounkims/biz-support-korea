/**
 * 도메인 타입 — 화면 계층이 의존하는 유일한 계약.
 * 데이터가 정적 JSON(L1), Supabase(L2), 스코어링 API(L1.5) 어디서 오든
 * 이 형태로 변환되어 화면에 전달된다.
 */

/**
 * `client_results.자동판정` / 신규 접수건 결과의 구간 키.
 *
 * ⚠ **이 값을 화면에 그대로 쓰지 않는다.** "자동승인/자동거절"은 사람 없이 처리된다는
 * 뜻으로 읽혀 사실과 다르다(모든 심사는 담당자가 한다). 표시는 반드시
 * `REVIEW_TRACK_STYLE`(신속심사/일반심사/정밀심사)을 거친다.
 * 값 자체는 모델링 존과의 스키마 계약이라 유지한다(설계 §5.2).
 */
export type Verdict = "자동승인" | "담당자검토" | "자동거절";

export type Grade = "A" | "B" | "C" | "D1" | "D2" | "E";

export const GRADE_ORDER: Grade[] = ["A", "B", "C", "D1", "D2", "E"];

/** 위험 요인 1건 — 텍스트와 PD 영향(pp) */
export interface Reason {
  text: string;
  /** 양수 = 위험 증가 요인, 음수 = 위험 감소(긍정) 요인 */
  impactPp: number;
}

/** counterfactual 비교의 개별 요인 1건(`opendata_CF`의 factor_N_*) */
export interface CounterfactualFactor {
  key: string;
  nameKo: string;
  /** "위험을 높임" | "위험을 낮춤" — 서버 원문 그대로 */
  directionKo: string;
  effectScore: number;
  inputValueText: string | null;
  cfValueText: string | null;
  explanationKo: string;
  /** "보완점" | "참고 요인" — 서버가 이미 "바꿀 수 있는 정보인지"를 판정해서 준다 */
  interpretationKo: string;
}

/** counterfactual 비교 결과(`opendata_CF`) 전체 */
export interface CounterfactualInfo {
  comparisonLabelKo: string;
  comparisonScopeKo: string;
  tableExplanationKo: string;
  fallbackUsed: boolean;
  /** factor_1~3, 서버가 준 순서 그대로(이미 효과 큰 순) */
  factors: CounterfactualFactor[];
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
  verdict: Verdict;

  /**
   * ---- 아래 둘은 `client_results`(과거 사례)에만 있다 ----
   *
   * 실제 모델 서버는 등급도 허용 기준선도 주지 않는다(`ensemble`에 `risk_percentile`이
   * 대신 온다). **파생하지 않는다** — 등급 경계는 그 데이터의 PD 분위수로 정해진 것이라
   * 다른 모형의 출력에 갖다 붙이면 근거 없는 등급이 된다.
   * 없으면 화면이 등급 스펙트럼·기준선 카드를 숨긴다.
   */
  grade?: Grade;
  thresholdPct?: number;    // 허용 부실률 기준선 (%)

  /**
   * ---- 실제 모델 서버 응답에만 있다 (`ensemble`) ----
   * 등급 대신 "이 조건이 전체에서 어디쯤인지"를 말해 준다.
   */
  riskPercentile?: number;
  /** 서버가 준 위험 라벨 원문(양호/주의/위험). 트랙 확정에 실패했을 때 함께 표기한다 */
  riskLabel?: string;
  /**
   * 위험 구간 경계(%, `pdPct`와 같은 스케일). `caution`부터 "주의", `risk`부터 "위험" 구간이다.
   * 과거 사례(`client_results`)엔 없다 — 그쪽은 `grade`+`thresholdPct` 스펙트럼을 대신 쓴다.
   */
  cautionThresholdPct?: number;
  /** 내부 전용 — mock 모드(MODEL_MODE=mock)가 만든 결과. 화면에 mock임을 표시하지 않는다 */
  isMock?: boolean;
  riskThresholdPct?: number;
  /**
   * 서버 `shap_top3` 원본.
   * **원소 형태를 아직 모른다**(mock 모드라 빈 배열) — 형태를 안다고 가정한 타입을 적으면
   * 실제 값이 왔을 때 조용히 어긋난다. 확인된 뒤 좁힌다(설계 §9.3 ⑰).
   */
  rawReasons?: unknown[];
  /**
   * counterfactual 비교 결과(`opendata_CF`) — "반대 판정을 받은 비슷한 회원과 비교했을 때
   * 무엇이 달랐는가". `interpretationKo`가 이미 서버 쪽에서 "보완점"/"참고 요인"으로
   * 구분돼 온다 — 신청자 화면은 "보완점"만, 담당자 화면은 전부 보여준다.
   */
  counterfactual?: CounterfactualInfo;

  reasons: Reason[];        // 항상 1~3건, 영향 절대값 내림차순
  /**
   * 모형 8개 요인의 기여도(pp). `reasons`는 이 값을 절대값 순으로 3개 자른 것이라,
   * 전체를 보려면 이쪽이 필요하다.
   *
   * ⚠ **0은 결측이 아니다** — 기존이력 "이력없음", 씬파일러 미해당이 0.00으로 나온다.
   * 0을 "정보 없음"으로 표시하면 안 된다.
   * 옛 배포본 JSON에는 없을 수 있어 optional이다.
   */
  contributions?: Record<string, number>;
  /**
   * 모델이 만든 신청자 안내문 (구간별 템플릿).
   * ⚠ **신청자 화면에 그대로 내보내지 않는다** — "지원이 어렵습니다" 같은 표현이 들어 있다.
   * 화면 문장은 `domain/notice.ts`의 `composeTrackNotice`가 조립한다(설계 §9.3 ⑫).
   * 담당자 화면에서 원문 참고용으로만 노출한다.
   */
  noticeText: string;

  /** L2에서 채워짐: 담당자 확정/이의제기 상태. L1에서는 항상 undefined */
  status?: CaseStatus;

  /** 업종그룹 키(food/retail/...) — 업종 분포 비교(§DistributionChart)에 사용. 없을 수 있음 */
  industryGroup?: string;

  /**
   * ---- 담당자 화면의 "동종 집단 대비 이 건" 비교용 (설계 §5.2) ----
   * 신청자 화면은 쓰지 않는다(체험자가 입력한 조건이 아니므로).
   * `industryKey`는 **원본 5자리 표준산업분류 코드**다 — taxonomy 개별 항목이 아닐 수 있으므로
   * 조회 전에 `resolveIndustryKey`로 실제 존재하는 노드(코드 또는 그룹 rollup)로 바꿔야 한다.
   * 옛 배포본 JSON에는 없을 수 있어 optional이다.
   */
  industryKey?: string;
  bizAgeYears?: number | null;
  salesManwon?: number | null;
}

/**
 * 과거 실행 건의 실제 결말.
 *
 * `client_results`는 전부 승인·실행된 이력이라 "판정"이 아니라 **실행 후 결말**만 말할 수 있다.
 * `modelAgreed`가 false인 건(모형은 위험하게 봤지만 정상 상환 등)도 감추지 않는다 —
 * 모형이 틀릴 수 있어서 담당자가 최종 결정한다는 근거가 되기 때문이다.
 */
export interface CaseOutcome {
  defaulted: boolean;
  closed: boolean;
  /** "부실(폐업)" | "부실" | "정상 상환" */
  label: string;
  modelRisk: "low" | "mid" | "high";
  /** 모형 평가와 실제 결말이 같은 방향인가 */
  modelAgreed: boolean;
}

/** 대표 사례 카드 (체험 시작 화면) — 과거 실행 건이다 */
export interface CuratedCase {
  result: CaseResult;
  /** 카드에 표시할 한 줄 스토리 — 모형이 본 것 + 실제 결말 */
  storyLine: string;
  /** 실제 결말. 옛 배포본 JSON에는 없을 수 있어 optional */
  outcome?: CaseOutcome;
}

/**
 * 유사조건 통계 조회 입력.
 *
 * 밴드(구간)는 폼 표시·폴백·기존 API 계약 유지용이고, **비교·추천의 기준은 실제 수치 3개**다.
 * 수치가 null이면 밴드 대표값으로 폴백한다(`domain/bands.ts`의 resolveAge/Sales/Amount).
 */
export interface MatchQuery {
  industryGroup: string;    // 업종그룹 키 (폼 1단 셀렉트)
  industryKey: string;      // 세부업종 키 — 통계 조회의 실제 키 (5자리 코드 또는 "{group}:__other__")
  industryName: string;     // 세부업종 표시명
  fundType: string;         // 정책자금 유형 — 통계 조회의 키
  bizAgeBand: string;
  salesBand: string;
  amountBand: string;
  bizAgeYears: number | null;   // 년, 소수점 허용
  salesManwon: number | null;   // 만원
  amountManwon: number | null;  // 만원
}

/**
 * 신용점수 밴드 — `extract.py`가 CB신용평점 실측 4분위로 산출한다.
 * `median`은 그 구간의 **실제 중앙값**이고, 사용자가 구간만 고르면 이 값을 보낸다
 * (업력·매출·금액 대표값과 같은 규칙, `bands.ts`).
 */
export interface CreditBand {
  key: string;
  /** null = 하한 없음 */
  min: number | null;
  /** null = 상한 없음 (미포함 상한) */
  max: number | null;
  n: number;
  pct: number;
  median: number;
}

/**
 * 신청자가 선택 입력을 비웠을 때 **서버가 채우는 모집단 기준값**.
 * 화면이 "기본값으로 계산됐다"고 말할 때 무엇으로 채웠는지 함께 밝히는 데 쓴다.
 */
export interface PopulationDefaults {
  creditScore: number;
  salesVolatility: number;
  /** 씬파일러 비율(%) — CB신용평점 결측 기준이다. "대출 이력 없음"이 아니다 */
  thinFilePct: number;
  priorHistory: string;
}

/**
 * 전체 표준산업분류코드 (1,015종) — `industries`(표본 30건 이상 270종)와 다르다.
 *
 * rollup("기타 ○○ 업종")을 고른 사용자는 코드가 없으므로, 심사 신청 때 여기서 정확한
 * 업종을 찾아 고른다. 전체의 16%가 rollup이라 무시할 규모가 아니다.
 */
export interface IndustryCode {
  code: string;
  name: string;
  group: string;
}

/** 사업장소유구분 선택지 — 실측 2종(임차 85.7% / 자가 14.3%) */
export interface OwnershipType {
  value: string;
  n: number;
  pct: number;
}

/**
 * 필수 숫자 항목의 유효 범위. `extract.py`가 실측으로 산출한다.
 *
 * `allowZero`가 필요한 이유: **그 도메인에서 0이 정상값인지는 데이터가 아니라 의미로
 * 정해진다.** 상시근로자수 0명은 전체의 43%(18,496건)인 정상값이고, SOHO신용평점 0은
 * 17건 섞인 오류다. 하나의 파서를 재사용하면 전자를 미입력으로 삼킨다(설계 §9.3 ⑯).
 */
export interface FieldRange {
  min: number;
  max: number;
  /** 0을 제외한 하한 후보 — 명백한 오입력을 거를 때 쓴다 */
  p1: number;
  p99: number;
  allowZero: boolean;
  zeroCount: number;
}

export type FieldRangeKey =
  | "creditScore"
  | "sohoScore"
  | "employeeCount"
  | "principalWon"
  | "salesWon";

/** 업종 taxonomy 항목 — detail-stats.json이 유일한 정의처 (설계 §5.4-(1)) */
export interface IndustryGroupOption {
  key: string;
  label: string;
  n: number;
}

export interface IndustryOption {
  key: string;    // 5자리 표준산업분류 코드 또는 "{group}:__other__" 합성 키
  name: string;
  group: string;
  n: number;
}

/**
 * 집계 레벨 — 폴백 사다리에서 실제로 사용된 단위.
 * 화면에 n과 함께 반드시 표기한다. 표기를 빼면 서로 다른 레벨의 숫자가
 * 같은 근거처럼 읽힌다(자금유형 현황은 업종그룹 단위, 3개 값 비교는 세부업종 단위).
 */
export type StatLevel = "detailFund" | "detail" | "groupFund" | "group";

/**
 * 한 차원(업력/연매출/희망금액)의 실제 값 통계.
 * `n`이 차원마다 다르다 — 연매출은 원천 결측이 17.9%라 유효 표본이 작다.
 * 평균이 주 지표지만 분포가 치우쳐 있어(연매출 평균 5.9억 vs 중위값 3.07억)
 * 화면은 중위값을 반드시 병기한다.
 */
export interface DimensionStat {
  n: number;
  mean: number;
  median: number;
  p25: number;
  p75: number;
  /**
   * 전례(과거 실행 사례) 범위.
   * 화면의 판정선은 **p5/p95**를 쓴다 — `min`/`max`에는 극단 사례가 섞여 있어
   * (업력 0.0년 85건, 연매출 0원 77건) 그걸 "전례 한계"로 보여주면
   * "아무 조건이나 실행됐다"는 잘못된 신호가 된다. min/max는 참고 표기용.
   */
  min: number;
  max: number;
  p5: number;
  p95: number;
}

/** 세부업종(×자금유형) 집단의 실제 스펙 통계 */
export interface DetailStat {
  level: StatLevel;
  n: number;
  bizAgeYears: DimensionStat;
  salesManwon: DimensionStat;
  amountManwon: DimensionStat;
  /** 참고용 — 주 비교 지표가 아니다. 실제 예측은 모델 서버가 한다 */
  pdPct: { mean: number; median: number };
}

export type DimensionKey = "bizAge" | "sales" | "amount";

/** 내 값 vs 집단 평균 — 차원 1개 비교 결과 */
export interface DimensionCompare {
  dimension: DimensionKey;
  label: string;
  /**
   * 비교 대상 값. **null이면 "원천에 정보 없음"** — 담당자 화면에서 매출 결측 건이 그렇다.
   * 신청자 화면은 구간 대표값으로 폴백하므로 항상 값이 있지만, 담당자 화면에서 폴백하면
   * 남의 매출을 지어내 결정 근거로 제시하는 셈이라 null을 그대로 전달한다.
   */
  myValue: number | null;
  /** 숫자 입력 없이 밴드 대표값으로 폴백된 값인지 — 화면에 "대략" 표시용 */
  isFallback: boolean;
  stat: DimensionStat;
  /** (내 값 - 평균) / 평균 * 100. 부호는 값의 크기 방향 그대로 */
  diffPct: number;
  /** 유불리 판정. 희망금액은 많을수록 불리하므로 방향이 반대다 */
  verdict: "above" | "near" | "below";
  /** 불리한 방향의 격차(%). 유리하거나 near면 0 — 추천 정렬 키 */
  shortfallPct: number;
  /**
   * 전례 한계 — 과거 실행 사례에서 이 차원이 가장 불리했던 수준(불리한 방향의 5% 분위).
   * 업력·연매출은 낮을수록 불리해 p5, 희망금액은 많을수록 불리해 p95를 쓴다.
   */
  precedentLimit: number;
  /** 전례 범위 안에 있는가. myValue가 null이면 판정 불가라 null */
  withinPrecedent: boolean | null;
}

/** 개선 추천 1건. 업력 부족은 "안정성 입증 서류"(documents)로 흡수된다 */
export interface LeverRecommendation {
  kind: "documents" | "sales" | "amount";
  title: string;
  detail: string;
  shortfallPct: number;
}

/** 업종그룹의 자금유형별 신청 현황 — **정보 제공 전용**. 변경을 권하지 않는다 */
export interface FundMixEntry {
  fundType: string;
  n: number;
  bizAgeMean: number;
  salesMean: number;
  amountMean: number;
  /**
   * 이 업종그룹×자금유형 조합의 표본이 10건 미만(0건 포함)이라 평균을 화면에 내지
   * 않는다 — `n`/평균 3개는 의미 없는 placeholder(0)다. 목록에서 아예 빼면 신청자가
   * 고른 자금유형이 자기 업종에 없는 것처럼 보이므로, **행은 유지하고 수치만 가린다**
   * (extract.py의 `MIN_N_FUND_MIX`).
   */
  insufficientSample?: boolean;
}

/**
 * 유사조건 통계 비교 결과.
 *
 * 원천이 전부 승인·실행된 대출이라(생존자 편향) 유사사례 1건을 보여주면 항상 좋게만
 * 보였다 — 그래서 "같은 조건 집단의 실제 스펙 평균 대비 내 위치"로 대체했다(설계 §9.2 ①).
 */
export interface DetailMatchResult {
  query: MatchQuery;
  /** 폴백 사다리로 결정된 기준 집단. level/n을 화면에 반드시 표기할 것 */
  baseline: DetailStat;
  /** 항상 3건 (업력/연매출/희망금액) */
  dimensions: DimensionCompare[];
  /** 최대 2건, shortfallPct 내림차순. 모든 차원이 평균 이상이면 빈 배열 */
  recommendations: LeverRecommendation[];
  /** 업종그룹 단위, 건수 내림차순 */
  fundMix: FundMixEntry[];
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

/**
 * L1.5: 스코어링 요청 — 모델 서버(FastAPI)와의 계약.
 *
 * ⚠ 밴드 키는 **의도적으로 유지**한다(모델 서버가 이미 받고 있을 수 있으므로 additive 변경).
 *   단 밴드 경계 자체는 실데이터에 맞게 재조정됐으므로 `salesBand`/`amountBand`의
 *   **값 목록이 바뀌었다** — 모델 서버 담당자와 확인 필요(설계 §6).
 */
export interface ScoringRequest {
  industryGroup: string;
  bizAgeBand: string;
  salesBand: string;
  amountBand: string;
  fundType?: string;
  /** 표시용 입력 필드 — 스코어링 피처가 아니라 결과 화면·저장에 그대로 반영된다 */
  industryName?: string;
  /**
   * 세부업종 키. rollup 항목(`food:__other__`, `etc:__other__`)은 표준산업분류 코드가 없는
   * **합성 키**이므로 모델 피처로 쓸 수 없다 — `industryName`과 같은 표시·저장용 지위다.
   */
  industryKey?: string;
  region?: string;
  /** 실제 수치 — 밴드보다 정밀한 입력. additive 추가(2026-08-13) */
  bizAgeYears?: number;
  salesManwon?: number;
  amountManwon?: number;

  /**
   * ---- 선택 입력 (2026-08-15 추가) ----
   * 모형이 보는 8개 요인 중 폼이 받지 못하던 것들이다. 비우면 서버가 모집단 기준값으로
   * 채우고, 화면은 그 사실을 밝힌다(설계 §9.3 ⑭).
   *
   * ⚠ **씬파일러 필드는 두지 않는다.** 모형의 `thin`은 `CB신용평점` 결측이지
   * "사업자 대출 이력 없음"이 아니다(`serving_table2.py:71`). 없는 인과를 폼에서 만들면
   * §9.3 ⑬을 반복한다 — `creditScore: null`을 보내고 판정은 서버가 한다.
   */
  creditBand?: string;
  /** 신용점수. 구간만 고르면 그 구간의 실제 중앙값, "모름"이면 **null** */
  creditScore?: number | null;
  /** 직전 3개년 매출(만원, 최근순). 매출변동성(3개년 CV) 계산용 */
  salesY1Manwon?: number;
  salesY2Manwon?: number;
  salesY3Manwon?: number;
  /**
   * 과거 정책자금 이력 — 모형의 `기존정책자금이력`(이력없음/성실상환/연체이력)과 값이
   * 1:1로 대응한다. 다만 모형 쪽은 **같은 기업의 과거 대출 결과에서 유도**한 값이고
   * (`serving_table2.py:21-33`) 이건 **자기 신고**다 — 서버와 취급 방식을 합의해야 한다.
   */
  priorFundHistory?: "none" | "onTime" | "delinquent";

  /**
   * ---- 심사 신청 필수 항목 (2026-08-18) ----
   * `/apply`에서 전부 받는다. 정의와 근거는 `domain/applyForm.ts` 참조.
   * `ScoringExtras`와 같은 필드를 갖는다 — 그쪽이 폼 → 요청 변환의 출발점이다.
   */
  /** SOHO신용평점. `creditScore`와 같은 이유로 "모름"이면 **null**(2026-08-19) */
  sohoScore?: number | null;
  /** 표준산업분류코드 5자리. `industryKey`(rollup 가능)와 달리 **항상 실제 코드**다 */
  industryCode?: string;
  principalWon?: number;
  /** 개업일자 YYYYMM */
  openedYm?: string;
  ownershipType?: string;
  /** 상시근로자수. **0명이 정상값**이다 — 0을 미입력으로 취급하면 안 된다(§9.3 ⑯) */
  employeeCount?: number;
}
