const ko = {
  submitFailed: (msg: string) => `신청 접수에 실패했습니다: ${msg}`,
  decisionColumnMissing:
    "결정 저장용 컬럼이 아직 없습니다. supabase/migrations/0006_staff_decision.sql을 적용해 주세요.",
  decisionSaveFailed: (msg: string) => `결정 저장에 실패했습니다: ${msg}`,
  decisionApproved: "승인 확정",
  decisionRejected: "거절 확정",
  decisionHeld: "보류",
  scoringError: "심사 중 오류가 발생했습니다.",
  emptyResult: "결과 데이터가 비어 있습니다.",
  newApplication: "신규신청",
  unknownBand: "(알 수 없음)",
  creditBelow: (max: number) => `${max}점 미만`,
  creditAtLeast: (min: number) => `${min}점 이상`,
  creditRange: (min: number, max: number) => `${min}~${max}점`,
  appealNotice:
    "이의제기 접수는 실서비스에서 제공되는 기능입니다. 체험판에서는 절차 안내만 제공됩니다.",
  industryUnset: "(업종 미지정)",
};

const en: typeof ko = {
  submitFailed: (msg) => `Could not submit the application: ${msg}`,
  decisionColumnMissing:
    "The column for saving decisions does not exist yet. Please apply supabase/migrations/0006_staff_decision.sql.",
  decisionSaveFailed: (msg) => `Could not save the decision: ${msg}`,
  decisionApproved: "Approved",
  decisionRejected: "Rejected",
  decisionHeld: "On hold",
  scoringError: "An error occurred during the review.",
  emptyResult: "The result data is empty.",
  newApplication: "New application",
  unknownBand: "(unknown)",
  creditBelow: (max) => `Below ${max}`,
  creditAtLeast: (min) => `${min} or above`,
  creditRange: (min, max) => `${min}-${max}`,
  appealNotice:
    "Filing an appeal is available in the live service. The demo only shows the procedure.",
  industryUnset: "(industry not set)",
};

export const adaptersDict = { ko, en };
