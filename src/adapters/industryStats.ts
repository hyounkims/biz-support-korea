/**
 * 업종별 PD 분포 통계 어댑터 — extract.py가 빌드 타임에 뽑은 industry-stats.json을 fetch.
 * "유사사례가 전부 승인건이라 편중돼 보인다" 문제를, 대표 1건 대신 "분포 안에서 지금 값의
 * 위치"로 보여주기 위한 자료. 화면은 이 어댑터를 통해서만 접근한다.
 */
import type { DistributionStat } from "../domain/types";

const DATA_BASE = "/data";

interface IndustryStatsFile {
  byIndustry: Record<string, DistributionStat>;
  byIndustryFund: Record<string, DistributionStat>;
}

let cache: IndustryStatsFile | null = null;

async function load(): Promise<IndustryStatsFile> {
  if (!cache) {
    const res = await fetch(`${DATA_BASE}/industry-stats.json`);
    cache = (await res.json()) as IndustryStatsFile;
  }
  return cache;
}

/** 업종그룹 단위 분포 (예: "food") */
export async function getIndustryStat(industryGroup: string): Promise<DistributionStat | null> {
  const data = await load();
  return data.byIndustry[industryGroup] ?? null;
}

/**
 * 업종×자금유형 단위 분포. 표본이 적어 빌드 시 제외된 조합이면 null —
 * 호출부에서 getIndustryStat으로 폴백할 것.
 */
export async function getIndustryFundStat(
  industryGroup: string,
  fundType: string,
): Promise<DistributionStat | null> {
  const data = await load();
  return data.byIndustryFund[`${industryGroup}|${fundType}`] ?? null;
}
