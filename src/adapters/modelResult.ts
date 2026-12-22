/**
 * 모델 서버 응답 → 화면 타입 매핑.
 *
 * ## 원본을 함께 저장한다
 *
 * DB의 `new_applications.result`에 **서버 응답을 그대로** 담는다:
 *
 *     { "schema": "tipa-v1", "raw": { …서버 result… } }
 *
 * 서버가 실제 모형 모드로 올라오면서(2026-08-19) 응답이 크게 늘었다. `shap_top3`·`models`의
 * 원소 형태가 확정됐고, 화면이 **아직 쓰지 않는** `opendata_predict`·`opendata_SHAP` 블록이
 * 추가로 온다(`opendata_CF`는 2026-08-20부터 `mapOpendataCF`로 읽는다). 우리 타입으로만
 * 변환해 저장하면 그 값들이 버려지고 나중에 화면을 붙일 때 재추론이 필요하다.
 * 원본이 남아 있으면 저장된 것을 보고 화면을 맞출 수 있다.
 *
 * 참고: 초기엔 `counterfactual_top3`라는 필드도 있을 것으로 보고 배관을 만들었지만 실서버는
 * 이 필드를 보내지 않는다(`opendata_CF`가 그 역할을 한다) — 그 배관은 제거했다.
 *
 * ## 방어적으로 읽는다
 *
 * 모르는 필드는 건드리지 않고, 배열이 비면 그 섹션을 숨긴다. **모르는 값을 그럴듯한 것으로
 * 채우지 않는다** — 특히 `risk_band`가 미지값일 때 임의로 "낮음/높음"에 배정하면 틀린 심사
 * 트랙을 배정하게 된다. 그럴 때는 경계 구간(일반심사)으로 두고 서버가 준 라벨 원문을 함께
 * 표기한다.
 */
import { getLang, pick } from "../i18n/lang";
import { tr } from "../i18n/glossary";
import { adaptersDict } from "../i18n/dict/adapters";
import type { CaseResult, CounterfactualInfo, Reason, Verdict } from "../domain/types";

/** 저장 스키마 태그 — 없으면 옛 형식(`CaseResult` 직접 저장)으로 취급해 하위 호환한다 */
export const TIPA_SCHEMA = "tipa-v1";

/** 서버 `result.ensemble` — 확인된 필드만 적는다 */
interface TipaEnsemble {
  probability?: number;
  score?: number;
  risk_percentile?: number;
  risk_band?: string;
  risk_label?: string;
  service_color?: string;
  /**
   * 구간 경계(확률 0~1). 서버가 건마다 계산해 함께 준다.
   *
   * `CaseResult.cautionThresholdPct`/`riskThresholdPct`(경계값 막대 표시)로 매핑한다.
   * ⚠ 옛 필드인 `thresholdPct`(등급 스펙트럼의 "허용 기준선")로는 흘리지 않는다 — 그건
   * `composeTrackNotice`의 문장을 켜는 별개 필드이고, `client_results`(과거 사례) 전용이다.
   */
  caution_threshold?: number;
  risk_threshold?: number;
}

/**
 * 서버 `result` 전체.
 *
 * 배열 원소 형태는 이제 서버 OpenAPI(`GET /openapi.json`)에 정의돼 있지만 **여기서는 계속
 * `unknown[]`으로 받는다.** 이 어댑터는 원소를 해석하지 않고 화면으로 그대로 넘기며, 형태를
 * 안다고 가정한 타입을 적어 두면 서버가 필드를 바꿨을 때 타입만 맞고 화면이 조용히 빈다.
 * 원소를 실제로 읽어 쓰기 시작할 때 그 화면 쪽에서 타입을 좁히는 편이 안전하다.
 *
 * `opendata_predict`·`opendata_SHAP`는 담당자용 표를 그대로 만들어 주는 평면 구조인데(각
 * 40여 필드) **아직 화면이 없다.** 여기서 매핑하지 않고 `raw`에만 남긴다 — 읽는 곳이 생기면
 * 그때 붙인다. `opendata_CF`(counterfactual 비교)는 아래에서 `mapOpendataCF`로 해석한다.
 */
