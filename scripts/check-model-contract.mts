/**
 * 모델 서버 요청·응답 계약 검증 — **서버를 호출하지 않는다.**
 *
 * 가장 큰 위험은 "정의되지 않은 입력 필드 = 422"다. 우리 `ScoringRequest`에는 통계 비교용
 * 필드가 20개 넘게 있어 하나라도 새어 나가면 전 건 실패한다. 그 조립 로직과 응답 매핑을
 * 순수 함수 수준에서 확인한다.
 *
 * 실행: npx tsx scripts/check-model-contract.mts
 */
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true } });
let fail = 0;
function check(cond: boolean, msg: string) {
  console.log(`${cond ? "OK  " : "FAIL"} ${msg}`);
  if (!cond) fail += 1;
}

/* ─────────────── 요청 조립 ─────────────── */

/*
  서버 `InferenceInput`의 `required` 목록 그대로(+`id`). `GET /openapi.json`에서 뽑았다.
  우리 허용 목록과 이 배열을 대조한다 — 한쪽만 바뀌면 여기서 잡힌다.

  ⚠ 이 12개는 전부 `required`라 **키가 빠지면 422**다. 그런데 상당수가 `anyOf[…, null]`이라
  **값은 null이어도 된다.** 그래서 "보낼 키"(INPUT_FIELDS)와 "값이 있어야 하는 키"
  (REQUIRED_FIELDS)를 따로 검사한다.
*/
const SERVER_INPUT_KEYS = [
  "id",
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
];

const { buildModelInput, INPUT_FIELDS, REQUIRED_FIELDS } =
  await server.ssrLoadModule("/src/domain/modelRequest.ts");

check(
  INPUT_FIELDS.length === 12 &&
    SERVER_INPUT_KEYS.filter((k: string) => k !== "id").every((k: string) =>
      INPUT_FIELDS.includes(k),
    ),
  `허용 목록이 서버 스키마와 일치 (${INPUT_FIELDS.length}개)`,
);
check(
  REQUIRED_FIELDS.every((k: string) => INPUT_FIELDS.includes(k)),
  "값 필수 목록이 전송 목록의 부분집합",
);
check(
  !REQUIRED_FIELDS.includes("매출액(실행연도Y-2년)") &&
    !REQUIRED_FIELDS.includes("매출액(실행연도Y-3년)"),
  "Y-2·Y-3 매출은 값 필수가 아니다 (폼에서 선택 입력 — 필수로 묶으면 전 건 반려)",
);
/*
  사업장소재지는 광역만 보내면(예: "서울특별시") 실서버에서 전 건 INFERENCE_FAILED다
  (`modelRequest.ts`의 REGION_FORMAT 주석 참조. 2026-08-19 UI에 시·군·구 선택을 붙여 해결).
  `constants.ts`의 REGIONS 17개와 `sigunguRegions.ts`의 접두사가 어긋나면 화면 드롭다운이
  일부 광역에서 시·군·구를 못 찾는다 — 여기서 잡는다.
*/
const { REGIONS } = await server.ssrLoadModule("/src/domain/constants.ts");
const { SIGUNGU_BY_PROVINCE, hasDistricts, combineRegion } = await server.ssrLoadModule(
  "/src/domain/sigunguRegions.ts",
);

check(
  REGIONS.every((r: string) => r in SIGUNGU_BY_PROVINCE),
  "REGIONS 17개가 전부 sigunguRegions의 키다 (하나라도 빠지면 그 광역에서 시·군·구를 못 고른다)",
);
const districtTotal = Object.values(SIGUNGU_BY_PROVINCE as Record<string, string[]>).reduce(
  (sum, arr) => sum + arr.length,
  0,
);
check(districtTotal > 0, `시·군·구 총 ${districtTotal}개 (0이면 추출이 비었다)`);
check(
  !hasDistricts("세종특별자치시") && hasDistricts("서울특별시"),
  "세종만 시·군·구 선택이 없다 (도로명이라 제외 — sigunguRegions.ts 주석 참조)",
);
check(
  combineRegion("서울특별시", "강남구") === "서울특별시 강남구",
  "combineRegion이 정식표기로 조립한다",
);
check(
  combineRegion("세종특별자치시", "") === "세종특별자치시",
  "시·군·구가 없는 광역은 그대로 반환한다",
);

/** /apply를 통과한 온전한 요청 + 통계 비교용 여분 필드를 잔뜩 섞은 것 */
const fullReq = {
  // 서버가 받는 값
  creditScore: 820,
  sohoScore: 700,
  industryCode: "56111",
  fundType: "혁신성장촉진자금(운전)",
  principalWon: 30_000_000,
  salesY1Manwon: 14_000,
  openedYm: "202001",
  region: "서울특별시",
  ownershipType: "임차",
  employeeCount: 0, // 0이 정상값
  // 서버가 받지 않는 것들 — 하나라도 새어 나가면 422다
  industryGroup: "food",
  industryKey: "56111",
  industryName: "한식 일반 음식점업",
  bizAgeBand: "lt1",
  salesBand: "lt15k",
  amountBand: "lt2k",
  bizAgeYears: 3.2,
  salesManwon: 14_000,
  amountManwon: 3_000,
  creditBand: "b2",
  salesY2Manwon: 13_000,
  salesY3Manwon: 12_000,
  priorFundHistory: "onTime",
};

