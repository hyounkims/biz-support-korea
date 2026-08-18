/**
 * 조사 선택 — "개업일자은(는)" 같은 표기를 없앤다.
 *
 * 항목 이름을 문장에 끼워 넣는 자리가 여러 곳이라(입력 오류 메시지, 근사값 안내,
 * 기본값 고지) 그때마다 "은(는)"으로 쓰면 읽기가 걸린다. 이름 문자열을 우리가 이미
 * 가지고 있으니 받침을 보고 고르면 된다.
 *
 * 숫자로 끝나는 경우도 처리한다 — 금액·건수가 문장 끝에 오는 자리가 있고,
 * 한국어로 읽을 때의 받침이 자리마다 다르다(1=일 받침 ㄹ, 2=이 받침 없음).
 */

/** 숫자를 한국어로 읽었을 때 받침이 있는가 */
const DIGIT_HAS_FINAL: Record<string, boolean> = {
  "0": true, // 영
  "1": true, // 일
  "2": false, // 이
  "3": true, // 삼
  "4": false, // 사
  "5": false, // 오
  "6": true, // 육
  "7": true, // 칠
  "8": true, // 팔
  "9": false, // 구
};

/** 마지막 글자에 받침이 있는가. 판단할 수 없으면 null */
export function hasFinalConsonant(word: string): boolean | null {
  const t = word.trim();
  if (t === "") return null;
  const ch = t[t.length - 1];

  if (ch in DIGIT_HAS_FINAL) return DIGIT_HAS_FINAL[ch];

  const code = ch.charCodeAt(0);
  // 완성형 한글 음절 영역
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;

  // 한글·숫자가 아니면(영문·기호) 판단하지 않는다
  return null;
}

/**
 * 이름 + 조사. 받침을 판단할 수 없으면 **양쪽 표기로 폴백**한다 —
 * 영문 항목명이 들어올 때 아무 조사나 붙이면 틀린 쪽이 나온다.
 */
export function withJosa(word: string, withFinal: string, withoutFinal: string): string {
  const f = hasFinalConsonant(word);
  if (f === null) return `${word}${withFinal}(${withoutFinal})`;
  return `${word}${f ? withFinal : withoutFinal}`;
}

/** ~은/는 */
export const eunNeun = (w: string) => withJosa(w, "은", "는");
/** ~을/를 */
export const eulReul = (w: string) => withJosa(w, "을", "를");
/** ~이/가 */
export const iGa = (w: string) => withJosa(w, "이", "가");