export interface TipaResult {
  service_id?: string;
  input_id?: string;
  status?: string;
  ensemble?: TipaEnsemble;
  /** 개별 모형 5종(rf·lgbm·xgb·catboost·glm)의 확률·판정 */
  models?: unknown[];
  shap_top3?: unknown[];
  /** 담당자용 평면 표 — 화면이 붙기 전까지 `raw`에만 보존한다 */
  opendata_predict?: unknown;
  opendata_SHAP?: unknown;
  /** counterfactual 비교(factor_1~3) — `mapOpendataCF`로 해석해 `CaseResult.counterfactual`에 넣는다 */
  opendata_CF?: unknown;
  /** 내부 전용 — mock 모드 결과 표시(화면에는 드러내지 않는다) */
  mock?: boolean;
  message?: string;
  explanation?: string;
  disclaimer?: string;
  created_at?: string;
  completed_at?: string;
}

export interface StoredTipaResult {
  schema: typeof TIPA_SCHEMA;
  raw: TipaResult;
}

export function isStoredTipaResult(v: unknown): v is StoredTipaResult {
  return (
    typeof v === "object" &&
    v !== null &&
    (v as { schema?: unknown }).schema === TIPA_SCHEMA
  );
}

/**
 * `risk_band` → 심사 트랙 키.
 *
 * 서버 스키마는 `risk_band`를 그냥 `string`으로 두고 값 목록을 주지 않는다. 그래서
 * **관측된 것만 적고 추측하지 않는다** — 미지값은 `null`을 반환해 호출부가 경계 구간으로
 * 처리하게 한다. 값이 확인되면 여기 한 줄씩 추가한다.
 */
const RISK_BAND_TO_VERDICT: Record<string, Verdict> = {
  // 확인됨
  caution: "담당자검토",
  good: "자동승인", // 2026-08-19 실서버 확인 (risk_label "양호", service_color GREEN)
  // 위험 구간의 band 문자열은 아직 관측하지 못했다. 서버가 라벨(양호/주의/위험)을 함께
  // 주므로 아래 라벨 매핑이 1차 폴백으로 받는다.
};

/** `risk_label`(한글) → 트랙 키. `risk_band`를 모를 때의 1차 폴백 */
const RISK_LABEL_TO_VERDICT: Record<string, Verdict> = {
  양호: "자동승인",
  주의: "담당자검토",
  위험: "자동거절",
};

/**
 * "주요 위험 요인"(신청자)/"변수 기여도"(담당자) 막대에서 감출 요인명.
 *
 * 과세구분은 서버 계산에는 들어가지만 우리가 실제 값을 연동하지 않아 **항상 "미등록"으로
 * 고정 전송된다** — 계산 자체는 서버가 하므로 위험 점수에는 그 영향이 남아 있지만, 화면에
 * 보여주면 신청자의 실제 세무 상태를 반영한 것처럼 보인다(요청 확인). DB에 저장된
 * `result`에 이 요인이 실려 올 수도, 안 올 수도 있어 화면 쪽(ReasonBars)이 아니라 여기서
 * 걸러야 신청자·담당자 두 화면(둘 다 이 함수가 만든 `reasons`를 그대로 쓴다) 모두에
 * 일관되게 반영된다.
 */
const HIDDEN_REASON_NAMES = new Set(["과세구분"]);

/** en 화면용 요인명 — 한국어 feature를 용어집으로 옮기고, 못 옮기면 서버가 준 factor_name을 쓴다 */
function localizeFactorName(featureKey: string | null, name: string): string {
  if (featureKey) {
    const t = tr(featureKey);
    if (t !== featureKey) return t;
  }
  return tr(name);
}