const built = buildModelInput("ABC123", fullReq);
check(built.missing === undefined, "온전한 요청은 조립된다");
const keys = Object.keys(built.input);
check(
  keys.length === 13,
  `input 키가 정확히 13개(id + 12) — 실제 ${keys.length}개: ${keys.join(", ")}`,
);
const leaked = keys.filter((k) => k !== "id" && !INPUT_FIELDS.includes(k));
check(leaked.length === 0, `여분 필드 누출 없음${leaked.length ? ": " + leaked.join(", ") : ""}`);
const dropped = INPUT_FIELDS.filter((k: string) => !(k in built.input));
check(
  dropped.length === 0,
  `정의된 키가 빠지지 않음${dropped.length ? ": " + dropped.join(", ") + " (빠지면 422)" : ""}`,
);
check(built.input["상시근로자수"] === 0, "상시근로자수 0이 그대로 실린다 (미입력 취급 금지)");
check(built.input["매출액(실행연도Y-1년)"] === 140_000_000, "만원 → 원 변환 (14,000 → 1.4억)");
check(
  built.input["매출액(실행연도Y-2년)"] === 130_000_000 &&
    built.input["매출액(실행연도Y-3년)"] === 120_000_000,
  "Y-2·Y-3 매출도 실린다",
);

/*
  Y-2·Y-3이 없는 요청 — 폼에서 선택 입력이라 흔하다.
  **키는 남고 값만 null**이어야 한다. 키를 빼면 422, 반려하면 전 건 실패다.
*/
const noY23 = buildModelInput("NOY23", {
  ...fullReq,
  salesY2Manwon: undefined,
  salesY3Manwon: undefined,
});
check(noY23.missing === undefined, "Y-2·Y-3이 없어도 제출한다 (반려하지 않는다)");
check(
  "매출액(실행연도Y-2년)" in noY23.input && noY23.input["매출액(실행연도Y-2년)"] === null,
  "없는 Y-2는 키를 유지하고 null로 보낸다 (키를 빼면 422)",
);
check(
  "매출액(실행연도Y-3년)" in noY23.input && noY23.input["매출액(실행연도Y-3년)"] === null,
  "없는 Y-3도 마찬가지",
);
check(Object.keys(noY23.input).length === 13, "값이 없어도 키 개수는 13개 그대로");

/*
  신용점수 2종이 없는 요청(2026-08-19부터 선택 입력) — Y-2·Y-3과 같은 계약이어야 한다:
  **키는 남고 값만 null.** 반려하면 신용점수를 모르는 신청자를 전부 막는다.
*/
const noScores = buildModelInput("NOSCORE", {
  ...fullReq,
  creditScore: null,
  sohoScore: null,
});
check(noScores.missing === undefined, "신용점수 2종이 없어도 제출한다 (반려하지 않는다)");
check(
  "CB신용평점" in noScores.input && noScores.input["CB신용평점"] === null,
  "없는 CB신용평점은 키를 유지하고 null로 보낸다 (키를 빼면 422)",
);
check(
  "SOHO신용평점" in noScores.input && noScores.input["SOHO신용평점"] === null,
  "없는 SOHO신용평점도 마찬가지",
);

/*
  `task_id`는 `^[A-Za-z0-9][A-Za-z0-9_-]*$`(최대 128자)여야 한다. 조회번호를 그대로 쓰므로
  발급 형식이 바뀌면 전 건 422다 — `applications.ts`의 `newLookupId`는 12자 대문자 hex다.
*/
const TASK_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const sampleLookupId = "A1B2C3D4E5F6";
check(TASK_ID_RE.test(sampleLookupId), `조회번호 형식이 task_id 패턴을 통과 (${sampleLookupId})`);
check(
  typeof built.input.id === "string" && built.input.id.length <= 36,
  "input.id가 36자 이하 (서버 maxLength)",
);
check(built.input["개업일자"] === 202001, "개업일자가 숫자로 간다");
check(built.input["표준산업분류코드"] === "56111", "업종코드는 문자열 5자리");
check(built.input.id === "ABC123", "input.id = 조회번호");

/**
 * /apply 이전에 접수된 건 — 필수 항목 4개가 없다.
 * CB신용평점·SOHO신용평점은 여기 넣지 않는다: 2026-08-19부터 필수가 아니라서
 * 없어도 missing에 잡히지 않는다(이 요청에도 없지만 REQUIRED_FIELDS 밖이라 무관).
 */
