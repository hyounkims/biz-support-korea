/**
 * 공유 셀렉트 — `Input`과 같은 이유로 뽑았다. 광역/시군구/소유구분/과거이력 선택 등
 * 인라인 `<select>` 스타일이 화면마다 반복돼 있었다.
 *
 * 화살표를 직접 그린다: 브라우저 기본 화살표는 `px-3`짜리 오른쪽 여백에 딱 붙어
 * 테두리에 치우쳐 보인다는 피드백이 있었다. `appearance-none`으로 기본 화살표를 끄고
 * 배경 이미지로 그린 뒤 `pr-9`로 글자와 겹치지 않게 자리를 비운다(왼쪽 `pl-3`은 그대로).
 *
 * 화살표 SVG는 data URI라 외부 요청이 없고, `disabled`일 때는 회색으로 낮춘다.
 */
import type { SelectHTMLAttributes } from "react";

/** chevron-down. stroke 색은 slate-500 / disabled는 slate-300 */
const CHEVRON = (stroke: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l4 4 4-4"/></svg>`,
  )}")`;

export default function Select({
  className = "",
  disabled,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      disabled={disabled}
      style={{
        backgroundImage: CHEVRON(disabled ? "#cbd5e1" : "#64748b"),
        backgroundRepeat: "no-repeat",
        backgroundPosition: "right 0.75rem center",
      }}
      className={`w-full appearance-none rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-9 text-sm focus:border-slate-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400 ${className}`}
    />
  );
}