/** en 화면용 값 텍스트 — "0점" → "0 pts", 미등록/정보 없음 등 고정 라벨은 영어로 */
function localizeValueText(v: string): string {
  const m = /^(-?[\d.,]+)점$/.exec(v);
  if (m) return `${m[1]} pts`;
  return tr(v);
}

/**
 * `shap_top3` → `Reason[]`("주요 위험 요인" 막대).
 *
 * ## 왜 이제야 매핑하는가
 *
 * 예전에는 원소 형태를 몰라 `rawReasons`에만 담고 `reasons: []`로 뒀는데, 그 결과 **실서버로
 * 심사한 모든 건에서 신청자 "주요 위험 요인"과 담당자 "변수 기여도" 카드가 제목·범례만 남은
 * 빈 껍데기**가 됐다. 2026-08-20 실서버 응답으로 원소 형태가 확정돼 매핑을 붙인다.
 *
 * ## 단위 — `mean_shap_value × 100`이 `impactPp`와 같은 척도인 근거
 *
 * 서버의 `calculation_method`가 "probability-scale permutation SHAP"이고, 서버 자신의
 * narrative가 `mean_shap_value: 0.3972`를 "위험 점수를 39.73점 높이는"이라고 쓴다. 그 위험
 * 점수는 `ensemble.score` = `probability × 100` = 우리의 `pdPct`다. 과거 사례(`client_results`)의
 * `기여도_*_pp`도 같은 PD 퍼센트포인트다(예: `pdPct 96.65`에 `impactPp +59.89`).
 * → 두 경로가 같은 뜻이라 한 필드에 담아도 되고 화면의 `%p` 라벨도 그대로 맞다.
 *
 * ## `contributions`는 채우지 않는다
 *
 * 서버 피처는 CB신용평점·SOHO신용평점·과세구분·상환방법 등이라 로컬 `MODEL_FACTORS`
 * (신용점수/매출변동성/…/씬파일러보정)와 **집합이 다르다.** `contributionsAsReasons`가
 * 모르는 이름을 걸러내므로 억지로 채우면 조용히 비거나 8요인을 약속하고 3개만 보여준다.
 * 실서버 건에서 "8개 요인 전체" 라벨이 안 뜨는 것은 정상 동작이다.
 */
function mapShapTop3(raw: unknown): Reason[] {
  if (!Array.isArray(raw)) return [];

  return raw.flatMap((el) => {
    if (typeof el !== "object" || el === null) return [];
    const e = el as Record<string, unknown>;

    // `factor_name`과 `feature`가 같은 값으로 함께 오지만, 한쪽만 오는 경우를 대비해 둘 다 본다.
    // 영문 사본에서는 factor_name이 번역되므로 숨김 판정은 원본 키인 `feature`로 한다.
    const featureKey = typeof e.feature === "string" ? e.feature : null;
    const name =
      typeof e.factor_name === "string"
        ? e.factor_name
        : typeof e.feature === "string"
          ? e.feature
          : null;
    if (!name) return [];
    if (HIDDEN_REASON_NAMES.has(featureKey ?? name) || HIDDEN_REASON_NAMES.has(name)) return [];

    const shap = typeof e.mean_shap_value === "number" ? e.mean_shap_value : null;
    if (shap == null) return [];

    /*
      값 텍스트를 함께 보여준다 — "CB신용평점"만 있으면 신청자가 자기 값이 뭐였는지 모른다.
      서버가 이미 사람이 읽을 형태로 준다("미등록", "820" 등).
    */
    const rawValueText =
      typeof e.input_value_text === "string" && e.input_value_text !== ""
        ? e.input_value_text
        : null;
    // 열거 가능한 라벨은 result_en이 오기 전에도 영어로 보이게 클라이언트 용어집으로 옮긴다.
    const en = getLang() === "en";
    const valueText = rawValueText && en ? localizeValueText(rawValueText) : rawValueText;
    const label = en ? localizeFactorName(featureKey, name) : name;

    return [
      {
        text: valueText ? `${label} (${valueText})` : label,
        // pdPct와 같이 소수 둘째 자리로 맞춘다(화면이 toFixed(2)로 찍는다).
        impactPp: Math.round(shap * 100 * 100) / 100,
      },
    ];
  });
}