const legacy = buildModelInput("OLD1", {
  industryGroup: "food",
  industryKey: "56111",
  industryName: "한식 일반 음식점업",
  fundType: "혁신성장촉진자금(운전)",
  region: "서울특별시",
  bizAgeBand: "lt1",
  salesBand: "lt15k",
  amountBand: "lt2k",
  salesY1Manwon: 8_166,
  openedYm: "202512",
});
check(legacy.input === undefined, "옛 접수건은 조립되지 않는다 (서버를 두드리지 않는다)");
check(
  legacy.missing?.length === 4 &&
    !legacy.missing.includes("CB신용평점") &&
    legacy.missing.includes("상시근로자수"),
  `없는 항목을 나열한다(신용점수 2종은 필수가 아니라 빠진다): ${legacy.missing?.join(", ")}`,
);

// 0을 미입력으로 오인하지 않는지 한 번 더 — 근로자수만 0
const zeroOnly = buildModelInput("Z1", { ...fullReq, employeeCount: 0 });
check(zeroOnly.missing === undefined, "employeeCount 0은 누락이 아니다");

/* ─────────────── 응답 매핑 ─────────────── */

const { mapTipaResult, isStoredTipaResult, TIPA_SCHEMA } = await server.ssrLoadModule(
  "/src/adapters/modelResult.ts",
);

const meta = { lookupId: "ABC123", fallback: { fundType: "스마트자금(운전)" } };
const wrap = (raw: unknown) => ({ schema: TIPA_SCHEMA, raw });

check(isStoredTipaResult(wrap({})), "스키마 태그로 서버 응답을 식별한다");
check(!isStoredTipaResult({ pdPct: 1 }), "옛 형식(CaseResult)은 서버 응답으로 오인하지 않는다");

// 문서에 실린 완료 응답 그대로
const doc = wrap({
  service_id: "dc863585",
  input_id: "ABC123",
  status: "completed",
  ensemble: {
    probability: 0.51772,
    score: 51.772,
    risk_percentile: 80.58,
    risk_band: "caution",
    risk_label: "주의",
    service_color: "ORANGE",
  },
  models: [],
  shap_top3: [],
  message: "추론 결과 메시지",
  explanation: "추론 결과 설명",
  disclaimer: "결과 사용 시 참고사항",
  created_at: "2026-08-18T15:39:01.854203+00:00",
});
const m = mapTipaResult(doc, meta);
check(m != null, "문서 예시 응답이 매핑된다");
check(m.result.pdPct === 51.77, `probability×100 → pdPct ${m.result.pdPct}`);
check(m.result.verdict === "담당자검토", `risk_band caution → ${m.result.verdict} (일반심사)`);
check(m.result.riskPercentile === 80.58, "risk_percentile 전달");
check(m.result.grade === undefined, "grade는 파생하지 않는다 (서버가 주지 않음)");
check(m.result.thresholdPct === undefined, "thresholdPct도 파생하지 않는다");
check(m.result.noticeText === "", "서버 message를 noticeText로 흘리지 않는다 (§9.3 ⑫)");
check(
  m.providerText.message === "추론 결과 메시지" && m.providerText.disclaimer != null,
  "서버 원문은 providerText로 분리 (담당자 전용)",
);
check(m.unknownBand === null, "알려진 band는 미확정 표시가 없다");

// risk_band를 모를 때 — 임의로 낮음/높음에 배정하면 안 된다
const unknownBand = mapTipaResult(
  wrap({ ensemble: { probability: 0.9, risk_band: "extreme_danger", risk_label: "" } }),
  meta,
);
check(
  unknownBand.result.verdict === "담당자검토",
  `미지 band → 경계 구간으로 (${unknownBand.result.verdict})`,
);
check(
  unknownBand.unknownBand === "extreme_danger",
  "미확정 사실을 원문과 함께 남긴다",
);

// 실서버에서 확인된 band. 2026-08-19 응답 그대로.
const good = mapTipaResult(
  wrap({
    ensemble: {
      probability: 0.38003285519411956,
      score: 38.00328551941195,
      risk_percentile: 66.03096253085035,
      risk_band: "good",
      risk_label: "양호",
      service_color: "GREEN",
      caution_threshold: 0.4593807856862058,
      risk_threshold: 0.5772374077276665,
    },
  }),
  meta,
);
check(good.result.verdict === "자동승인", `risk_band good → ${good.result.verdict}`);
check(good.unknownBand === null, "good은 확정된 band다");
check(
  good.result.thresholdPct === undefined,
  "caution_threshold가 와도 thresholdPct를 채우지 않는다 (신청자 문구가 바뀐다)",
);

// 라벨만 있을 때는 라벨로 폴백
const byLabel = mapTipaResult(
  wrap({ ensemble: { probability: 0.05, risk_band: "brand_new", risk_label: "양호" } }),
  meta,
);
check(byLabel.result.verdict === "자동승인", `band 미지 + 라벨 양호 → ${byLabel.result.verdict}`);
check(byLabel.unknownBand === null, "라벨로 확정했으면 미확정 표시가 없다");

