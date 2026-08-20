/**
 * 공유 셀렉트 — `Input`과 같은 이유로 뽑았다. 광역/시군구/소유구분/과거이력 선택 등
 * 인라인 `<select>` 스타일이 화면마다 반복돼 있었다.
 */
import type { SelectHTMLAttributes } from "react";

export default function Select({
  className = "",
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400 ${className}`}
    />
  );
}
