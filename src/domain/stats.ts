/**
 * 모니터링 통계 타입 (담당자 화면 §7.2-6).
 * extract.py 가 client_results 전체를 집계해 public/data/stats.json 으로 산출한다.
 * 원천 대량 데이터는 브라우저에 내리지 않고 집계 수치만 사용한다 (설계 §4.5).
 *
 * **이 통계는 "심사 결과 분포"가 아니다.** client_results 42,655건은 전부 승인·실행된
 * 과거 이력이므로(원천에 승인/거절 컬럼이 없고 대출실행일 결측 0건) 판정 분포라는 것이
 * 애초에 존재하지 않는다. 말할 수 있는 것은 **실행 후 실제로 어떻게 됐는가**뿐이다.
 * 자세한 경위는 설계 §9.3 ⑨.
 */
import type { Grade, Verdict } from "./types";

/** 모형 위험구간 — 과거 이력에 대해서는 판정이 아니라 사후 위험 등급이다 */
export type RiskBand = "low" | "mid" | "high";

/**
 * 위험구간별 비중 + **실제 부실률**.
 * `verdict`는 원본 데이터 키(`자동판정`)이고 화면 표기는 `RISK_BAND_STYLE`을 쓴다 —
 * 과거 건에 "승인 유력/거절 유력"을 붙이면 전부 통과된 건이 판정된 것처럼 읽힌다.
 */
export interface RiskBandShare {
  verdict: Verdict;
  band: RiskBand;
  count: number;
  pct: number;
  /** 이 구간 실행 건의 실제 부실률 (%) — 이 값이 모형 판별력의 근거다 */
  defaultPct: number;
}

export interface GradeCount {
  grade: Grade;
  count: number;
}

export interface CalibrationPoint {
  grade: Grade;
  predPd: number; // 등급 내 예측 PD 평균 (%)
  actualPd: number; // 등급 내 실측 부실률 (%)
  count: number;
}

export interface TrendPoint {
  month: string; // YYYY-MM
  /** 그 달 실행 건의 실제 부실률 (%) */
  defaultPct: number;
  count: number;
}

export interface CountShare {
  count: number;
  pct: number;
}

export interface Stats {
  total: number;
  /** "executed" = 전부 승인·실행된 과거 이력. 판정 분포로 해석하면 안 된다 */
  sourceKind: "executed";
  /** 실행 후 실제 부실 (사고여부 Y) */
  actualDefault: CountShare;
  closedBusiness: CountShare;
  riskBands: RiskBandShare[];
  /** 판별력 — 위험도 높음 구간이 전체 부실을 얼마나 포함하는가 */
  riskCapture: { topBandPct: number; defaultSharePct: number };
  /**
   * 담당자 검토 없이 판정이 갈리는 비중.
   * **성능 지표가 아니라 정책 변수다** — `serving_table2.py:129-130`이 목표 비중을 재현하도록
   * PD 분위수로 컷을 잡으므로 항상 같은 값이 나온다. 허용 기준선을 어디 두느냐로 정해진다
   * (설계 §9.3 ⑩). 성능 근거는 `riskBands[].defaultPct`와 `calibration`이다.
   */
  policyCutRate: number;
  gradeDist: GradeCount[];
  calibration: CalibrationPoint[];
  trend: TrendPoint[];
}
