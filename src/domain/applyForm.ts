/**
 * 심사 신청 추가 정보 — 변환(convert)과 검증(validate)의 단일 정의처.
 *
 * ## 왜 이 단계가 있는가
 *
 * 모형은 8개 요인을 보는데(`MODEL_FACTORS`) 조건 입력 폼은 그중 4개만 채웠다. 나머지가
 * 모집단 기본값으로 채워지면 전 건이 같은 사유를 갖게 되어 설명이 개인의 것이 아니게 된다
 * (설계 §9.3 ⑭). 통계 비교(가상 결과)는 그 4개만으로 충분하므로 **가볍게 두고**,
 * 실제 심사를 받는 시점에 모형이 필요한 정보를 전부 받는다.
 *
 * ## 프리필은 "근사"임을 밝힌다
 *
 * 이미 받은 조건에서 유도할 수 있는 값은 미리 채운다 — 다시 묻는 것은 사용자에게 부담이고,
 * 근사값이라도 출발점이 있는 편이 낫다. 다만 **어떤 값이 계산된 근사인지 화면에 표기한다**
 * (`approxFields`). 밴드 대표값 비교에 "구간 대표값으로 비교"를 붙인 것과 같은 원칙이다.
 *
 * ## 0을 미입력으로 취급하지 않는다
 *
 * `Landing.tsx`의 `parseNumber`는 `v > 0`만 통과시킨다. 업력·매출·금액에서는 맞지만
 * **상시근로자수는 0명이 전체의 43%(18,496건)인 정상값**이라 그 파서를 재사용하면
 * 정상 입력을 삼킨다. 그래서 여기서는 0 허용 여부를 필드별로 데이터에서 받는다
 * (`FieldRange.allowZero`, 설계 §9.3 ⑯).
 */
import type {
  FieldRange,
  FieldRangeKey,
  MatchQuery,
  OwnershipType,
} from "./types";
import { resolveAmount, resolveSales, resolveAge } from "./bands";
import { eulReul, eunNeun, iGa } from "../lib/josa";
import type { ScoringExtras } from "./query";

/** 폼 상태 — 입력칸이므로 전부 문자열로 들고, 제출 시점에 숫자로 바꾼다 */
export interface ApplyForm {
  creditScore: string;
  sohoScore: string;
  industryCode: string;
  fundType: string;
  principalWon: string;
  salesY1Won: string;
  salesY2Won: string;
  salesY3Won: string;
  openedYm: string;
  region: string;
  ownershipType: string;
  employeeCount: string;
  priorFundHistory: string;
}

export type ApplyField = keyof ApplyForm;

/** 화면 표기용 라벨 — 오류 메시지와 근사 표기가 같은 이름을 쓰게 한다 */
export const APPLY_LABEL: Record<ApplyField, string> = {
  creditScore: "CB신용평점",
  sohoScore: "SOHO신용평점",
  industryCode: "표준산업분류코드",
  fundType: "정책자금명",
  principalWon: "총납입대상원금",
  salesY1Won: "매출액 (작년)",
  salesY2Won: "매출액 (재작년)",
  salesY3Won: "매출액 (3년 전)",
  openedYm: "개업일자",
  region: "사업장소재지",
  ownershipType: "사업장소유구분",
  employeeCount: "상시근로자수",
  priorFundHistory: "과거 정책자금 이력",
};

/**
 * 이 폼에서 **선택 입력**인 항목 — 비워도 제출할 수 있다.
 *
 * `salesY2Won`·`salesY3Won`은 서버가 이제 **받는다**(`modelRequest.ts`의 `INPUT_FIELDS`).
 * 다만 값이 있어야 하는 필수 목록(`REQUIRED_FIELDS`)에는 없다 — 없으면 `null`로 보낸다.
 * `priorFundHistory`는 서버 입력 스키마에 아예 없어 **보내지 않는다** — 확장 대비로
 * 계속 수집만 한다. 이유가 서로 다르지만 "비워도 통과"라는 검증 동작은 같아 한 목록으로 둔다.
 *
 * `creditScore`·`sohoScore`도 같은 이유로 선택 입력이다(2026-08-19) — 신용점수를 모르는
 * 신청자에게 필수로 요구하면 접수 자체를 막게 된다. 비우면 `null`로 보내고, 모형은 이미
 * `CB신용평점` 결측을 씬파일러 파생 피처로 처리한다(`serving_table2.py:71`,
 * `pipeline.ts`의 `input.creditScore == null` 분기). `modelRequest.ts`의
 * `REQUIRED_FIELDS`에서도 함께 뺐다 — 값이 없어도 키(`CB신용평점`/`SOHO신용평점`)는
 * 계속 보낸다(서버는 키가 없으면 422, 값이 null이면 결측으로 처리한다).
 */