// score만 와도 복구
const byScore = mapTipaResult(wrap({ ensemble: { score: 33.3, risk_label: "주의" } }), meta);
check(byScore.result.pdPct === 33.3, "probability가 없으면 score를 쓴다");

// 확률이 아예 없으면 만들어내지 않는다
check(
  mapTipaResult(wrap({ ensemble: {} }), meta) === null,
  "확률이 없으면 null (0%로 채우지 않는다)",
);
check(mapTipaResult(wrap({}), meta) === null, "ensemble이 없어도 안전하게 null");

// 배열이 비어도 깨지지 않고, 형태를 모르는 값은 그대로 통과
const arrs = mapTipaResult(
  wrap({
    ensemble: { probability: 0.2, risk_label: "주의" },
    shap_top3: [{ 어떤: "형태든" }],
    opendata_CF: "객체아님",
  }),
  meta,
);
check(Array.isArray(arrs.result.rawReasons) && arrs.result.rawReasons.length === 1, "shap 원본 보존");
check(
  arrs.result.counterfactual === undefined,
  "opendata_CF가 객체가 아니면 counterfactual은 undefined (타입 오염 방지)",
);

// opendata_CF 매핑 — 보완점/참고 요인 구분, 경계값 매핑
const cf = mapTipaResult(
  wrap({
    ensemble: {
      probability: 0.9382694504091049,
      risk_percentile: 94.96297958267893,
      risk_band: "risk",
      risk_label: "위험",
      caution_threshold: 0.4593807856862058,
      risk_threshold: 0.5772374077276665,
    },
    opendata_CF: {
      comparison_label_ko: "양호 판정 비교회원",
      comparison_scope_ko: "동일 업종·지역 비교를 우선하고, 후보가 없는 모델은 전체 회원으로 확대",
      table_explanation_ko: "표 설명",
      fallback_used: 1,
      factor_1_key: "CB신용평점_결측",
      factor_1_name_ko: "CB신용평점 정보 등록 여부",
      factor_1_direction_ko: "위험을 높임",
      factor_1_effect_score: 31.9,
      factor_1_input_value_text: "1",
      factor_1_cf_value_text: "0",
      factor_1_explanation_ko: "설명1",
      factor_1_interpretation_ko: "보완점",
      factor_2_key: "상환방법",
      factor_2_name_ko: "상환방법",
      factor_2_direction_ko: "위험을 낮춤",
      factor_2_effect_score: 5.18,
      factor_2_input_value_text: null,
      factor_2_cf_value_text: "비거치식원금균등분할",
      factor_2_explanation_ko: "설명2",
      factor_2_interpretation_ko: "참고 요인",
    },
  }),
  meta,
);
check(cf.result.riskThresholdPct != null && Math.abs(cf.result.riskThresholdPct - 57.72374077276665) < 1e-6, "risk_threshold를 %로 매핑");
check(cf.result.cautionThresholdPct != null && Math.abs(cf.result.cautionThresholdPct - 45.93807856862058) < 1e-6, "caution_threshold를 %로 매핑");
check(cf.result.counterfactual?.factors.length === 2, "opendata_CF factor_1/2가 매핑된다");
check(
  cf.result.counterfactual?.factors.find((f) => f.key === "상환방법")?.interpretationKo === "참고 요인",
  "interpretation_ko(참고 요인)가 그대로 보존된다",
);

/* ─────────────── shap_top3 → reasons (요인 막대) ─────────────── */
/*
  이게 비면 신청자 "주요 위험 요인"과 담당자 "변수 기여도"가 통째로 빈 카드가 된다 —
  실제로 그랬던 적이 있어서(reasons: [] 고정) 계약으로 못 박는다.
*/
const shap = mapTipaResult(
  wrap({
    ensemble: { probability: 0.9382694504091049, risk_label: "위험" },
    shap_top3: [
      {
        rank: 1,
        feature: "CB신용평점",
        factor_name: "CB신용평점",
        mean_shap_value: 0.3972608387,
        input_value_text: "미등록",
        narrative: "…",
      },
      {
        rank: 3,
        feature: "과세구분",
        factor_name: "과세구분",
        mean_shap_value: -0.0242176907,
        input_value_text: "미등록",
      },
    ],
  }),
  meta,
);
check(shap.result.reasons.length === 2, "shap_top3가 reasons로 매핑된다 (빈 카드 방지)");
check(
  shap.result.reasons[0].impactPp === 39.73,
  `mean_shap_value×100 = pdPct와 같은 %p 척도 (${shap.result.reasons[0].impactPp})`,
);
check(
  shap.result.reasons[1].impactPp === -2.42,
  "위험을 낮춘 요인은 음수로 남는다 (부호를 잃지 않는다)",
);
check(
  shap.result.reasons[0].text === "CB신용평점 (미등록)",
  `요인 이름에 입력값을 함께 보여준다: ${shap.result.reasons[0].text}`,
);
check(
  shap.result.contributions === undefined,
  "contributions는 채우지 않는다 (서버 피처가 로컬 8요인과 다르다)",
);
check(
  mapTipaResult(wrap({ ensemble: { probability: 0.2 }, shap_top3: "배열아님" }), meta).result
    .reasons.length === 0,
  "shap_top3가 배열이 아니면 빈 배열 (타입 오염 방지)",
);

