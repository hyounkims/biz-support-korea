/**
 * 모델 서버 입력 조립 — `POST /model`의 `input` 객체.
 *
 * ## ⚠ 허용 목록으로만 만든다
 *
 * 서버는 **정의되지 않은 입력 필드가 하나라도 있으면 422**를 낸다. 우리 `ScoringRequest`에는
 * 통계 비교용 필드(밴드·업종그룹·업종명 등)가 20개 넘게 들어 있어 스프레드하면 전 건 실패한다.
 * 그래서 `INPUT_FIELDS`에 있는 키만 만든다 — 필드를 늘릴 때는 서버 스키마를 먼저 확인할 것.
 *
 * ## 왜 `api/`가 아니라 여기 있는가
 *
 * `api/*.ts`는 어느 tsconfig의 `include`에도 없어서 **`npm run build`가 타입검사하지 않는다.**
 * 이 매핑이 조용히 어긋나면 전 건 422가 되는데, 그걸 배포 후에 알게 된다.
 * `src/`에 두면 타입검사가 되고 SSR 하네스로 동작까지 검증할 수 있다
 * (`scripts/check-model-contract.mts`).
 */
import type { ScoringRequest } from "./types";

/** 서버가 받는 입력 필드. 이 목록 밖의 키를 절대 보내지 않는다 */
export const INPUT_FIELDS = [
  "CB신용평점",
  "SOHO신용평점",
  "표준산업분류코드",
  "정책자금명",
  "총납입대상원금",
  "매출액(실행연도Y-1년)",
  "개업일자",
  "사업장소재지",
  "사업장소유구분",
  "상시근로자수",
] as const;

/**
 * 사업장소재지 표기 형식 — **한 곳에서만 결정한다.**
 *
 * 우리 폼은 광역 17개("서울특별시")를 쓰고 학습 원천은 시·군·구 512종("경기 화성시")이라
 * 형식이 다르다. 서버가 내부에서 정규화하는지 확인되지 않았다 — 확인 후 이 상수만 바꾼다.
 */
export const REGION_FORMAT: "wide" | "sigungu" = "wide";

export type BuildInputResult =
  | { input: Record<string, string | number>; missing?: undefined }
  | { input?: undefined; missing: string[] };

const MANWON = 10_000;

/**
 * `ScoringRequest` → 서버 `input`.
 *
 * 만들 수 없는 필드가 있으면 **어느 것이 없는지** 돌려준다. `/apply` 이전에 접수된 건들은
 * 필수 항목 6개가 없어 여기서 걸러진다 — 서버에 보내 422를 받는 것보다 정확한 안내를 남길 수
 * 있다.
 */
export function buildModelInput(lookupId: string, q: ScoringRequest): BuildInputResult {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const str = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
  // 만원 → 원. 원천 컬럼이 원 단위다.
  const won = (v: unknown) => {
    const n = num(v);
    return n == null ? null : Math.round(n * MANWON);
  };
  // 서버 예시가 202001(숫자)이다. 우리는 "202001" 문자열로 들고 있다.
  const ym = (v: unknown) => {
    if (typeof v === "number") return num(v);
    const s = str(v);
    return s && /^\d{6}$/.test(s) ? Number(s) : null;
  };

  const candidate: Record<string, string | number | null> = {
    "CB신용평점": num(q.creditScore),
    "SOHO신용평점": num(q.sohoScore),
    "표준산업분류코드": str(q.industryCode),
    "정책자금명": str(q.fundType),
    "총납입대상원금": num(q.principalWon),
    "매출액(실행연도Y-1년)": won(q.salesY1Manwon),
    "개업일자": ym(q.openedYm),
    "사업장소재지": str(q.region),
    "사업장소유구분": str(q.ownershipType),
    // **0이 정상값이다**(상시근로자수 0명이 전체의 43%). truthy 검사를 쓰면 안 된다.
    "상시근로자수": num(q.employeeCount),
  };

  const missing = INPUT_FIELDS.filter((k) => candidate[k] == null);
  if (missing.length > 0) return { missing: [...missing] };

  // 허용 목록 순서로 다시 만든다 — candidate에 실수로 다른 키가 들어가도 새어 나가지 않는다.
  const input: Record<string, string | number> = { id: lookupId };
  for (const k of INPUT_FIELDS) input[k] = candidate[k] as string | number;
  return { input };
}
