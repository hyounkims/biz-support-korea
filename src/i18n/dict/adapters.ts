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
    "이의제기 접수는 실서비스에서 제공되는 기능입니다. 현재 화면에서는 절차 안내만 제공됩니다.",
  industryUnset: "(업종 미지정)",
  errMissingInfo: (fields: string) =>
    `추가 정보 없이 접수된 건입니다. 다시 신청해 주세요.${fields ? ` (없는 항목: ${fields})` : ""}`,
  errModelAuth: "모형 서버 인증에 실패했습니다(토큰 확인 필요).",
  errModelRejected: (code: string, body: string) =>
    `모형 서버가 요청을 거부했습니다 (${code})${body ? `: ${body}` : ""}`,
  errModelServer: (code: string, body: string) =>
    `모형 서버 오류 (${code})${body ? `: ${body}` : ""}`,
  errModelCallFailed: (detail: string) => `모형 서버 호출 실패${detail ? `: ${detail}` : ""}`,
  errModelJobNotFound:
    "모형 서버에서 작업을 찾을 수 없습니다(만료되었거나 접수되지 않았습니다). 다시 신청해 주세요.",
  errModelInference: (code: string, msg: string) =>
    `모형 추론 실패 (${code})${msg ? `: ${msg}` : ""}`,
  errModelTimeout: "모형 서버 응답을 오래 기다렸지만 결과를 받지 못했습니다. 다시 신청해 주세요.",
  errGeneric: "심사를 완료하지 못했습니다. 다시 신청해 주세요.",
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
    "Filing an appeal is available in the live service. This screen only shows the procedure.",
  industryUnset: "(industry not set)",
  errMissingInfo: (fields) =>
    `The application was received without required information. Please apply again.${fields ? ` (missing: ${fields})` : ""}`,
  errModelAuth: "Authentication with the model server failed (check the token).",
  errModelRejected: (code, body) =>
    `The model server rejected the request (${code})${body ? `: ${body}` : ""}`,
  errModelServer: (code, body) =>
    `Model server error (${code})${body ? `: ${body}` : ""}`,
  errModelCallFailed: (detail) => `Could not reach the model server${detail ? `: ${detail}` : ""}`,
  errModelJobNotFound:
    "The job was not found on the model server (it may have expired or was never received). Please apply again.",
  errModelInference: (code, msg) =>
    `Model inference failed (${code})${msg ? `: ${msg}` : ""}`,
  errModelTimeout:
    "The model server took too long to respond and no result was received. Please apply again.",
  errGeneric: "The review could not be completed. Please apply again.",
};

export const adaptersDict = { ko, en };