/* ─────────────── 숫자 파서가 콤마를 삼키지 않는가 ─────────────── */
/*
  금액 칸에 천 단위 콤마를 표시하기로 했다. Number("1,000")은 NaN이라, 파서가 콤마를 안
  걷어내면 정상 입력이 조용히 "미입력"이 된다 — creditScore는 OPTIONAL이라 검증도 안 걸리고
  씬파일러로 처리된다(§9.3 ⑯과 같은 계열의 사고).
*/
const { parseNumberAllowZero } = await server.ssrLoadModule("/src/domain/applyForm.ts");
check(parseNumberAllowZero("1,000") === 1000, "콤마가 있어도 숫자로 읽는다");
check(parseNumberAllowZero("85,000,000") === 85000000, "자릿수가 커도 콤마를 걷어낸다");
check(parseNumberAllowZero("0") === 0, "0은 여전히 유효값이다 (미입력으로 삼키지 않는다)");
check(parseNumberAllowZero("") === null, "빈 문자열은 미입력");
check(parseNumberAllowZero("1000") === 1000, "콤마 없는 입력도 그대로 동작");

/* ─────────────── 재심사 — 지난 입력이 그대로 되살아나는가 ─────────────── */
/*
  결과 화면의 "다시 심사받기"는 서버에 저장된 input_query에서 13개를 되살린다. 예전 buildPrefill은
  6개만 읽고 원금·개업연월은 매번 다시 유도해서, 손으로 확정한 값이 "계산된 근사값입니다"
  경고와 함께 되돌아왔다 — 화면이 사실과 다른 말을 하는 유형(§9.3)이다.
*/
const { buildPrefill, extrasFromApplyForm, extrasFromScoringRequest } = await server.ssrLoadModule(
  "/src/domain/applyForm.ts",
);
const { scoringRequestOf } = await server.ssrLoadModule("/src/domain/query.ts");

const rsQuery = {
  industryGroup: "food",
  industryKey: "56111",
  fundType: "스마트자금(운전)",
  bizAgeBand: "b3",
  salesBand: "s2",
  amountBand: "a2",
  bizAgeYears: 4.42,
  salesManwon: 41515,
  amountManwon: 5000,
  industryName: "한식 일반 음식점업",
};

// 1회차: 조건만 갖고 처음 진입 — 유도한 값에는 근사 표기가 붙어야 한다
const firstPass = buildPrefill(rsQuery, { region: "서울특별시 강남구" }, ":__other__");
check(
  firstPass.approxFields.includes("principalWon") && firstPass.approxFields.includes("openedYm"),
  "처음 진입에서는 유도값에 근사 표기가 붙는다",
);

// 사용자가 13개를 손으로 채워 제출 → 저장된 요청에서 되살리기
const rsFilled = {
  ...firstPass.form,
  creditScore: "820",
  sohoScore: "700",
  ownershipType: "임차",
  employeeCount: "0",
  openedYm: "202001",
  principalWon: "10000000",
  salesY1Won: "140000000",
  salesY2Won: "120000000",
  salesY3Won: "",
};
const rsRestored = extrasFromScoringRequest(
  scoringRequestOf(rsQuery, extrasFromApplyForm(rsFilled)),
);
const secondPass = buildPrefill(rsQuery, rsRestored, ":__other__");

check(
  secondPass.approxFields.length === 0,
  `재심사에서는 근사 표기가 붙지 않는다 (실제: [${secondPass.approxFields.join(", ")}])`,
);
for (const f of [
  "creditScore",
  "sohoScore",
  "ownershipType",
  "employeeCount",
  "openedYm",
  "principalWon",
  "salesY1Won",
  "salesY2Won",
  "region",
  "industryCode",
] as const) {
  check(
    secondPass.form[f] === rsFilled[f],
    `재심사 복원: ${f} (넣은값 ${JSON.stringify(rsFilled[f])} → ${JSON.stringify(secondPass.form[f])})`,
  );
}
check(
  secondPass.form.employeeCount === "0",
  "상시근로자수 0을 미입력으로 삼키지 않는다 (§9.3 ⑯)",
);

