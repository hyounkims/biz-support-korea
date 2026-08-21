/**
 * 공유 텍스트 인풋 — 지금까지 화면마다(특히 `ApplyDetails.tsx` 8곳 이상) 손으로 반복해 온
 * `w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-500
 * focus:outline-none` 문자열을 한 곳으로 모았다. 테마(색상·모서리)를 다시 바꿀 때 이
 * 컴포넌트 하나만 고치면 되게 하려는 목적이라, **동작은 기존 인라인 input과 동일하게** 뒀다.
 */
// `ComponentPropsWithRef`를 쓰는 이유: React 19에서 `ref`는 함수 컴포넌트의 평범한 prop이라
// `{...props}`로 그대로 전달되지만, `InputHTMLAttributes`에는 `ref` 타입이 없어 호출부가
// 타입 에러를 낸다. 캐럿을 직접 조작하는 `NumericInput`이 ref를 필요로 한다.
import type { ComponentPropsWithRef } from "react";

export default function Input({
  numeric = false,
  className = "",
  ...props
}: ComponentPropsWithRef<"input"> & {
  /** 금액·개수처럼 우측 정렬이 자연스러운 값 — `principalWon`/`salesY1Won` 등에 쓴다 */
  numeric?: boolean;
}) {
  return (
    <input
      {...props}
      className={`w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400 ${numeric ? "text-right" : ""} ${className}`}
    />
  );
}