/**
 * counterfactual 비교표에서 감출 요인의 raw 컬럼명("factor_N_key"에 오는 값).
 *
 * 총납입대상원금(대출 원금)은 DB result에 실려 올 수도 안 올 수도 있는데, 나올 경우
 * 신청자·담당자 모두에게 불필요한 정보라 요청에 따라 뺀다(과세구분과는 별개 사유).
 */
const HIDDEN_COUNTERFACTUAL_KEYS = new Set(["총납입대상원금"]);

/**
 * `opendata_CF`(counterfactual 비교, factor_1~3 평면 구조) → `CounterfactualInfo`.
 *
 * 방어적으로 읽는다 — 모르는 형태거나 factor가 비면 건너뛴다(§어댑터 원칙). `interpretation_ko`
 * 값 자체를 검증하지 않고 서버 원문을 그대로 옮긴다 — "보완점"/"참고 요인" 여부는 화면 쪽에서
 * 필터링한다.
 */
function mapOpendataCF(raw: unknown): CounterfactualInfo | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const r = raw as Record<string, unknown>;

  const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
  const num = (v: unknown): number | null => (typeof v === "number" ? v : null);

  const factors = [1, 2, 3].flatMap((i) => {
    const key = str(r[`factor_${i}_key`]);
    const nameKo = str(r[`factor_${i}_name_ko`]);
    const directionKo = str(r[`factor_${i}_direction_ko`]);
    const effectScore = num(r[`factor_${i}_effect_score`]);
    const explanationKo = str(r[`factor_${i}_explanation_ko`]);
    const interpretationKo = str(r[`factor_${i}_interpretation_ko`]);
    if (!key || !nameKo || !directionKo || effectScore == null || !explanationKo || !interpretationKo) {
      return [];
    }
    if (HIDDEN_COUNTERFACTUAL_KEYS.has(key)) return [];
    return [
      {
        key,
        nameKo,
        directionKo,
        effectScore,
        inputValueText: str(r[`factor_${i}_input_value_text`]),
        cfValueText: str(r[`factor_${i}_cf_value_text`]),
        explanationKo,
        interpretationKo,
      },
    ];
  });

  if (factors.length === 0) return undefined;

  return {
    comparisonLabelKo: str(r.comparison_label_ko) ?? "",
    comparisonScopeKo: str(r.comparison_scope_ko) ?? "",
    tableExplanationKo: str(r.table_explanation_ko) ?? "",
    fallbackUsed: r.fallback_used === 1 || r.fallback_used === true,
    factors,
  };
}

/** 모델 서버가 생성한 자연어 — 담당자 참고용. 신청자 화면에 내보내지 않는다 */
export interface ProviderText {
  message?: string;
  explanation?: string;
  disclaimer?: string;
}

export interface MappedModelResult {
  /** 화면이 쓰는 형태. `grade`·`thresholdPct`는 이 서버가 주지 않아 없다 */
  result: CaseResult;
  /** 트랙을 확정하지 못해 경계 구간으로 둔 경우 — 화면에 서버 라벨 원문을 함께 보여준다 */
  unknownBand: string | null;
  /** 담당자 화면 참고용. **신청자 화면에 내보내지 않는다**(설계 §9.3 ⑫) */
  providerText: ProviderText;
}

/**
 * 저장된 서버 응답 → 화면 타입.
 *
 * `probability`가 없으면 **매핑 실패로 `null`을 반환한다.** 0%로 채우면 "위험이 없다"는
 * 뜻이 되어 지어낸 값을 근거처럼 보여주는 셈이다.
 */
