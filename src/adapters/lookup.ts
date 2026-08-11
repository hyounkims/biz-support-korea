/**
 * 조회 어댑터 — 화면이 데이터를 얻는 유일한 통로.
 * L1 구현: 빌드 타임에 추출된 정적 JSON을 fetch.
 * L2 전환: 이 파일의 구현만 Supabase 클라이언트 호출로 교체 (인터페이스 불변).
 * 본계약 내부망: REST 호출 구현으로 교체.
 */
import type { CaseResult, CuratedCase, GroupMatchResult, MatchQuery } from "../domain/types";

export interface LookupAdapter {
  /** 대표 사례 6건 */
  getCuratedCases(): Promise<CuratedCase[]>;
  /** 조건 4개로 유사 사례 그룹 통계 (해당 버킷 표본수·실제부실률 기반) */
  findSimilar(q: MatchQuery): Promise<GroupMatchResult | null>;
  /** 조회번호 단건 조회 (L1: 대표 사례 범위 내에서만 — 그룹 매칭 결과는 lookupId가 없음) */
  getByLookupId(id: string): Promise<CaseResult | null>;
}

/** ---------- L1 구현: 정적 JSON ---------- */

const DATA_BASE = "/data";

let casesCache: CuratedCase[] | null = null;
let indexCache: Record<string, GroupMatchResult> | null = null;

async function loadCases(): Promise<CuratedCase[]> {
  if (!casesCache) {
    const res = await fetch(`${DATA_BASE}/cases.json`);
    casesCache = (await res.json()) as CuratedCase[];
  }
  return casesCache;
}

async function loadIndex(): Promise<Record<string, GroupMatchResult>> {
  if (!indexCache) {
    const res = await fetch(`${DATA_BASE}/match-index.json`);
    indexCache = (await res.json()) as Record<string, GroupMatchResult>;
  }
  return indexCache;
}

export function bucketKey(q: MatchQuery): string {
  return [q.industryGroup, q.bizAgeBand, q.salesBand, q.amountBand].join("|");
}

export const staticLookupAdapter: LookupAdapter = {
  async getCuratedCases() {
    return loadCases();
  },

  async findSimilar(q) {
    const index = await loadIndex();
    return index[bucketKey(q)] ?? null;
  },

  async getByLookupId(id) {
    const cases = await loadCases();
    const hit = cases.find((c) => c.result.lookupId === id);
    return hit ? hit.result : null;
  },
};
