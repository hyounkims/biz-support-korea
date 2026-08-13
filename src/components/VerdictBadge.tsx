/**
 * 판정 배지 — 호버 시 "사람이 직접 심사한다"는 툴팁을 띄운다.
 *
 * 배지가 뜨는 자리(신청자 결과, 대표 사례 카드, 담당자 큐·상세)마다 문구가 갈라지지 않게
 * 한 컴포넌트로 모았다. 라벨은 `VERDICT_STYLE.label`("승인 유력" 등)을 쓴다 —
 * "자동승인"이라는 표현을 쓰지 않는 이유는 constants.ts 주석 참조.
 *
 * 툴팁은 네이티브 `title`이 아니라 커스텀 구현이다(즉시 표시 + 모바일에서 탭으로도 보이게
 * `focus`를 함께 받는다).
 */
import type { Verdict } from "../domain/types";
import { HUMAN_REVIEW_TOOLTIP, VERDICT_STYLE } from "../domain/constants";

export default function VerdictBadge({
  verdict,
  size = "md",
  showHint = false,
}: {
  verdict: Verdict;
  size?: "sm" | "md";
  /** 판정별 부가 설명(hint)까지 툴팁에 함께 넣을지 */
  showHint?: boolean;
}) {
  const v = VERDICT_STYLE[verdict];
  const pad = size === "sm" ? "px-2 py-0.5 text-xs" : "px-3 py-1 text-sm";

  return (
    <span className="group relative inline-flex">
      <span
        tabIndex={0}
        className={`cursor-help rounded-full font-bold ${pad} ${v.badge} focus:outline-none focus:ring-2 focus:ring-slate-400`}
      >
        {v.label}
      </span>
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-0 z-30 mb-1.5 w-64 rounded-md bg-slate-900 px-3 py-2 text-left text-xs font-normal leading-relaxed text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {HUMAN_REVIEW_TOOLTIP}
        {showHint && <span className="mt-1.5 block text-slate-300">{v.hint}</span>}
      </span>
    </span>
  );
}
