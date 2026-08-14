/**
 * 모니터링 통계 타입 (담당자 화면 §7.2-6).
 * extract.py 가 client_results 전체를 집계해 public/data/stats.json 으로 산출한다.
 * 원천 대량 데이터는 브라우저에 내리지 않고 집계 수치만 사용한다 (설계 §4.5).
 */
import type { Grade, Verdict } from "./types";

export interface VerdictShare {
  verdict: Verdict;
  count: number;
  pct: number;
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
  autoRate: number; // 판정 명확 비율 (%) — 모형이 승인·거절로 분리한 비중
  count: number;
}

export interface Stats {
  total: number;
  autoProcessRate: number;
  verdictDist: VerdictShare[];
  gradeDist: GradeCount[];
  calibration: CalibrationPoint[];
  trend: TrendPoint[];
}
