/**
 * 스코어링 어댑터 — L1.5 확장 소켓.
 * L1 구현: 사용되지 않는 스텁 (호출 시 미제공 안내).
 * L1.5 전환: AWS 측 스코어링 API 개방 시 fetch 구현으로 교체.
 *
 * [AWS 측과 합의할 API 계약 초안]
 *   POST /score
 *   요청:  ScoringRequest (업종그룹, 업력구간, 매출구간, 금액구간, 자금유형?)
 *   응답:  CaseResult와 동일 스키마 (조회번호는 임시 발급, 저장 여부는 L2 정책에 따름)
 *   오류:  422 (입력 검증 실패), 503 (모델 미가용)
 */
import type { CaseResult, ScoringRequest } from "../domain/types";

export interface ScoringAdapter {
  score(req: ScoringRequest): Promise<CaseResult>;
}

export const stubScoringAdapter: ScoringAdapter = {
  async score(_req) {
    throw new Error(
      "즉시 심사는 아직 제공되지 않습니다. 현재는 유사 사례 조회 방식으로 체험할 수 있습니다.",
    );
  },
};
