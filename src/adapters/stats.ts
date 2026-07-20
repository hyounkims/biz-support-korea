/**
 * 통계 어댑터 (담당자 §7.2-6). L1 구현: 정적 stats.json fetch.
 * 화면은 이 어댑터를 통해서만 통계를 얻는다 (직접 fetch 금지).
 */
import type { Stats } from "../domain/stats";

const DATA_BASE = "/data";
let cache: Stats | null = null;

export interface StatsAdapter {
  getStats(): Promise<Stats>;
}

export const staticStatsAdapter: StatsAdapter = {
  async getStats() {
    if (!cache) {
      const res = await fetch(`${DATA_BASE}/stats.json`);
      cache = (await res.json()) as Stats;
    }
    return cache;
  },
};
