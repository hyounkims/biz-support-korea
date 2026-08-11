/**
 * 스코어링 어댑터 — L1.5 소켓.
 *
 * 모델 서버(FastAPI)는 계산에 1분 이상 걸릴 수 있어 동기 호출로 기다릴 수 없다.
 * 그래서 스코어링은 applications.ts가 "제출(submit) → 콜백 대기" 방식으로 처리하며,
 * 이 파일은 그 제출이 실패했을 때(모델 서버 미가용) 즉시 결과를 내는 폴백만 담당한다.
 * 폴백은 유사매칭 버킷 대표값을 재사용하므로 항상 동기적으로 즉시 끝난다.
 */
import type { CaseResult, ScoringRequest } from "../domain/types";
import { staticLookupAdapter } from "./lookup";

/** 기존 조회번호와 같은 형식(12자 대문자 hex)의 새 조회번호 발급 */
export function newLookupId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
}

/** 신청금액 구간 대표값 (만원) — 버킷 정의(§5.4)의 중앙값 근사 */
const AMOUNT_REPRESENTATIVE: Record<string, number> = {
  lt2k: 1500,
  k2_4: 3000,
  ge4k: 5000,
};

export interface ScoringAdapter {
  score(req: ScoringRequest, lookupId?: string): Promise<CaseResult>;
}

/** 폴백: 유사매칭 버킷 대표값 기반 임시 스코어링 (모델 서버 미가용 시 사용) */
export const bucketScoringAdapter: ScoringAdapter = {
  async score(req, lookupId = newLookupId()) {
    const base = await staticLookupAdapter.findSimilar(req);
    if (!base) {
      throw new Error(
        "입력하신 조건 조합의 심사 기준 데이터가 없어 즉시 심사를 제공할 수 없습니다. 다른 조건으로 시도해 주세요.",
      );
    }
    const today = new Date().toISOString().slice(0, 10);
    return {
      ...base,
      lookupId,
      maskedName: "신규신청",
      appliedDate: today,
      amountManwon: AMOUNT_REPRESENTATIVE[req.amountBand] ?? base.amountManwon,
      // 신청자가 직접 입력한 표시 필드 — 버킷 대표값 대신 입력값을 우선 사용
      industryName: req.industryName ?? base.industryName,
      region: req.region ?? base.region,
      fundType: req.fundType ?? base.fundType,
    };
  },
};
