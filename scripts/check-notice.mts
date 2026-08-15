/**
 * composeTrackNotice 단위 확인 — 세 트랙 문장이 stats.json 실측과 맞는지 본다.
 * 화면 스크린샷으로는 수치 일치를 확인할 수 없으므로 순수 함수를 직접 호출한다.
 *
 * 실행: npx tsx scripts/check-notice.mts   (또는 vite ssrLoadModule)
 */
import { createServer } from "vite";
import { readFileSync } from "node:fs";

const server = await createServer({ server: { middlewareMode: true } });
const { composeTrackNotice, trackNoticeText } = await server.ssrLoadModule(
  "/src/domain/notice.ts",
);
const stats = JSON.parse(readFileSync("public/data/stats.json", "utf-8"));
const bands = stats.riskBands;

let fail = 0;
function check(cond: boolean, msg: string) {
  console.log(`${cond ? "OK  " : "FAIL"} ${msg}`);
  if (!cond) fail += 1;
}

const FORBIDDEN = [
  "승인 유력",
  "거절 유력",
  "자동판정",
  "자동 판정",
  "자동승인",
  "자동거절",
  "지원이 어렵습니다",
  "지원 가능 기준을 충족",
];

for (const band of bands) {
  const r = { verdict: band.verdict, pdPct: 12.34, grade: "C", thresholdPct: 17.7 };
  const n = composeTrackNotice(r, bands);
  const text = trackNoticeText(n);
  const label = `${band.verdict}(${band.band})`;

  check(!FORBIDDEN.some((w) => text.includes(w)), `${label} 금칙어 없음`);
  check(
    n.precedent != null && n.precedent.includes(`${band.defaultPct}%`),
    `${label} precedent에 실측 부실률 ${band.defaultPct}% 포함`,
  );
  check(n.measure.includes("12.34%") && n.measure.includes("17.7%"), `${label} measure 수치`);
  // 트랙 배정을 기준선 인과로 설명하지 않는다 (설계 §9.3 ⑬)
  check(
    !/기준선[^.]{0,20}(보다 높아|넘어|초과하여|이내여서|낮아)/.test(n.body),
    `${label} body가 기준선을 배정 이유로 쓰지 않음`,
  );

  if (band.verdict === "자동거절") {
    check(n.precedent!.includes("거절이 아니라"), "정밀심사 precedent에 '거절이 아니라' 포함");
    check(n.precedent!.includes("(3건 중 1건)"), "정밀심사 33.3% → '3건 중 1건' 병기");
    check(n.headline === "정밀심사 대상입니다", `정밀 headline: ${n.headline}`);
  }
  if (band.verdict === "자동승인") {
    check(n.headline === "신속심사 대상입니다", `신속 headline: ${n.headline}`);
    // 7.3% → 나머지 92.7%. 분수 병기가 붙으면 반올림이 커진다
    check(!n.precedent!.includes("건 중 1건"), "신속 precedent에 분수 병기 없음");
  }
  if (band.verdict === "담당자검토") {
    check(n.headline === "일반심사 대상입니다", `일반 headline: ${n.headline}`);
    // 21.1%는 신속(7.3%)의 3배다 — 낮은 위험이라고 말하면 본인 위험도를 잘못 알린다
    check(
      !n.precedent!.includes("위험이 낮게"),
      "일반심사 precedent가 '위험이 낮게'로 맺지 않음",
    );
    check(n.precedent!.includes("갈리는"), "일반심사 precedent가 경계 성격을 말함");
  }
}

// 맺음 문장이 트랙마다 달라야 한다 — 공유하면 남의 위험도를 말하게 된다
const tails = bands.map((b) => {
  const n = composeTrackNotice(
    { verdict: b.verdict, pdPct: 1, grade: "A", thresholdPct: 17.7 },
    bands,
  );
  return n.precedent.split(". ").pop();
});
check(new Set(tails).size === bands.length, `트랙별 맺음 문장이 서로 다름: ${tails.length}종`);

// 통계를 못 읽은 경우 — precedent만 비고 나머지는 나온다
const noBands = composeTrackNotice(
  { verdict: "자동거절", pdPct: 50, grade: "E", thresholdPct: 17.7 },
  null,
);
check(noBands.precedent === null, "bands 없으면 precedent가 null");
check(
  noBands.headline.length > 0 && noBands.body.length > 0 && noBands.measure.length > 0,
  "bands 없어도 headline·body·measure는 채워진다",
);

/*
  defaultedFactors — **브라우저로는 검증할 수 없다.**
  이 경고는 결과 카드 안에 있어서 `result`가 있어야 뜨는데, 모델 서버가 멈춰 있는 동안은
  새 제출이 결과를 못 받는다. 순수 함수라 여기서 직접 부른다.
*/
const { defaultedFactors } = await server.ssrLoadModule("/src/domain/pipeline.ts");

const FULL = {
  industryGroup: "food",
  bizAgeBand: "lt1",
  salesBand: "lt15k",
  amountBand: "lt2k",
  creditBand: "b2",
  creditScore: 820,
  salesY1Manwon: 21000,
  salesY2Manwon: 22000,
  salesY3Manwon: 23000,
  priorFundHistory: "onTime",
};

check(defaultedFactors(FULL).length === 0, "전부 채우면 기본값 요인 0개");
check(defaultedFactors(null).length === 0, "입력이 없으면 빈 배열(추측하지 않는다)");

// 신용점수를 빼면 씬파일러 판정도 함께 기본값이 된다 — 둘은 같이 움직인다(설계 §9.3 ⑬)
const noCredit = defaultedFactors({ ...FULL, creditScore: null });
check(
  noCredit.length === 2 && noCredit.includes("신용점수") && noCredit.includes("씬파일러보정"),
  `신용점수 제외 → ${noCredit.join(", ")}`,
);

// 3개년 중 하나만 빠져도 변동성은 계산 불가
const partialSales = defaultedFactors({ ...FULL, salesY3Manwon: undefined });
check(
  partialSales.length === 1 && partialSales[0] === "매출변동성",
  `3개년 중 1개 누락 → ${partialSales.join(", ")}`,
);

const noHistory = defaultedFactors({ ...FULL, priorFundHistory: undefined });
check(
  noHistory.length === 1 && noHistory[0] === "기존이력",
  `이력 미선택 → ${noHistory.join(", ")}`,
);

// 아무것도 안 채운 기본 제출 = 4개 (요약의 "8개 중 4개 반영"과 짝이 맞아야 한다)
const bare = defaultedFactors({
  industryGroup: "food",
  bizAgeBand: "lt1",
  salesBand: "lt15k",
  amountBand: "lt2k",
});
check(bare.length === 4, `선택 입력 없음 → 기본값 4개 (${bare.join(", ")})`);

// 서버가 알려주면 그쪽이 정본 — 입력에서 파생하지 않는다
check(
  defaultedFactors(FULL, ["업종"]).join() === "업종",
  "서버 보고(appliedDefaults)가 입력 파생보다 우선",
);

await server.close();
console.log(fail ? `\n=== FAIL ${fail}건 ===` : "\n=== 전부 통과 ===");
process.exit(fail ? 1 : 0);
