/**
 * 통합 가드 — 주석·허용 위치 밖에 한글이 남아 있으면 실패한다.
 * (영어 화면에 한국어 UI 문자열이 새는 것을 막는다)
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(process.cwd(), "src");
const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힣]/;

const WHOLE_FILE_ALLOW = new Set([
  "src/domain/sigunguRegions.ts",
  "src/domain/modelRequest.ts",
  "src/i18n/cases.en.ts",
  "src/lib/josa.ts",
  "src/lib/format.ts",
  // 한국어 mock 결과를 만드는 한국어 템플릿(영어 템플릿도 있음) — UI 언어와 무관하게 서버 함수에서 실행
  "src/domain/mockModel.ts",
  // 생성된 데이터 표 — 키가 한국어 요인·펀드 이름(로직 키)
  "src/domain/mockModelTable.ts",
]);

/** 언어 선택기는 "한국어"를 그 언어 글자로, 제목은 두 언어를 함께 보여준다 — en 객체의 이 두 키만 허용 */
const APPLICANT_EN_ALLOWED_KEYS = /^\s*(langPickTitle|langNameKo)\s*:/;

/** 로직 값 — 화면에 그대로 보이지 않고 키·판정값·서버 전송값으로 쓰인다 */
const LOGIC_LITERALS = [
  "자동승인",
  "담당자검토",
  "자동거절",
  "양호",
  "주의",
  "위험",
  "보완점",
  "과세구분",
  "총납입대상원금",
  "승인",
  "거절",
  "임차",
  "자가",
  // 요인 이름 — 조회 키(`tr()`·factorDesc 키)이자 서버가 주는 값이라 번역하지 않는다
  "신용점수",
  "매출변동성",
  "상환부담",
  "업력",
  "업종",
  "자금유형",
  "기존이력",
  "씬파일러보정",
];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

/** 주석을 공백으로 지운다(줄 수 유지). 문자열·템플릿·정규식 리터럴 안은 건드리지 않는다. */
export function stripComments(src: string): string {
  let out = "";
  let i = 0;
  let lastSig = "";
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === "/" && n === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && n === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") out += "\n";
        i++;
      }
      i += 2;
      continue;
    }
    if (c === '"' || c === "'") {
      // JSX 텍스트의 아포스트로피 때문에 줄 끝에서 끝난다
      let j = i + 1;
      while (j < src.length && src[j] !== c && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
      out += src.slice(i, j + 1);
      i = j + 1;
      lastSig = c;
      continue;
    }
    if (c === "`") {
      let j = i + 1;
      while (j < src.length && src[j] !== "`") j += src[j] === "\\" ? 2 : 1;
      out += src.slice(i, j + 1);
      i = j + 1;
      lastSig = c;
      continue;
    }
    if (c === "/" && (lastSig === "" || "(,=:[!&|?{};".includes(lastSig)) && n !== " ") {
      // 정규식 리터럴
      let j = i + 1;
      let inClass = false;
      while (j < src.length && src[j] !== "\n") {
        if (src[j] === "\\") j += 2;
        else {
          if (src[j] === "[") inClass = true;
          else if (src[j] === "]") inClass = false;
          else if (src[j] === "/" && !inClass) break;
          j++;
        }
      }
      if (src[j] === "/") {
        out += src.slice(i, j + 1);
        i = j + 1;
        lastSig = "/";
        continue;
      }
    }
    out += c;
    if (!/\s/.test(c)) lastSig = c;
    i++;
  }
  return out;
}

function offenders(relPath: string, raw: string): string[] {
  if (WHOLE_FILE_ALLOW.has(relPath)) return [];
  const lines = stripComments(raw).split("\n");
  const isDict = /^src\/i18n\/dict\/[^/]+\.ts$/.test(relPath);
  let inKo = false;
  let inRegions = false;
  const bad: string[] = [];
  lines.forEach((line, idx) => {
    if (isDict) {
      if (/^const ko\b/.test(line)) inKo = true;
      else if (/^const en\b/.test(line)) inKo = false;
    }
    if (relPath === "src/domain/constants.ts") {
      if (/\bREGIONS\b.*=/.test(line)) inRegions = true;
    }
    const wasRegions = inRegions;
    if (inRegions && /\]/.test(line) && !/\[\s*$/.test(line.replace(/".*?"/g, ""))) inRegions = false;
    if (inRegions && /^\s*\]/.test(line)) inRegions = false;
    if (!HANGUL.test(line)) return;
    if (inKo || wasRegions) return;
    if (/\bko\s*:\s*["'`]/.test(line)) return;
    if (relPath === "src/i18n/dict/applicant.ts" && APPLICANT_EN_ALLOWED_KEYS.test(line)) return;
    let rest = line;
    for (const lit of LOGIC_LITERALS) {
      rest = rest.replace(new RegExp(`(["'\`])${lit}\\1`, "g"), "");
    }
    // 따옴표 없는 키·프로퍼티 접근(`자동승인: {`, `.track.자동승인.hint`)
    for (const lit of LOGIC_LITERALS) {
      rest = rest.replace(new RegExp(`(?:\.${lit}(?![\w가-힣])|(?<![\w가-힣."'])${lit}\s*:)`, "g"), "");
    }
    // 개발자용 설정 오류 메시지(화면에 나오지 않는다)
    if (/\[supabase\]/.test(rest)) return;
    // Hangul이 든 정규식 리터럴
    rest = rest.replace(/(^|[(,=:[!&|?{;\s])\/(?![/*])(?:[^/\n\\[]|\\.|\[[^\]\n]*\])+\/[gimsuy]*/g, (m) =>
      HANGUL.test(m) ? "" : m,
    );
    if (HANGUL.test(rest)) bad.push(`${relPath}:${idx + 1}: ${line.trim().slice(0, 100)}`);
  });
  return bad;
}

describe("no Hangul outside allowed places", () => {
  it("stripComments keeps strings and removes comments", () => {
    const s = stripComments('const a = "// 한글"; // 주석\n/* 블록\n주석 */ const b = 1;');
    expect(s).toContain('"// 한글"');
    expect(s).not.toContain("주석");
    expect(s.split("\n").length).toBe(3);
  });

  it("src has no stray Korean UI strings", () => {
    const bad: string[] = [];
    for (const file of walk(ROOT)) {
      const rel = relative(process.cwd(), file).replace(/\\/g, "/");
      bad.push(...offenders(rel, readFileSync(file, "utf8")));
    }
    expect(bad, `Hangul outside allowed places:\n${bad.join("\n")}`).toEqual([]);
  });
});
