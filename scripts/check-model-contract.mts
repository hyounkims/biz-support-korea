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

// 서버 문서에 실린 입력 필드 그대로. 우리 허용 목록과 이 배열을 대조한다 —
// 한쪽만 바뀌면 여기서 잡힌다.
const SERVER_INPUT_KEYS = [
  "id",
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
];

const { buildModelInput, INPUT_FIELDS, REGION_FORMAT } = await server.ssrLoadModule(
  "/src/domain/modelRequest.ts",
);

check(
  INPUT_FIELDS.length === 10 &&
    SERVER_INPUT_KEYS.filter((k: string) => k !== "id").every((k: string) =>
      INPUT_FIELDS.includes(k),
    ),
  `허용 목록이 서버 문서와 일치 (${INPUT_FIELDS.length}개)`,
);
check(REGION_FORMAT === "wide", `소재지 형식 상수 = ${REGION_FORMAT}`);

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
  keys.length === 11,
  `input 키가 정확히 11개(id + 10) — 실제 ${keys.length}개: ${keys.join(", ")}`,
);
const leaked = keys.filter((k) => k !== "id" && !INPUT_FIELDS.includes(k));
check(leaked.length === 0, `여분 필드 누출 없음${leaked.length ? ": " + leaked.join(", ") : ""}`);
check(built.input["상시근로자수"] === 0, "상시근로자수 0이 그대로 실린다 (미입력 취급 금지)");
check(built.input["매출액(실행연도Y-1년)"] === 140_000_000, "만원 → 원 변환 (14,000 → 1.4억)");
check(built.input["개업일자"] === 202001, "개업일자가 숫자로 간다");
check(built.input["표준산업분류코드"] === "56111", "업종코드는 문자열 5자리");
check(built.input.id === "ABC123", "input.id = 조회번호");

/** /apply 이전에 접수된 건 — 필수 항목 6개가 없다 */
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
  legacy.missing?.length === 6 &&
    legacy.missing.includes("CB신용평점") &&
    legacy.missing.includes("상시근로자수"),
  `없는 항목을 나열한다: ${legacy.missing?.join(", ")}`,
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
  counterfactual_top3: [],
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
    counterfactual_top3: "배열아님",
  }),
  meta,
);
check(Array.isArray(arrs.result.rawReasons) && arrs.result.rawReasons.length === 1, "shap 원본 보존");
check(
  Array.isArray(arrs.result.counterfactuals) && arrs.result.counterfactuals.length === 0,
  "배열이 아니면 빈 배열로 (타입 오염 방지)",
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
// fetch(`${baseUrl}/model` … 의 JSON.stringify 봉투만 잘라낸다. `indexOf`에 시작 위치를
// 넘기지 않으면 앞쪽 `res.status(405).json({…});`의 `});`가 먼저 잡혀 범위가 뒤집힌다.
const fetchAt = scoreSrc.indexOf("await fetch(");
const bodyAt = scoreSrc.indexOf("JSON.stringify(", fetchAt);
const envelope = scoreSrc.slice(bodyAt, scoreSrc.indexOf("});", bodyAt));
check(envelope.length > 50, `봉투를 찾았다 (${envelope.length}자)`);
check(!/^\s*user_id\s*:/m.test(envelope), "/model 봉투에 user_id가 없다 (있으면 전 건 422)");
check(/task_id\s*:/.test(envelope) && /input\s*:/.test(envelope), "/model 봉투에 task_id·input이 있다");

await server.close();
console.log(fail ? `\n=== FAIL ${fail}건 ===` : "\n=== 전부 통과 ===");
process.exit(fail ? 1 : 0);
