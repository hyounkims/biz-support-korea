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
  CreditBand,
  DetailStat,
  FieldRange,
  FieldRangeKey,
  FundMixEntry,
  IndustryCode,
  IndustryGroupOption,
  IndustryOption,
  OwnershipType,
  PopulationDefaults,
} from "../domain/types";
import { getLang, pick } from "../i18n/lang";
import { tr } from "../i18n/glossary";
import { adaptersDict } from "../i18n/dict/adapters";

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
  creditBands: CreditBand[];
  populationDefaults: PopulationDefaults;
  industryCodes: IndustryCode[];
  ownershipTypes: OwnershipType[];
  fieldRanges: Record<FieldRangeKey, FieldRange>;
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
 * 신용점수 밴드 — **경계도 대표값도 데이터에서 온다.**
 *
 * 업력·매출·금액 밴드는 `bands.ts`에 상수로 박혀 있는데(기존 ScoringRequest 계약 때문),
 * 신용점수는 새 필드라 그 제약이 없다. 실데이터 CB신용평점은 1000점 척도라
 * 손으로 적은 경계("750 이상")가 90%를 한 구간에 몰아넣는다 — 데이터에서 읽으면
 * 그 실수 자체가 불가능해진다(설계 §9.2 ②·③).
 */
export async function getCreditBands(): Promise<CreditBand[]> {
  return (await loadDetailStats()).creditBands;
}

/**
 * 미입력 항목을 서버가 무엇으로 채우는지 — 화면이 "기본값으로 계산됐다"고 말할 때
 * **무엇으로 채웠는지까지** 밝히기 위한 값이다. 우리가 지어내지 않는다(설계 §9.3 ⑥).
 */
export async function getPopulationDefaults(): Promise<PopulationDefaults> {
  return (await loadDetailStats()).populationDefaults;
}

/** 밴드 표시 라벨 — 경계가 데이터에서 오므로 라벨도 여기서 만든다 */
export function creditBandLabel(b: CreditBand): string {
  const t = pick(adaptersDict);
  if (b.min == null) return t.creditBelow(b.max as number);
  if (b.max == null) return t.creditAtLeast(b.min);
  return t.creditRange(b.min, b.max);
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

/**
 * 전체 업종코드 목록 — 심사 신청 때 rollup 선택자가 정확한 업종을 찾는 데 쓴다.
 * 1,015종이라 한 번 읽어 캐시된 `detail-stats.json`에서 꺼낸다(추가 요청 없음).
 */
export async function getIndustryCodes(): Promise<IndustryCode[]> {
  return (await loadDetailStats()).industryCodes;
}

/** 업종명·코드로 검색 — rollup 선택자가 자기 업종을 찾을 때 */
export function searchIndustryCodes(
  all: IndustryCode[],
  keyword: string,
  limit = 20,
): IndustryCode[] {
  const k = keyword.trim();
  if (k === "") return [];
  const en = getLang() === "en";
  const kl = k.toLowerCase();
  return all
    .filter(
      (c) =>
        c.name.includes(k) ||
        c.code.startsWith(k) ||
        (en && tr(c.name).toLowerCase().includes(kl)),
    )
    .slice(0, limit);
}

export async function getOwnershipTypes(): Promise<OwnershipType[]> {
  return (await loadDetailStats()).ownershipTypes;
}

/** 필수 숫자 항목의 유효 범위 — validate가 코드에 박힌 숫자를 쓰지 않게 한다 */
export async function getFieldRanges(): Promise<Record<FieldRangeKey, FieldRange>> {
  return (await loadDetailStats()).fieldRanges;
}

/** rollup(합성) 키인지 — 모델 서버에 표준산업분류 코드로 보낼 수 없는 항목 판별용 */
export async function isRollupKey(industryKey: string): Promise<boolean> {
  const { meta } = await loadDetailStats();
  return industryKey.endsWith(meta.rollupSuffix);
}