/*
  매출 Y2·Y3는 원 → 만원 → 원 왕복에서 부동소수 오차가 남는다(123,456,789 → 12345.6789 →
  123456789.00000001). 그 문자열이 숫자 칸에 들어가면 소수점이 제거되며 17자리가 된다.
*/
const floatPass = buildPrefill(
  rsQuery,
  { salesY2Manwon: 123456789 / 10000, salesY3Manwon: 987654321 / 10000 },
  ":__other__",
);
check(floatPass.form.salesY2Won === "123456789", `Y2 매출 왕복이 정수로 복원된다 (${floatPass.form.salesY2Won})`);
check(floatPass.form.salesY3Won === "987654321", `Y3 매출 왕복이 정수로 복원된다 (${floatPass.form.salesY3Won})`);

/*
  rollup 업종은 저장된 코드가 있어도 선택 UI를 계속 띄운다 — 숨기면 재심사에서 업종을
  바꿀 유일한 통로가 사라진다.
*/
const rollupPass = buildPrefill(
  { ...rsQuery, industryKey: "food:__other__" },
  { industryCode: "56111" },
  ":__other__",
);
check(rollupPass.needsIndustryCode === true, "rollup 업종은 코드가 있어도 업종 선택 UI를 남긴다");
check(rollupPass.form.industryCode === "56111", "그러면서 저장된 코드는 채워 둔다");

/*
  소재지는 "서울특별시 강남구" 전체 문자열로 저장된다 — 광역 목록에 없는 값이라
  분해하지 않으면 통째로 버려져 17개 광역 중 16개에서 소재지 칸이 빈 채로 열렸다.
  ApplyDetails가 쓰는 분해 규칙이 모든 광역·시군구에서 무손실인지 확인한다.
*/
const provinceList: string[] = (await server.ssrLoadModule("/src/domain/constants.ts")).REGIONS;
const sigunguMap: Record<string, string[]> = (
  await server.ssrLoadModule("/src/domain/sigunguRegions.ts")
).SIGUNGU_BY_PROVINCE;
let regionBad = 0;
let regionTotal = 0;
for (const p of provinceList) {
  const sigungu: string[] = sigunguMap[p] ?? [];
  const samples = sigungu.length ? [sigungu[0], sigungu[sigungu.length - 1]] : [null];
  for (const d of samples) {
    const saved = d ? `${p} ${d}` : p;
    const province = provinceList.find((x) => saved === x || saved.startsWith(`${x} `)) ?? "";
    const district = province && saved !== province ? saved.slice(province.length + 1) : "";
    regionTotal += 1;
    if (province !== p || district !== (d ?? "")) regionBad += 1;
  }
}
check(
  regionBad === 0,
  `저장된 소재지가 광역·시군구로 무손실 분해된다 (${regionTotal - regionBad}/${regionTotal})`,
);

/* ─────────────── 안내문이 등급 없이 동작하는가 ─────────────── */

const { composeTrackNotice } = await server.ssrLoadModule("/src/domain/notice.ts");
const n = composeTrackNotice({ verdict: "담당자검토", pdPct: 51.77, riskPercentile: 80.58 }, null);
check(!n.measure.includes("undefined"), `등급 없이도 문장이 깨지지 않음: ${n.measure}`);
check(n.measure.includes("상위 80.6%"), "백분위가 등급 자리를 대신한다");
check(!n.measure.includes("허용 기준선"), "없는 기준선을 말하지 않는다");

/* ─────────────── api/의 상대 import에 .js 확장자가 있는가 ─────────────── */

/*
  Vercel은 `api/`를 ESM(`moduleResolution: node16`)으로 컴파일해서 상대 경로에 확장자를
  요구한다. 확장자를 빼면 `vercel build`가 TS2835를 **로그에만 찍고 "성공"으로 끝내고**,
  배포된 함수가 런타임에 FUNCTION_INVOCATION_FAILED로 죽는다 — 실제로 그렇게 한 번 죽었다.
  타입검사로는 안 걸리므로(api/*.ts는 어느 tsconfig에도 없다) 여기서 텍스트로 막는다.
*/
const { readdirSync, readFileSync } = await import("node:fs");

/**
 * `from "..."` 중 상대 경로만. `valueOnly`면 `import type`은 뺀다(컴파일 시 지워진다).
 *
 * **줄 단위로 보면 안 된다.** 처음엔 앞 3줄을 함께 봤는데 여러 줄 import를 잡으려던 것이
 * **직전 import 문장의 `type` 키워드까지** 끌어와 값 import를 type으로 오인했다(음성
 * 테스트에서 걸렸다). `[^;]` 로 문장 경계를 잡아 `type`을 그 문장 것만 본다.
 */
function relImports(src: string, valueOnly: boolean) {
  const out: string[] = [];
  for (const mm of src.matchAll(/\bimport\s+(type\s+)?[^;]*?\bfrom\s+"(\.[^"]*)"/gs)) {
    if (valueOnly && mm[1]) continue;
    out.push(mm[2]);
  }
  return out;
}

const apiFiles = readdirSync("api").filter((n) => n.endsWith(".ts"));
/** api/에서 들어가는 src/ 파일들 — 한 홉만 따라간다 */
const reached = new Set<string>();

