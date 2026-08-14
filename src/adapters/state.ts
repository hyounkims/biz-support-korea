/**
 * 상태 어댑터 — L2 확장 소켓.
 * L1 구현: 아무것도 저장하지 않고 안내 응답만 반환하는 스텁.
 * L2 전환: Supabase 상태 테이블(appeals, decisions) 구현으로 이 파일만 교체.
 * 화면의 이의제기·검토요청 버튼은 지금부터 이 어댑터를 호출한다.
 */
import type { AppealRequest, CaseStatus } from "../domain/types";

export interface StateAdapter {
  submitAppeal(req: AppealRequest): Promise<{ accepted: boolean; message: string }>;
  getStatus(lookupId: string): Promise<CaseStatus | null>;
}

export const stubStateAdapter: StateAdapter = {
  async submitAppeal(_req) {
    return {
      accepted: false,
      message:
        "이의제기 접수는 실서비스에서 제공되는 기능입니다. 체험판에서는 절차 안내만 제공됩니다.",
    };
  },
  async getStatus(_lookupId) {
    return null; // L1: 상태 없음 (모형이 배정한 심사 트랙이 최종 표시)
  },
};
