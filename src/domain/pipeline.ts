/**
 * 심사 파이프라인 정의 — 신청자 화면 우측 "진행 상황" 패널의 유일한 정의처.
 *
 * 이 목록을 화면에 상시 노출하는 것 자체가 설계 의도다: 모형 계산(4단계)은 파이프라인
 * **중간**이고 마지막 두 단계가 사람이라는 사실이 구조적으로 드러난다. "모든 심사는
 * 담당자가 직접 한다"를 문구로만 반복하는 것보다 강하다(설계 §1.1-4 / §7.1).
 */
import type { ScoringRequest } from "./types";
import { pick } from "../i18n/lang";
import { domainDict } from "../i18n/dict/domain";
import { tr } from "../i18n/glossary";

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
    get label() {
      return pick(domainDict).pipeline[0].label;
    },
    actor: "web",
    get desc() {
      return pick(domainDict).pipeline[0].desc;
    },
  },
  {
    n: 2,
    get label() {
      return pick(domainDict).pipeline[1].label;
    },
    actor: "web",
    get desc() {
      return pick(domainDict).pipeline[1].desc;
    },
  },
  {
    n: 3,
    get label() {
      return pick(domainDict).pipeline[2].label;
    },
    actor: "web",
    get desc() {
      return pick(domainDict).pipeline[2].desc;
    },
  },
  {
    n: 4,
    get label() {
      return pick(domainDict).pipeline[3].label;
    },
    actor: "model",
    get desc() {
      return pick(domainDict).pipeline[3].desc;
    },
  },
  {
    n: 5,
    get label() {
      return pick(domainDict).pipeline[4].label;
    },
    actor: "human",
    get desc() {
      return pick(domainDict).pipeline[4].desc;
    },
  },
  {
    n: 6,
    get label() {
      return pick(domainDict).pipeline[5].label;
    },
    actor: "human",
    get desc() {
      return pick(domainDict).pipeline[5].desc;
    },
  },
];

/**
 * 모형이 보는 요인 8가지 — `client_results`의 `기여도_{요인}_pp` 컬럼과 1:1 대응한다
 * (설계 §5.2). 설명가능성 고지의 일부이므로 실제 산출 항목과 어긋나면 안 된다.
 */
export const MODEL_FACTORS: { name: string; desc: string }[] = [
  {
    name: "신용점수",
    get desc() {
      return pick(domainDict).factorDesc.신용점수;
    },
  },
  {
    name: "매출변동성",
    get desc() {
      return pick(domainDict).factorDesc.매출변동성;
    },
  },
  {
    name: "상환부담",
    get desc() {
      return pick(domainDict).factorDesc.상환부담;
    },
  },
  {
    name: "업력",
    get desc() {
      return pick(domainDict).factorDesc.업력;
    },
  },
  {
    name: "업종",
    get desc() {
      return pick(domainDict).factorDesc.업종;
    },
  },
  {
    name: "자금유형",
    get desc() {
      return pick(domainDict).factorDesc.자금유형;
    },
  },
  {
    name: "기존이력",
    get desc() {
      return pick(domainDict).factorDesc.기존이력;
    },
  },
  {
    name: "씬파일러보정",
    get desc() {
      return pick(domainDict).factorDesc.씬파일러보정;
    },
  },
];

/**
 * 이번 심사에서 **신청자 입력으로 채워지지 않아 모집단 기본값이 쓰인 요인**.
 *
 * 근거의 우선순위:
 *   ① 모델 서버가 응답에 실어 준 `appliedDefaults` — **정본**
 *   ② 없으면 제출한 입력에서 파생 — 폴백
 *
 * ②만 쓰면 안 되는 이유: 우리가 보낸 필드를 서버가 무시하는 순간 "반영됨"이라는 표시가
 * 거짓이 된다. 서버 합의가 끝나면 ①이 항상 존재하므로 ②는 과도기용이다(api/score.ts 5번).
 *
 * 기본 4개(상환부담·업력·업종·자금유형)는 필수 입력에서 나오므로 여기 오지 않는다.
 */
export function defaultedFactors(
  input: ScoringRequest | null | undefined,
  serverReported?: string[] | null,
): string[] {
  if (serverReported) return serverReported;
  if (!input) return [];

  const out: string[] = [];
  // 신용점수를 모르면 씬파일러 판정(CB 결측 여부)도 서버가 기본 가정으로 처리한다.
  // 둘을 함께 묶는 이유는 domain/types.ts의 ScoringRequest 주석 참조(설계 §9.3 ⑬).
  if (input.creditScore == null) out.push("신용점수", "씬파일러보정");
  // 변동성은 3개년이 다 있어야 계산된다 — 일부만 넣으면 CV를 만들 수 없다.
  if (
    input.salesY1Manwon == null ||
    input.salesY2Manwon == null ||
    input.salesY3Manwon == null
  ) {
    out.push("매출변동성");
  }
  if (!input.priorFundHistory) out.push("기존이력");
  return out;
}

/**
 * 8개 기여도를 `ReasonBars`가 받는 형태로 바꾼다 — 영향 절대값 내림차순.
 *
 * **0인 요인도 빼지 않는다.** 기존이력 "이력없음"과 씬파일러 미해당이 정확히 0.00인데,
 * 목록에서 빼면 "그 요인은 계산되지 않았다"로 읽힌다. 0은 "영향이 없었다"는 결과다.
 */
export function contributionsAsReasons(
  contributions: Record<string, number>,
): { text: string; impactPp: number }[] {
  return MODEL_FACTORS.filter((f) => f.name in contributions)
    .map((f) => ({ text: tr(f.name), impactPp: contributions[f.name] }))
    .sort((a, b) => Math.abs(b.impactPp) - Math.abs(a.impactPp));
}
