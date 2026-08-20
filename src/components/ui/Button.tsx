/**
 * 공유 버튼 — `variant="primary"`(신청하기·확인 같은 핵심 CTA)만 필박스(`rounded-full`) +
 * 브랜드 색상을 쓴다. 그 외 버튼(취소, 내비게이션, 아이콘 버튼 등)은 지금 모양을 그대로
 * 두기로 했으므로 `variant="secondary"`는 기존 아웃라인 스타일을 그대로 옮긴 것뿐이다 —
 * 이 컴포넌트를 전체 버튼에 강제하지 않는다.
 */
import { forwardRef, type ButtonHTMLAttributes } from "react";

const VARIANT = {
  primary:
    "rounded-full bg-brand-700 font-semibold text-white transition hover:bg-brand-600 disabled:opacity-50",
  secondary:
    "rounded-lg border border-slate-300 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40",
} as const;

/*
  className으로 패딩을 덮어쓰지 않는다 — `py-2.5`(기본)와 호출부가 넘긴 `py-3`가 같은
  class 문자열에 함께 들어가면 어느 쪽이 이기는지 HTML 순서가 아니라 컴파일된 CSS 순서로
  정해져 예측이 어렵다(tailwind-merge를 안 쓰므로). `size` prop으로 분기해 항상 한쪽만
  렌더링되게 한다.
*/
const SIZE = { md: "px-4 py-2.5 text-sm", lg: "px-4 py-3 text-sm" } as const;

// forwardRef가 필요한 이유: ConfirmScoringModal이 열릴 때 확인 버튼에 자동 포커스를
// 준다(`confirmRef.current?.focus()`) — 일반 함수 컴포넌트는 ref를 못 받는다.
const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: keyof typeof VARIANT;
    size?: keyof typeof SIZE;
    fullWidth?: boolean;
  }
>(function Button(
  { variant = "primary", size = "md", fullWidth = false, className = "", ...props },
  ref,
) {
  return (
    <button
      {...props}
      ref={ref}
      className={`${SIZE[size]} ${VARIANT[variant]} ${fullWidth ? "w-full" : ""} ${className}`}
    />
  );
});

export default Button;
