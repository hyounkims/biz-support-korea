/**
 * 스코어링 어댑터 — L1.5 소켓.
 *
 * [현재 구현: 임시 클라이언트 스코어링]
 * AWS 모델링 존 API가 아직 개방되지 않아, 유사매칭 버킷 대표값(match-index)을 기반으로
 * 즉석 결과를 생성한다. 인터페이스(ScoringRequest → CaseResult)는 아래 API 계약과 동일하므로
 * 서버 스코어링 개방 시 이 파일의 구현만 fetch 호출로 교체하면 된다 (화면·저장·조회 무변경).
 *
 * [AWS 측과 합의할 API 계약 초안 — 교체 시 이 형태로]
 *   POST /score
 *   요청:  ScoringRequest (업종그룹, 업력구간, 매출구간, 금액구간, 자금유형?)
 *   응답:  CaseResult와 동일 스키마 (조회번호는 임시 발급, 저장 여부는 L2 정책에 따름)
 *   오류:  422 (입력 검증 실패), 503 (모델 미가용)
 */
import type { CaseResult, ScoringRequest } from "../domain/types";
import { staticLookupAdapter } from "./lookup";

export interface ScoringAdapter {
  score(req: ScoringRequest): Promise<CaseResult>;
}

/** 기존 조회번호와 같은 형식(12자 대문자 hex)의 새 조회번호 발급 */
function newLookupId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
}

/** 신청금액 구간 대표값 (만원) — 버킷 정의(§5.4)의 중앙값 근사 */
const AMOUNT_REPRESENTATIVE: Record<string, number> = {
  lt2k: 1500,
  k2_4: 3000,
  ge4k: 5000,
};

export const bucketScoringAdapter: ScoringAdapter = {
  async score(req) {
    const base = await staticLookupAdapter.findSimilar(req);
    if (!base) {
      throw new Error(
        "입력하신 조건 조합의 심사 기준 데이터가 없어 즉시 심사를 제공할 수 없습니다. 다른 조건으로 시도해 주세요.",
      );
    }
    const today = new Date().toISOString().slice(0, 10);
    return {
      ...base,
      lookupId: newLookupId(),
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
