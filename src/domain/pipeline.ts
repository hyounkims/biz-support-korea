/**
 * 심사 파이프라인 정의 — 신청자 화면 우측 "진행 상황" 패널의 유일한 정의처.
 *
 * 이 목록을 화면에 상시 노출하는 것 자체가 설계 의도다: 모형 계산(4단계)은 파이프라인
 * **중간**이고 마지막 두 단계가 사람이라는 사실이 구조적으로 드러난다. "모든 심사는
 * 담당자가 직접 한다"를 문구로만 반복하는 것보다 강하다(설계 §1.1-4 / §7.1).
 */

/** 누가 하는 단계인지 — 화면에서 아이콘·색으로 구분한다 */
export type StepActor = "web" | "model" | "human";

export interface PipelineStep {
  n: number;
  label: string;
  actor: StepActor;
  desc: string;
}

export const PIPELINE_STEPS: PipelineStep[] = [
  {
    n: 1,
    label: "조건 입력",
    actor: "web",
    desc: "업종·자금유형과 업력·연매출·희망금액을 입력합니다.",
  },
  {
    n: 2,
    label: "유사 집단 비교",
    actor: "web",
    desc: "같은 조건으로 대출받은 분들의 실제 평균과 비교합니다. 심사가 아니라 참고 자료입니다.",
  },
  {
    n: 3,
    label: "심사 접수",
    actor: "web",
    desc: "조회번호가 발급되고 신청 조건이 모형 서버로 전달됩니다.",
  },
  {
    n: 4,
    label: "모형 계산",
    actor: "model",
    desc: "위험도와 등급, 위험 요인을 산출하고 심사 트랙을 배정합니다. 건당 1분 정도 걸립니다.",
  },
  {
    n: 5,
    label: "담당자 검토",
    actor: "human",
    desc: "담당자가 서류와 사업 상황을 직접 확인합니다. 배정된 트랙(신속 / 일반 / 정밀)에 따라 확인하는 깊이가 달라지며, 모형 결과는 참고 자료 중 하나입니다.",
  },
  {
    n: 6,
    label: "최종 결정",
    actor: "human",
    desc: "지원 여부는 담당자가 결정해 통지합니다.",
  },
];

/**
 * 모형이 보는 요인 8가지 — `client_results`의 `기여도_{요인}_pp` 컬럼과 1:1 대응한다
 * (설계 §5.2). 설명가능성 고지의 일부이므로 실제 산출 항목과 어긋나면 안 된다.
 */
export const MODEL_FACTORS: { name: string; desc: string }[] = [
  { name: "신용점수", desc: "CB·SOHO 신용평점" },
  { name: "매출변동성", desc: "최근 3개년 매출의 흔들림 정도" },
  { name: "상환부담", desc: "매출 대비 신청금액 비율" },
  { name: "업력", desc: "개업 이후 경과 기간" },
  { name: "업종", desc: "업종별 평균 부실 수준" },
  { name: "자금유형", desc: "정책자금 종류별 위험 특성" },
  { name: "기존이력", desc: "과거 정책자금 성실상환·연체 이력" },
  { name: "씬파일러보정", desc: "금융 이력이 부족한 경우의 보정" },
];
