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
  }
}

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

await server.close();
console.log(fail ? `\n=== FAIL ${fail}건 ===` : "\n=== 전부 통과 ===");
process.exit(fail ? 1 : 0);
