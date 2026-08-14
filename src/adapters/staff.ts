/**
 * 담당자 화면용 조회 어댑터 (설계 §7.2).
 *
 * 담당자 화면이 다루는 데이터는 **두 가지뿐**이다:
 *   existing — `client_results.csv`에서 추출한 심사 결과 (담당자검토 건, 정적 JSON)
 *   new      — 체험 화면에서 접수돼 서버에 저장된 신규 신청 (Supabase)
 *
 * 두 출처를 하나의 큐로 합쳐 보여주되 **`source`를 끝까지 유지**한다. 건수를 한 숫자로
 * 합치면 성격이 다른 두 집합이 섞여 실적처럼 읽히기 때문이다(우측 패널에서 정한 원칙과 동일).
 */
import type { CaseResult, ScoringRequest } from "../domain/types";
import { getApplicationQueue } from "./applications";

const DATA_BASE = "/data";
let queueCache: CaseResult[] | null = null;

export interface StaffAdapter {
  /** 검토 대기 큐 (기준선 근접순 정렬) */
  getReviewQueue(): Promise<CaseResult[]>;
  getByLookupId(id: string): Promise<CaseResult | null>;
}

async function loadQueue(): Promise<CaseResult[]> {
  if (!queueCache) {
    const res = await fetch(`${DATA_BASE}/staff-demo.json`);
    const rows = (await res.json()) as CaseResult[];
    // 기준선(허용 부실률)에 가까운 순으로 정렬 — 담당자 판단이 급한 건 우선
    queueCache = [...rows].sort(
      (a, b) =>
        Math.abs(a.pdPct - a.thresholdPct) - Math.abs(b.pdPct - b.thresholdPct),
    );
  }
  return queueCache;
}

export const staticStaffAdapter: StaffAdapter = {
  async getReviewQueue() {
    return loadQueue();
  },
  async getByLookupId(id) {
    const q = await loadQueue();
    return q.find((r) => r.lookupId === id) ?? null;
  },
};

/** ---------- 통합 큐 ---------- */

export type QueueSource = "existing" | "new";

export interface QueueItem {
  source: QueueSource;
  lookupId: string;
  /** review = 심사 완료돼 담당자 검토 대기 / pending·done·error = 신규 접수건의 진행 상태 */
  status: "review" | "pending" | "done" | "error";
  /** 모델 결과. 신규 접수건이 아직 pending이면 null */
  result: CaseResult | null;
  /** 신규 접수건이 제출한 입력값 — 결과가 없을 때 목록을 채우는 유일한 출처 */
  inputQuery?: ScoringRequest;
  createdAt?: string;
  errorMessage?: string | null;
  /** 상세 화면 경로 — 출처별로 조회 경로가 달라 여기서 결정한다(화면이 분기하지 않게) */
  detailPath: string;
}

/** 기준선과의 거리 — 작을수록 담당자 판단이 급하다 */
function gapOf(c: CaseResult): number {
  return Math.abs(c.pdPct - c.thresholdPct);
}

/**
 * 두 출처를 합친 검토 큐.
 * 정렬: 심사 중(pending) → 오류 → 결과 있는 건(기준선 근접순).
 * 심사 중을 앞에 두는 이유는 담당자가 "지금 들어오는 건"을 먼저 봐야 하기 때문이다.
 */
export async function getUnifiedQueue(): Promise<QueueItem[]> {
  const [existing, apps] = await Promise.all([
    loadQueue(),
    // 신규 접수 조회가 실패해도 기존 심사 결과는 보여준다 — 한쪽 장애가 화면 전체를 막지 않게.
    getApplicationQueue().catch(() => []),
  ]);

  const existingItems: QueueItem[] = existing.map((c) => ({
    source: "existing",
    lookupId: c.lookupId,
    status: "review",
    result: c,
    detailPath: `/staff/${c.lookupId}`,
  }));

  const newItems: QueueItem[] = apps.map((r) => ({
    source: "new",
    lookupId: r.lookupId,
    status: r.status,
    result: r.result,
    inputQuery: r.inputQuery,
    createdAt: r.createdAt,
    errorMessage: r.errorMessage,
    detailPath: `/staff/new/${r.lookupId}`,
  }));

  const rank = (i: QueueItem) =>
    i.status === "pending" ? 0 : i.status === "error" ? 1 : 2;

  return [...newItems, ...existingItems].sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r !== 0) return r;
    // 같은 등급 안에서는 접수 최신순(신규) / 기준선 근접순(기존)
    if (a.createdAt && b.createdAt) return b.createdAt.localeCompare(a.createdAt);
    if (a.result && b.result) return gapOf(a.result) - gapOf(b.result);
    return 0;
  });
}