export function mapTipaResult(
  stored: StoredTipaResult,
  meta: { lookupId: string; fallback: Partial<CaseResult> },
): MappedModelResult | null {
  const raw = stored.raw ?? {};
  const e = raw.ensemble ?? {};

  // probability(0~1)를 우선한다. score는 ×100 값이라 둘 중 하나만 와도 복구된다.
  const pdPct =
    typeof e.probability === "number"
      ? e.probability * 100
      : typeof e.score === "number"
        ? e.score
        : null;
  if (pdPct == null) return null;

  const band = typeof e.risk_band === "string" ? e.risk_band : "";
  const label = typeof e.risk_label === "string" ? e.risk_label : "";
  const verdict = RISK_BAND_TO_VERDICT[band] ?? RISK_LABEL_TO_VERDICT[label] ?? null;

  return {
    unknownBand: verdict == null ? label || band || pick(adaptersDict).unknownBand : null,
    providerText: {
      message: raw.message,
      explanation: raw.explanation,
      disclaimer: raw.disclaimer,
    },
    result: {
      lookupId: meta.lookupId,
      maskedName: meta.fallback.maskedName ?? pick(adaptersDict).newApplication,
      industryName: meta.fallback.industryName ?? "-",
      region: meta.fallback.region ?? "-",
      fundType: meta.fallback.fundType ?? "-",
      appliedDate: (raw.created_at ?? "").slice(0, 10) || meta.fallback.appliedDate || "-",
      amountManwon: meta.fallback.amountManwon ?? 0,

      pdPct: Math.round(pdPct * 100) / 100,
      // 트랙을 확정하지 못하면 경계 구간에 둔다 — 틀린 트랙을 배정하는 것보다 안전하다.
      verdict: verdict ?? "담당자검토",
      /*
        `grade`는 서버가 주지 않으므로 파생하지 않는다.
        `thresholdPct`(등급 스펙트럼의 "허용 기준선")는 여전히 채우지 않는다 — `client_results`
        전용 필드이고 채우면 `composeTrackNotice` 문장이 켜진다. 실서버 결과의 경계값은 아래
        `cautionThresholdPct`/`riskThresholdPct`(경계값 막대 표시)로 대신 흘린다.
      */
      riskPercentile: typeof e.risk_percentile === "number" ? e.risk_percentile : undefined,
      isMock: raw.mock === true ? true : undefined,
      riskLabel: label || undefined,
      cautionThresholdPct:
        typeof e.caution_threshold === "number" ? e.caution_threshold * 100 : undefined,
      riskThresholdPct:
        typeof e.risk_threshold === "number" ? e.risk_threshold * 100 : undefined,

      /*
        `shap_top3`를 막대로 쓸 수 있게 해석한다(mapShapTop3 주석에 단위 근거).
        원본은 `rawReasons`에 그대로 남긴다 — 원소마다 `narrative`(완성된 한국어 문장)와
        모델별 증감 카운트가 함께 오는데, 화면이 그걸 쓰기 시작하면 그때 꺼내 쓴다.
      */
      reasons: mapShapTop3(raw.shap_top3),
      rawReasons: Array.isArray(raw.shap_top3) ? raw.shap_top3 : [],
      counterfactual: mapOpendataCF(raw.opendata_CF),

      /*
        `noticeText`를 서버 `message`로 채우지 않는다. 모델이 만든 자연어를 신청자 화면에
        내보내면 트랙 라벨 교정이 무력해진다(§9.3 ⑫ — client_results의 `신청자_안내문`에서
        이미 겪었다). 신청자 문장은 `composeTrackNotice`가 조립하고, 서버 원문은
        `providerText`로 담당자 화면에만 간다.
      */
      noticeText: "",
      industryGroup: meta.fallback.industryGroup,
    },
  };
}
