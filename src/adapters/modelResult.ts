/**
 * 모델 서버 응답 → 화면 타입 매핑.
 *
 * ## 원본을 함께 저장한다
 *
 * DB의 `new_applications.result`에 **서버 응답을 그대로** 담는다:
 *
 *     { "schema": "tipa-v1", "raw": { …서버 result… } }
 *
 * 서버가 실제 모형 모드로 올라오면서(2026-08-19) 응답이 크게 늘었다. `shap_top3`·
 * `counterfactual_top3`·`models`의 원소 형태가 확정됐고, 화면이 **아직 쓰지 않는**
 * `opendata_predict`·`opendata_SHAP`·`opendata_CF` 블록이 추가로 온다. 우리 타입으로만
 * 변환해 저장하면 그 값들이 버려지고 나중에 화면을 붙일 때 재추론이 필요하다.
 * 원본이 남아 있으면 저장된 것을 보고 화면을 맞출 수 있다.
 *
 * ## 방어적으로 읽는다
 *
 * 모르는 필드는 건드리지 않고, 배열이 비면 그 섹션을 숨긴다. **모르는 값을 그럴듯한 것으로
 * 채우지 않는다** — 특히 `risk_band`가 미지값일 때 임의로 "낮음/높음"에 배정하면 틀린 심사
 * 트랙을 배정하게 된다. 그럴 때는 경계 구간(일반심사)으로 두고 서버가 준 라벨 원문을 함께
 * 표기한다.
 */
import type { CaseResult, Verdict } from "../domain/types";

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
   * ⚠ **이 값을 `thresholdPct`로 흘리지 않는다.** 그 필드를 채우면 `composeTrackNotice`의
   * "허용 기준선" 문장이 켜지면서 신청자 화면 문구가 바뀐다 — 화면 설계를 함께 손보기 전에는
   * 켜지 않는다. 지금은 타입에만 적어 두고 원본(`raw`)에 보존한다.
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
 * `opendata_*` 세 블록은 담당자용 표를 그대로 만들어 주는 평면 구조인데(각 40여 필드)
 * **아직 화면이 없다.** 여기서 매핑하지 않고 `raw`에만 남긴다 — 읽는 곳이 생기면 그때 붙인다.
 */
export interface TipaResult {
  service_id?: string;
  input_id?: string;
  status?: string;
  ensemble?: TipaEnsemble;
  /** 개별 모형 5종(rf·lgbm·xgb·catboost·glm)의 확률·판정 */
  models?: unknown[];
  shap_top3?: unknown[];
  counterfactual_top3?: unknown[];
  /** 담당자용 평면 표 — 화면이 붙기 전까지 `raw`에만 보존한다 */
  opendata_predict?: unknown;
  opendata_SHAP?: unknown;
  opendata_CF?: unknown;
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
    unknownBand: verdict == null ? label || band || "(알 수 없음)" : null,
    providerText: {
      message: raw.message,
      explanation: raw.explanation,
      disclaimer: raw.disclaimer,
    },
    result: {
      lookupId: meta.lookupId,
      maskedName: meta.fallback.maskedName ?? "신규신청",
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
        `thresholdPct`는 이제 `ensemble.caution_threshold`로 **만들 수 있지만 채우지 않는다** —
        채우는 순간 `composeTrackNotice`의 "허용 기준선" 문장이 켜져 신청자 화면 문구가 바뀐다.
        화면 설계를 함께 손볼 때 켠다. 둘 다 없으면 등급 스펙트럼·기준선 카드가 숨는다.
      */
      riskPercentile: typeof e.risk_percentile === "number" ? e.risk_percentile : undefined,
      riskLabel: label || undefined,

      // 원소를 해석하지 않고 그대로 넘긴다. 화면이 안전하게 렌더한다(비면 섹션 숨김).
      // 실모형에서는 원소마다 `narrative`(완성된 한국어 문장)가 함께 온다.
      reasons: [],
      rawReasons: Array.isArray(raw.shap_top3) ? raw.shap_top3 : [],
      counterfactuals: Array.isArray(raw.counterfactual_top3) ? raw.counterfactual_top3 : [],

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