export const OPTIONAL_FIELDS: ApplyField[] = [
  "creditScore",
  "sohoScore",
  "salesY2Won",
  "salesY3Won",
  "priorFundHistory",
];

/** 숫자 필드 ↔ 유효 범위 키 매핑. 매출 3개는 같은 범위를 쓴다 */
const RANGE_OF: Partial<Record<ApplyField, FieldRangeKey>> = {
  creditScore: "creditScore",
  sohoScore: "sohoScore",
  employeeCount: "employeeCount",
  principalWon: "principalWon",
  salesY1Won: "salesWon",
  salesY2Won: "salesWon",
  salesY3Won: "salesWon",
};

const MANWON = 10_000;

/**
 * 0을 유효값으로 받는 파서. `parseNumber`(`v > 0`)와 의도적으로 다르다 —
 * 상시근로자수 0명을 미입력으로 삼키지 않기 위해서다(설계 §9.3 ⑯).
 * 빈 문자열·비수치는 null(미입력)이고, 음수도 null이 아니라 **범위 검증에서** 걸린다.
 *
 * ## 콤마를 먼저 걷어낸다
 *
 * 금액 칸에 천 단위 구분(`1,000,000`)을 표시하기로 했는데, `Number("1,000")`은 `NaN`이라
 * 그대로 두면 **정상 입력이 조용히 "미입력"으로 바뀐다.** 특히 `creditScore`/`sohoScore`는
 * `OPTIONAL_FIELDS`라 검증도 건너뛰고 씬파일러로 처리돼 버린다 — 0을 미입력으로 삼켰던
 * §9.3 ⑯과 정확히 같은 계열의 사고다. 파싱 전에 콤마·공백을 제거한다.
 *
 * ⚠ 이 파서는 숫자 칸 전용이다. `openedYm`(`/^\d{6}$/`)·`industryCode`(`/^\d{5}$/`)는
 * 자릿수 정규식으로 따로 검증하므로 콤마를 넣어서도, 이 파서를 태워서도 안 된다.
 */
