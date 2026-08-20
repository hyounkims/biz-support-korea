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

/**
 * 서버가 받는 입력 필드. 이 목록 밖의 키를 절대 보내지 않는다.
 *
 * ## ⚠ "필수"와 "값이 있어야 함"은 다르다
 *
 * 서버 스키마(`InferenceInput`)에서 이 12개는 전부 `required`다 — 즉 **키가 없으면 422**다.
 * 그런데 타입은 `anyOf[number, null]`이라 **값은 null이어도 된다.** 두 개념을 한 목록으로
 * 다루면 안 된다:
 *
 *   - 키를 빼면 → `{"type":"missing","loc":["body","input","매출액(실행연도Y-2년)"]}`
 *   - null을 보내면 → 202. 서버가 결측으로 처리한다(`CB신용평점_결측` 같은 파생 피처가 있다)
 *
 * 그래서 `INPUT_FIELDS`(= 반드시 **보낼** 키)와 `REQUIRED_FIELDS`(= 반드시 **값이 있어야**
 * 하는 키)를 나눈다. Y-2·Y-3 매출은 폼에서 선택 입력이라(`applyForm.ts`) 비는 것이 정상이고,
 * 이걸 필수로 묶으면 전 건이 "추가 정보 없이 접수된 건"으로 반려된다.
 */
export const INPUT_FIELDS = [
  "CB신용평점",
  "SOHO신용평점",
  "표준산업분류코드",
  "정책자금명",
  "총납입대상원금",
  "매출액(실행연도Y-1년)",
  "매출액(실행연도Y-2년)",
  "매출액(실행연도Y-3년)",
  "개업일자",
  "사업장소재지",
  "사업장소유구분",
  "상시근로자수",
] as const;

/**
 * 이 중 **값이 없으면 제출하지 않는** 것들. 서버는 null도 받아 주지만, 이 8개가 비어 있으면
 * 예측이 사실상 결측투성이가 된다 — `/apply` 이전에 접수된 건들이 여기 걸린다.
 * (Y-2·Y-3 매출은 일부러 뺐다. 위 주석 참조.)
 *
 * `CB신용평점`·`SOHO신용평점`도 뺐다(2026-08-19) — 신용점수를 모르는 신청자에게 필수로
 * 요구하면 접수 자체를 막는다. 모형은 이미 `CB신용평점` 결측을 씬파일러 파생 피처로
 * 처리하는 경로가 있다(`applyForm.ts`의 `OPTIONAL_FIELDS` 주석 참조). 키는 계속
 * `INPUT_FIELDS`로 보낸다 — 값만 null이고 키가 빠지면 여전히 422다.
 */
export const REQUIRED_FIELDS = [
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
 * 사업장소재지 표기 형식 — **한때 전 건 추론 실패의 원인이었다. 2026-08-19 해결.**
 *
 * ## 원인 (실서버 :30167, 9건 왕복으로 확인)
 *
 * 서버는 소재지를 **정규화하지 않는다.** 학습 어휘에 없는 문자열은 접수는 되지만
 * (`POST /model` → 202) 약 50초 뒤 `failed` / `INFERENCE_FAILED`로 끝난다. 우리 폼이
 * 광역 17개("서울특별시")만 보내고 있었는데, 그 형식 자체가 어휘에 없었다.
 * `제주 서귀포시`처럼 **실재하는 행정구역도 어휘에 없으면 실패한다** — 그래서 임의의
 * 시·군·구를 받는 자유 입력이 아니라 **어휘 안의 값**을 드롭다운으로 골라야 했다.
 *
 * ## 해결: 광역 + 시·군·구 드롭다운 (`ApplyDetails.tsx`)
 *
 * `data/loan_raw.csv`의 `사업장소재지` 512종 중 **정식표기(광역 정식명 + 시·군·구) 205종**을
 * `src/domain/sigunguRegions.ts`에 추출해 뒀다. 이 함수(`buildModelInput`)는 그대로다 —
 * `q.region`이 이미 `"서울특별시 강남구"`처럼 조립된 문자열로 들어오므로 여기서 할 일이 없다.
 * 광역만 보내던 예전 형식이 여기 있던 이유는 사라졌고, 조합 로직은 `sigunguRegions.ts`의
 * `combineRegion`이 화면 쪽에서 만든다.
 *
 * ## ⚠ 남은 TODO: 어휘에 있어도 실패하는 조합이 있다
 *
 * 17개 광역 샘플 중 9개가 정식표기인데도 `INFERENCE_FAILED`였다(인천 강화군·광주 광산구 등).
 * 재현성 있고 `skip_counterfactual`과 무관하며 학습 표본 수와도 상관관계가 없어 —
 * 우리가 가진 데이터로는 설명할 수 없는 서버 내부 문제로 보인다. 목록에서 빼지 않고
 * 그대로 뒀다(원인 불명 상태에서 임의로 빼면 왜 뺐는지 아무도 모른다) — 실패하면 기존
 * 오류 처리 경로("심사 중 오류가 발생했습니다")가 그대로 동작한다. 자세한 목록과 근거는
 * `sigunguRegions.ts` 상단 주석 참조.
 */

export type BuildInputResult =
  | { input: Record<string, string | number | null>; missing?: undefined }
  | { input?: undefined; missing: string[] };

const MANWON = 10_000;

/**
 * `ScoringRequest` → 서버 `input`.
 *
 * `REQUIRED_FIELDS` 중 만들 수 없는 것이 있으면 **어느 것이 없는지** 돌려준다.
 * `/apply` 이전에 접수된 건들은 필수 항목 6개가 없어 여기서 걸러진다 — 서버에 보내 422를
 * 받는 것보다 정확한 안내를 남길 수 있다.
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
    // 없으면 null로 **보낸다**(키를 빼면 422). 폼에서 선택 입력이라 비는 것이 정상이다.
    "매출액(실행연도Y-2년)": won(q.salesY2Manwon),
    "매출액(실행연도Y-3년)": won(q.salesY3Manwon),
    "개업일자": ym(q.openedYm),
    "사업장소재지": str(q.region),
    "사업장소유구분": str(q.ownershipType),
    // **0이 정상값이다**(상시근로자수 0명이 전체의 43%). truthy 검사를 쓰면 안 된다.
    "상시근로자수": num(q.employeeCount),
  };

  // 값이 있어야 하는 것만 본다 — Y-2·Y-3은 null이어도 제출한다(위 REQUIRED_FIELDS 주석).
  const missing = REQUIRED_FIELDS.filter((k) => candidate[k] == null);
  if (missing.length > 0) return { missing: [...missing] };

  // 허용 목록 순서로 다시 만든다 — candidate에 실수로 다른 키가 들어가도 새어 나가지 않는다.
  // 12개를 **전부** 넣는다. 하나라도 키가 없으면 서버가 422를 낸다.
  const input: Record<string, string | number | null> = { id: lookupId };
  for (const k of INPUT_FIELDS) input[k] = candidate[k];
  return { input };
}
