/**
 * 업종 taxonomy 어댑터 — 폼 드롭다운의 유일한 데이터 소스 (설계 §5.4-(1)).
 *
 * 업종 목록을 코드에 적지 않는 이유: 손으로 관리한 업종명 25개가 전체 42,655건 중
 * 39.2%만 덮은 상태로 배포됐다(설계 §9.2 ②). 이제 `extract.py`가 데이터에서 partition을
 * 만들고 Σn == 전체 행수를 assert한다.
 *
 * `detailStats.ts`와 같은 JSON을 읽으므로 fetch·캐시를 여기서 공유한다.
 */
import type {
  DetailStat,
  FundMixEntry,
  IndustryGroupOption,
  IndustryOption,
} from "../domain/types";

const DATA_BASE = "/data";

export interface DetailStatsFile {
  meta: {
    totalRows: number;
    minNDetail: number;
    minNFund: number;
    rollupSuffix: string;
  };
  groups: IndustryGroupOption[];
  industries: IndustryOption[];
  fundTypes: { name: string; n: number }[];
  byDetailFund: Record<string, DetailStat>;
  byDetail: Record<string, DetailStat>;
  byGroupFund: Record<string, DetailStat>;
  byGroup: Record<string, DetailStat>;
  fundMixByGroup: Record<string, FundMixEntry[]>;
}

let cache: DetailStatsFile | null = null;
let inFlight: Promise<DetailStatsFile> | null = null;

/** 동시 호출(폼 마운트 시 groups·fundTypes 동시 요청)이 중복 fetch를 만들지 않게 한다 */
export function loadDetailStats(): Promise<DetailStatsFile> {
  if (cache) return Promise.resolve(cache);
  if (!inFlight) {
    inFlight = fetch(`${DATA_BASE}/detail-stats.json`)
      .then((res) => res.json() as Promise<DetailStatsFile>)
      .then((data) => {
        cache = data;
        inFlight = null;
        return data;
      })
      .catch((err) => {
        inFlight = null;
        throw err;
      });
  }
  return inFlight;
}

/** 업종그룹 9개 (etc = 8개 그룹 밖 분류) — 건수 표시용 n 포함 */
export async function getIndustryGroups(): Promise<IndustryGroupOption[]> {
  return (await loadDetailStats()).groups;
}

/**
 * 한 그룹의 세부업종 목록. 건수 내림차순이며 rollup 항목("그 외 …")이 마지막에 온다.
 * 이 목록의 n 합계는 그룹 전체 n과 정확히 같다 — 사용자가 자기 업종을 못 찾는 경우가 없다.
 */
export async function getIndustries(groupKey: string): Promise<IndustryOption[]> {
  const data = await loadDetailStats();
  const rollupSuffix = data.meta.rollupSuffix;
  return data.industries
    .filter((i) => i.group === groupKey)
    .sort((a, b) => {
      const aRollup = a.key.endsWith(rollupSuffix);
      const bRollup = b.key.endsWith(rollupSuffix);
      if (aRollup !== bRollup) return aRollup ? 1 : -1;
      return b.n - a.n;
    });
}

/** 정책자금 유형 — 통계 조회의 키이므로 반드시 데이터에서 온 문자열을 쓴다 */
export async function getFundTypes(): Promise<string[]> {
  return (await loadDetailStats()).fundTypes.map((f) => f.name);
}

/**
 * 원본 5자리 코드를 **실제 존재하는 taxonomy 노드 키**로 바꾼다.
 *
 * `client_results`의 업종코드는 1,015종인데 taxonomy 개별 항목은 표본 30건 이상인 270종뿐이다.
 * 미달 코드는 그룹 rollup(`{group}:__other__`)에 들어가 있으므로, 그 코드로 통계를 조회하면
 * 아무것도 찾지 못한다(과거 사례 표본 30건 중 7건이 여기 해당).
 * 담당자 화면이 `CaseResult.industryKey`(원본 코드)를 그대로 넘길 수 있게 여기서 흡수한다.
 */
export async function resolveIndustryKey(
  industryKey: string,
  groupKey?: string,
): Promise<string | null> {
  const data = await loadDetailStats();
  if (data.industries.some((i) => i.key === industryKey)) return industryKey;
  const group = groupKey ?? data.industries.find((i) => i.key === industryKey)?.group;
  if (!group) return null;
  const rollup = `${group}${data.meta.rollupSuffix}`;
  return data.industries.some((i) => i.key === rollup) ? rollup : null;
}

/** rollup(합성) 키인지 — 모델 서버에 표준산업분류 코드로 보낼 수 없는 항목 판별용 */
export async function isRollupKey(industryKey: string): Promise<boolean> {
  const { meta } = await loadDetailStats();
  return industryKey.endsWith(meta.rollupSuffix);
}