export function parseNumberAllowZero(raw: string): number | null {
  const t = raw.replace(/[,\s]/g, "");
  if (t === "") return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

/** 업력(년) → 개업일자 YYYYMM. 오늘로부터 역산하므로 **근사값**이다 */
export function openedYmFromBizAge(bizAgeYears: number, today = new Date()): string {
  const monthsAgo = Math.round(bizAgeYears * 12);
  const d = new Date(today.getFullYear(), today.getMonth() - monthsAgo, 1);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export interface Prefill {
  form: ApplyForm;
  /** 계산으로 만든 근사값 — 화면에 "계산된 값" 표기를 붙일 대상 */
  approxFields: ApplyField[];
  /** rollup 업종이라 코드를 채울 수 없었는가 — 검색 UI를 띄우는 조건 */
  needsIndustryCode: boolean;
}

/**
 * 이미 받은 조건에서 채울 수 있는 값을 미리 넣는다.
 *
 * `rollupSuffix`를 받는 이유: rollup 키(`food:__other__`)는 합성 키라 표준산업분류 코드가
 * 아니다. 그대로 보내면 모형이 업종위험을 계산할 수 없어(전체의 16%) 사용자가 정확한
 * 업종을 고르게 해야 한다.
 */
export function buildPrefill(
  query: MatchQuery,
  extras: ScoringExtras,
  rollupSuffix: string,
  today = new Date(),
): Prefill {
  const approx: ApplyField[] = [];
  const isRollup = query.industryKey.endsWith(rollupSuffix);

  // 희망금액을 원금으로 쓴다 — 실제 원금은 심사 후 확정되므로 근사다.
  const amountManwon = resolveAmount(query.amountManwon, query.amountBand);
  approx.push("principalWon");

  // 연매출 1개를 작년 매출로 쓴다. Y-2·Y-3는 유도할 근거가 없어 비워 둔다 —
  // 같은 값을 세 칸에 복사하면 매출변동성이 0으로 계산되어 **없는 안정성을 만들어낸다.**
  const salesManwon = extras.salesY1Manwon ?? resolveSales(query.salesManwon, query.salesBand);
  if (extras.salesY1Manwon == null) approx.push("salesY1Won");

  const bizAgeYears = resolveAge(query.bizAgeYears, query.bizAgeBand);
  approx.push("openedYm");

  return {
    approxFields: approx,
    needsIndustryCode: isRollup,
    form: {
      creditScore: extras.creditScore != null ? String(extras.creditScore) : "",
      sohoScore: "",
      industryCode: isRollup ? "" : query.industryKey,
      fundType: query.fundType,
      principalWon: String(Math.round(amountManwon * MANWON)),
      salesY1Won: String(Math.round(salesManwon * MANWON)),
      salesY2Won: extras.salesY2Manwon != null ? String(extras.salesY2Manwon * MANWON) : "",
      salesY3Won: extras.salesY3Manwon != null ? String(extras.salesY3Manwon * MANWON) : "",
      openedYm: openedYmFromBizAge(bizAgeYears, today),
      region: extras.region ?? "",
      ownershipType: "",
      employeeCount: "",
      priorFundHistory: extras.priorFundHistory ?? "",
    },
  };
}

export type ApplyErrors = Partial<Record<ApplyField, string>>;

/** 숫자 한 칸 검증 — 범위는 데이터(`fieldRanges`)에서 온다 */
function checkNumber(raw: string, label: string, range: FieldRange): string | null {
  const v = parseNumberAllowZero(raw);
  if (v == null) return `${eulReul(label)} 입력해 주세요.`;
  if (!range.allowZero && v <= 0) return `${eunNeun(label)} 0보다 커야 합니다.`;
  // 하한은 0을 제외한 p1을 쓴다 — SOHO신용평점처럼 원천에 0이 섞인 필드에서
  // min을 하한으로 쓰면 명백한 오입력을 통과시킨다.
  const lo = range.allowZero ? range.min : Math.min(range.p1, range.min > 0 ? range.min : range.p1);
  if (v < lo) {
    return `${iGa(label)} 너무 작습니다. (실제 사례 최소 ${Math.round(lo).toLocaleString()})`;
  }
  if (v > range.max) {
    return `${iGa(label)} 너무 큽니다. (실제 사례 최대 ${Math.round(range.max).toLocaleString()})`;
  }
  return null;
}

/** 개업일자 YYYYMM — 형식과 "미래가 아닌가"만 본다 */
function checkOpenedYm(raw: string, today: Date): string | null {
  const t = raw.trim();
  if (t === "") return "개업일자를 입력해 주세요.";
  if (!/^\d{6}$/.test(t)) return "개업일자는 YYYYMM 6자리로 입력해 주세요. (예: 202006)";
  const year = Number(t.slice(0, 4));
  const month = Number(t.slice(4, 6));
  if (month < 1 || month > 12) return "월은 01~12 사이여야 합니다.";
  if (year < 1900) return "개업 연도를 확인해 주세요.";
  const thisYm = today.getFullYear() * 100 + (today.getMonth() + 1);
  if (year * 100 + month > thisYm) return "개업일자가 미래로 되어 있습니다.";
  return null;
}

/**
 * 전체 필수 검증. **13개 전부 채워야 통과한다**(사용자 결정).
 *
 * 반환이 빈 객체면 제출 가능. 필드별 메시지를 그 입력칸 아래에 붙인다 —
 * 상단에 모아서 보여주면 어느 칸이 문제인지 찾아야 한다.
 */
export function validateApplyForm(
  form: ApplyForm,
  ranges: Record<FieldRangeKey, FieldRange>,
  ownershipTypes: OwnershipType[],
  today = new Date(),
): ApplyErrors {
  const e: ApplyErrors = {};

  for (const [field, key] of Object.entries(RANGE_OF) as [ApplyField, FieldRangeKey][]) {
    // 선택 입력은 비워도 된다. 다만 **입력했다면 범위는 검증한다** —
    // 저장은 되므로 명백한 오입력을 그대로 두면 나중에 쓸 때 오염된 값이 된다.
    const optional = OPTIONAL_FIELDS.includes(field);
    if (optional && form[field].trim() === "") continue;
    const msg = checkNumber(form[field], APPLY_LABEL[field], ranges[key]);
    if (msg) e[field] = msg;
  }

  const ymMsg = checkOpenedYm(form.openedYm, today);
  if (ymMsg) e.openedYm = ymMsg;

  // 표준산업분류코드는 5자리다. rollup 선택자는 검색으로 고르므로 여기서 빈 값이면 미선택.
  if (form.industryCode.trim() === "") {
    e.industryCode = "표준산업분류코드가 필요합니다. 업종을 검색해 골라 주세요.";
  } else if (!/^\d{5}$/.test(form.industryCode.trim())) {
    e.industryCode = "표준산업분류코드는 숫자 5자리입니다.";
  }

  if (form.fundType.trim() === "") e.fundType = "정책자금명을 선택해 주세요.";
  if (form.region.trim() === "") e.region = "사업장소재지를 선택해 주세요.";

  // 소유구분은 데이터에 있는 값만 받는다 — 임의 문자열이 모형 피처로 넘어가지 않게.
  if (form.ownershipType.trim() === "") {
    e.ownershipType = "사업장소유구분을 선택해 주세요.";
  } else if (!ownershipTypes.some((o) => o.value === form.ownershipType)) {
    e.ownershipType = "선택할 수 없는 값입니다.";
  }

  // 과거 정책자금 이력도 서버가 받지 않는다 — 고르지 않아도 통과시킨다.
  if (
    form.priorFundHistory !== "" &&
    !["none", "onTime", "delinquent"].includes(form.priorFundHistory)
  ) {
    e.priorFundHistory = "선택할 수 없는 값입니다.";
  }

  return e;
}

/**
 * 검증을 통과한 폼 → 스코어링 요청 필드.
 *
 * 매출은 **만원으로 되돌려 보낸다** — 기존 `salesY1~Y3Manwon` 계약이 만원 단위이고
 * 서버와 이미 그 단위로 합의돼 있다. 원 단위로 받는 것은 화면 입력 편의 때문이다
 * (원천 컬럼이 원 단위라 사용자가 그 숫자를 그대로 가져오기 쉽다).
 */
export function extrasFromApplyForm(form: ApplyForm): ScoringExtras {
  const num = (s: string) => parseNumberAllowZero(s)!;
  const optNum = (s: string) => {
    const v = parseNumberAllowZero(s);
    return v == null ? undefined : v;
  };
  const y2 = optNum(form.salesY2Won);
  const y3 = optNum(form.salesY3Won);
  return {
    region: form.region,
    // 비우면 명시적으로 null을 보낸다 — "모름"이라는 뜻이고, 모형은 이미 이 값을
    // 결측(씬파일러)으로 다루는 경로가 있다(위 OPTIONAL_FIELDS 주석 참조).
    creditScore: optNum(form.creditScore) ?? null,
    sohoScore: optNum(form.sohoScore) ?? null,
    industryCode: form.industryCode.trim(),
    principalWon: num(form.principalWon),
    salesY1Manwon: num(form.salesY1Won) / MANWON,
    // 아래 셋은 서버가 받지 않아 비어 있을 수 있다 — 없으면 필드를 아예 넣지 않는다.
    ...(y2 != null ? { salesY2Manwon: y2 / MANWON } : {}),
    ...(y3 != null ? { salesY3Manwon: y3 / MANWON } : {}),
    openedYm: form.openedYm.trim(),
    ownershipType: form.ownershipType,
    employeeCount: num(form.employeeCount),
    ...(form.priorFundHistory !== ""
      ? { priorFundHistory: form.priorFundHistory as "none" | "onTime" | "delinquent" }
      : {}),
  };
}
