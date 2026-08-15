/**
 * 담당자 검토 리스트 어댑터 (설계 §7.2).
 *
 * **리스트에는 서버에 접수된 건만 들어간다** — 신청자가 체험 화면에서 접수한
 * `new_applications`뿐이다. `client_results`(과거 실행 대출사례)는 리스트에 섞지 않고
 * **비교군으로만** 쓴다(상세 화면의 "과거 실행 사례 대비 이 건", `detailStats.ts`).
 *
 * 이렇게 나눈 이유: 과거 사례는 이미 끝난 건이라 담당자가 처리할 대상이 아니다.
 * 처리 대상과 판단 근거를 한 목록에 섞으면 "무엇을 해야 하는지"가 흐려진다.
 *
 * 생애주기: 접수(pending) → 모형 심사 완료(done) → **담당자 결정**(decision) → 종결.
 */
import {
  getApplicationQueue,
  STALE_PENDING_MINUTES,
  type ApplicationRow,
  type StaffDecision,
} from "./applications";

/** 리스트 행의 표시 상태 — 모형 진행 상태와 담당자 결정을 하나로 합친 뷰 */
export type ReviewStage =
  | "scoring" // 모형 심사 중
  | "stalled" // 모형 응답 지연 — pending인데 STALE_PENDING_MINUTES를 넘김
  | "scoreError" // 모형 심사 오류
  | "awaitingReview" // 모형 결과 도착, 담당자 결정 대기
  | "decided"; // 담당자가 결정함

export interface ReviewItem extends ApplicationRow {
  stage: ReviewStage;
  detailPath: string;
}

/**
 * `stalled`을 따로 두는 이유: 3.4일 전 접수된 건과 방금 접수된 건이 같은 "심사 중" 배지를
 * 달고 있었다. 담당자는 기다리면 될 건과 서버가 죽어서 안 오는 건을 구분할 수 없었고,
 * 운영자는 모델 서버가 응답하지 않는다는 사실 자체를 화면 어디서도 알 수 없었다.
 *
 * **`status`는 건드리지 않는다** — 표시만 나눈다. 늦게 도착한 콜백은 `lookup_id`로
 * UPDATE되므로 정상 반영되어야 하는데, 우리가 `error`로 덮으면 그 결과를 잃는다.
 */
function stageOf(r: ApplicationRow): ReviewStage {
  if (r.decision) return "decided";
  if (r.status === "error") return "scoreError";
  if (r.status === "pending") {
    const elapsedMin = (Date.now() - new Date(r.createdAt).getTime()) / 60_000;
    return elapsedMin >= STALE_PENDING_MINUTES ? "stalled" : "scoring";
  }
  return "awaitingReview";
}

/**
 * 처리해야 할 순서로 정렬한다:
 *   ① 담당자 결정 대기(지금 판단 가능) → ② 심사 중 → ③ 응답 지연 → ④ 오류 → ⑤ 결정 완료
 * 같은 단계 안에서는 접수 최신순.
 *
 * `stalled`은 `scoreError`와 같은 "처리 필요" 구간에 둔다 — 기다린다고 오지 않는다.
 */
const STAGE_ORDER: Record<ReviewStage, number> = {
  awaitingReview: 0,
  scoring: 1,
  stalled: 2,
  scoreError: 3,
  decided: 4,
};

export async function getReviewList(): Promise<ReviewItem[]> {
  const rows = await getApplicationQueue();
  return rows
    .map((r) => ({
      ...r,
      stage: stageOf(r),
      detailPath: `/staff/new/${r.lookupId}`,
    }))
    .sort((a, b) => {
      const s = STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage];
      if (s !== 0) return s;
      return b.createdAt.localeCompare(a.createdAt);
    });
}

/** 리스트 요약 — 우측 패널과 상단 지표가 같은 계산을 쓰게 한다 */
export interface ReviewSummary {
  total: number;
  scoring: number;
  /** 모형 응답 지연 — 기다려도 오지 않는다. 운영자가 알아야 할 수치다 */
  stalled: number;
  awaitingReview: number;
  decided: number;
  byDecision: Record<StaffDecision, number>;
}

export function summarize(items: ReviewItem[]): ReviewSummary {
  const byDecision: Record<StaffDecision, number> = { approved: 0, rejected: 0, held: 0 };
  for (const i of items) if (i.decision) byDecision[i.decision]++;
  return {
    total: items.length,
    scoring: items.filter((i) => i.stage === "scoring").length,
    stalled: items.filter((i) => i.stage === "stalled").length,
    awaitingReview: items.filter((i) => i.stage === "awaitingReview").length,
    decided: items.filter((i) => i.stage === "decided").length,
    byDecision,
  };
}
