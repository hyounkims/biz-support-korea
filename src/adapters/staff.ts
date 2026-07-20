/**
 * 담당자 화면용 조회 어댑터 (PROJECT_DESIGN §7.2, 정적 staff-demo.json).
 * L1 구현: 빌드 타임에 추출된 검토대기 30건 JSON을 fetch.
 * 화면은 이 어댑터를 통해서만 담당자 데이터를 얻는다 (직접 fetch 금지).
 */
import type { CaseResult } from "../domain/types";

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

/**
 * 자동처리 비중 (PROJECT_DESIGN §9: client_results 근사 스코어링 기준 89.5%).
 * 검토대기 큐 크기로부터 시연용 일일 집계를 역산하는 데 사용한다.
 */
export const AUTO_PROCESS_RATE = 0.895;
