/**
 * 조회 어댑터 — 화면이 대표 사례 데이터를 얻는 통로.
 * L1 구현: 빌드 타임에 추출된 정적 JSON을 fetch.
 * L2 전환: 이 파일의 구현만 Supabase 클라이언트 호출로 교체 (인터페이스 불변).
 * 유사사례 조회(세부업종 통계 비교)는 detailStats.ts 어댑터로 분리돼 있다.
 */
import type { CaseResult, CuratedCase } from "../domain/types";

export interface LookupAdapter {
  /** 대표 사례 6건 */
  getCuratedCases(): Promise<CuratedCase[]>;
  /** 조회번호 단건 조회 (L1: 대표 사례 범위 내에서만) */
  getByLookupId(id: string): Promise<CaseResult | null>;
  /**
   * 대표 사례 단건 — `result`뿐 아니라 **실제 결말(outcome)**까지 함께 필요할 때 쓴다.
   * 과거 건 화면은 판정이 아니라 "모형이 본 위험도 + 실행 후 결말"로 표기하므로
   * `CaseResult`만으로는 부족하다.
   */
  getCuratedByLookupId(id: string): Promise<CuratedCase | null>;
}

/** ---------- L1 구현: 정적 JSON ---------- */

const DATA_BASE = "/data";

let casesCache: CuratedCase[] | null = null;

async function loadCases(): Promise<CuratedCase[]> {
  if (!casesCache) {
    const res = await fetch(`${DATA_BASE}/cases.json`);
    casesCache = (await res.json()) as CuratedCase[];
  }
  return casesCache;
}

export const staticLookupAdapter: LookupAdapter = {
  async getCuratedCases() {
    return loadCases();
  },

  async getByLookupId(id) {
    const cases = await loadCases();
    const hit = cases.find((c) => c.result.lookupId === id);
    return hit ? hit.result : null;
  },

  async getCuratedByLookupId(id) {
    const cases = await loadCases();
    return cases.find((c) => c.result.lookupId === id) ?? null;
  },
};