for (const f of apiFiles) {
  const src = readFileSync(`api/${f}`, "utf8");
  const bad = relImports(src, false).filter((p) => !p.endsWith(".js"));
  check(bad.length === 0, `api/${f} 상대 import에 .js 확장자${bad.length ? " 누락: " + bad.join(", ") : ""}`);
  for (const p of relImports(src, false)) {
    if (p.startsWith("../src/")) reached.add(p.replace(/^\.\.\//, "").replace(/\.js$/, ".ts"));
  }
}

/*
  위 검사는 `api/*.ts`만 본다 — 실제로 깨진 import 사슬은 api → src였다.
  `src/`의 파일은 Vite가 확장자 없는 경로를 쓰므로 그 자체는 정상인데, **api에서 도달하는
  src 파일이 값(value)을 확장자 없이 import하면 그 순간 다시 런타임에 죽는다.**
  타입 전용 import는 지워지므로 대상이 아니다(그래서 지금 `./types`는 통과한다).
*/
check(reached.size > 0, `api에서 도달하는 src 파일을 찾았다 (${[...reached].join(", ")})`);
for (const f of reached) {
  const bad = relImports(readFileSync(f, "utf8"), true).filter((p) => !p.endsWith(".js"));
  check(
    bad.length === 0,
    `${f} 값 import에 .js 확장자${bad.length ? " 누락: " + bad.join(", ") + " (api에서 도달하므로 런타임에 죽는다)" : ""}`,
  );
}

/* ─────────────── /model 봉투에 user_id를 넣지 않는가 ─────────────── */

/*
  `input` 안쪽은 위에서 키 개수까지 확인하지만 **그것을 감싼 봉투는 검사 대상이 아니었다.**
  받은 명세서에 `user_id`가 있어 그대로 넣었더니 실서버가 거부했다:
    422 {"type":"extra_forbidden","loc":["body","user_id"]}
  `input`을 아무리 정확히 만들어도 봉투 한 필드로 전 건 실패한다 — 그래서 따로 막는다.
  (`/result`는 `user_id`를 받아 주므로 model-poll 쪽은 이 검사 대상이 아니다.)
*/
const scoreSrc = readFileSync("api/score.ts", "utf8");
// 봉투는 이제 `const envelope = {...}`로 fetch보다 먼저 조립된다(2026-08-20, 실패 로깅에
// requestBody로 재사용하려고 뽑아냈다) — 그 선언 블록만 잘라낸다.
const envAt = scoreSrc.indexOf("const envelope = {");
const envelope = scoreSrc.slice(envAt, scoreSrc.indexOf("};", envAt));
check(envAt !== -1 && envelope.length > 50, `봉투를 찾았다 (${envelope.length}자)`);
check(!/^\s*user_id\s*:/m.test(envelope), "/model 봉투에 user_id가 없다 (있으면 전 건 422)");
check(/task_id\s*:/.test(envelope) && /input\s*:/.test(envelope), "/model 봉투에 task_id·input이 있다");

/* ─────────────── 폴링(model-poll)이 새 계약을 따르는가 ─────────────── */

/*
  제출 쪽과 **똑같은 한 필드짜리 사고**가 조회 쪽에도 있다. `ResultsRequest`는
  `additionalProperties: false`라 예전 명세의 `user_id`를 그대로 두면 전 건 422다.
  그리고 만료는 404가 아니라 **200 본문의 `status:"not_found"`**로 온다 — HTTP 상태만 보면
  "정상"이라 그 행이 영원히 pending으로 남는다. 둘 다 배포 후에야 드러나므로 텍스트로 막는다.
  (Edge Function은 Deno라 여기서 실행할 수 없다. 그래서 소스를 읽는다.)
*/
const pollSrc = readFileSync("supabase/functions/model-poll/index.ts", "utf8");

check(/\/results`/.test(pollSrc), "폴링이 /results(복수)를 쓴다");
check(
  !/\$\{baseUrl\}\/result`/.test(pollSrc),
  "/result(단수)를 쓰지 않는다 (not_found를 돌려주지 않는다)",
);
check(
  !/\buser_id\s*:/.test(pollSrc),
  "폴링 봉투에 user_id가 없다 (additionalProperties: false — 있으면 전 건 422)",
);
check(/task_ids\s*:/.test(pollSrc), "폴링 봉투에 task_ids가 있다");
check(
  /"not_found"/.test(pollSrc),
  "본문 status의 not_found를 처리한다 (404로만 보면 행이 영원히 pending)",
);
/*
  접수 직후에는 "행은 있는데 서버는 아직 모르는" 창이 있어 정상 건도 not_found로 보인다
  (insert 먼저 → 제출은 fire-and-forget). 유예 없이 확정하면 **갓 접수된 멀쩡한 건이 죽는다.**
  브라우저 폴링이 5초 주기라 거의 확실히 그 창에 들어간다.
*/
check(
  /NOT_FOUND_GRACE_MS/.test(pollSrc) && /ageMs\s*<\s*NOT_FOUND_GRACE_MS/.test(pollSrc),
  "not_found를 유예 없이 확정하지 않는다 (접수 직후 정상 건을 죽인다)",
);
check(
  /select\(\s*"[^"]*\bcreated_at\b[^"]*"/.test(pollSrc),
  "배치가 created_at을 함께 읽는다 (행 나이 없이는 만료를 판정할 수 없다)",
);
// 주석으로 "왜 없앴는지" 설명하는 것은 남겨 둔다 — 실제로 **읽는** 코드만 막는다.
check(
  !/env\.get\(\s*"MODEL_USER_ID"/.test(pollSrc),
  "MODEL_USER_ID를 읽지 않는다 (시작 게이트에 남기면 값이 없을 때 함수 전체가 503)",
);

/*
  ⚠ BATCH_WINDOW_HOURS를 넘긴 pending은 pollOnce의 select에 걸리지 않아 영원히 방치된다
  (2026-08-20에 26~34시간 된 행 8개로 실측 확인). expireOrphanedPending이 그걸 error로
  확정하지 않으면 조용히 재발한다 — 함수 존재와 Deno.serve에서의 호출을 텍스트로 막는다.
*/
check(
  /async function expireOrphanedPending/.test(pollSrc),
  "expireOrphanedPending 함수가 있다 (조회 창을 넘긴 pending을 error로 확정)",
);
check(
  /await expireOrphanedPending\(supabase\)/.test(pollSrc),
  "Deno.serve가 매 호출마다 expireOrphanedPending을 부른다",
);
check(
  /expireOrphanedPending[\s\S]*?\.lt\("created_at", cutoff\)/.test(pollSrc),
  "만료 판정이 BATCH_WINDOW_HOURS 컷오프를 쓴다",
);

/*
  ─────────────── "0원" 표시 버그 재발 방지 ───────────────

  `applications.ts`의 `toRow`는 private 함수라 직접 호출할 수 없다 — 대신 소스를 읽어
  `principalWon`(/apply의 실제 확정 신청액, 거의 모든 건에 있다)을 `amountManwon`(Landing의
  선택 입력, 대부분 없다) 자리에 우선 채우는지를 텍스트로 확인한다. 이 줄이 없으면
  `mapTipaResult`의 `?? 0` 폴백이 그대로 살아나 "신청금액 0원"이 실서버 결과 대부분에 뜬다
  (2026-08-20 확인 — 원인은 DB 오염이 아니라 이 매핑이었다).
*/
const appsSrc = readFileSync("src/adapters/applications.ts", "utf8");
check(
  /inputQuery\.principalWon\s*\/\s*10_000/.test(appsSrc),
  "toRow가 principalWon(원)을 만원 단위로 변환해 amountManwon 폴백에 쓴다",
);

/*
  ─────────────── 모델 서버 호출 실패 로그(model_api_error_log) ───────────────

  new_applications.error_message는 최신 값 하나만 남아 이력 추적이 안 됐다 — 성공은
  기록하지 않고 실패만 append-only로 남기는 이 테이블(0012 마이그레이션)이 세 지점(제출
  4xx·5xx·네트워크 실패, 조회 401·5xx·네트워크 실패)에서 전부 불리는지 텍스트로 확인한다.
  하나라도 빠지면 그 실패 유형만 다시 조용해진다 — 실제로 model-poll의 /results 네트워크
  실패는 try/catch가 없어 완전히 조용했던 적이 있다(2026-08-20, 모델 서버 다운 시 확인).
*/
check(/async function logModelApiError/.test(scoreSrc), "api/score.ts에 logModelApiError가 있다");
const scoreLogCalls = (scoreSrc.match(/await logModelApiError\(/g) ?? []).length;
check(scoreLogCalls === 3, `api/score.ts가 실패 3곳(4xx·5xx·네트워크) 모두에서 로그를 남긴다 (실제 ${scoreLogCalls}곳)`);

check(
  /async function logModelApiError/.test(pollSrc),
  "model-poll에 logModelApiError가 있다",
);
check(
  /try\s*\{\s*res = await fetch\(`\$\{baseUrl\}\/results`/.test(pollSrc),
  "/results 호출이 try/catch 안에 있다 (없으면 네트워크 실패가 통째로 조용해진다)",
);
const pollLogCalls = (pollSrc.match(/await logModelApiError\(supabase,/g) ?? []).length;
check(pollLogCalls === 2, `model-poll이 실패 2곳(401·5xx / 네트워크)에서 로그를 남긴다 (실제 ${pollLogCalls}곳)`);

await server.close();
console.log(fail ? `\n=== FAIL ${fail}건 ===` : "\n=== 전부 통과 ===");
process.exit(fail ? 1 : 0);
