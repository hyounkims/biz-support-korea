/**
 * 숫자 전용 입력 — 숫자만 받고, 필요하면 천 단위 콤마로 끊어 보여준다.
 *
 * ## 왜 별도 컴포넌트인가 — 캐럿(커서) 때문이다
 *
 * "상태에는 숫자만, 화면에는 콤마"를 순진하게 구현하면(`value={group(digits)}` +
 * `onChange={strip}`) **문자열 중간을 편집할 때마다 캐럿이 맨 끝으로 튄다.** 콤마 위치가
 * 바뀌면 리렌더된 문자열이 DOM의 현재 값과 달라지고, React가 controlled input의
 * `node.value`에 새 문자열을 대입하는데 그 대입이 캐럿을 끝으로 옮기기 때문이다.
 *
 * 그러면 `85,000,000`의 앞자리를 고치려던 사용자가 엉뚱한 자리에 숫자를 넣게 된다 —
 * 자릿수를 눈으로 세지 않게 하려고 콤마를 넣었는데 오히려 오입력을 만드는 셈이다.
 *
 * 그래서 **캐럿 앞의 "숫자 개수"를 기준으로 위치를 복원한다.** 콤마는 세지 않으므로
 * 재포맷으로 콤마가 늘거나 줄어도 사용자가 보던 자리가 유지된다.
 */
import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";
import Input from "./Input";

/** 천 단위 콤마. **표시용**이며 상태에는 숫자만 담는다 */
export function groupDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** 포맷된 문자열에서 "앞쪽 숫자 n개"가 끝나는 인덱스 */
function indexAfterDigits(formatted: string, n: number): number {
  if (n <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (formatted[i] >= "0" && formatted[i] <= "9") {
      seen += 1;
      if (seen === n) return i + 1;
    }
  }
  return formatted.length;
}

export default function NumericInput({
  value,
  onValueChange,
  grouped = false,
  ...props
}: Omit<ComponentPropsWithoutRef<"input">, "value" | "onChange"> & {
  /** 숫자만 담긴 상태값(콤마 없음) */
  value: string;
  /** 숫자만 돌려준다 — 폼 상태는 계속 숫자 문자열이다 */
  onValueChange: (digits: string) => void;
  /** 천 단위 콤마 표시 — 금액·매출처럼 자릿수가 큰 칸에만 */
  grouped?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  /** 이번 입력 뒤 복원할 캐럿 위치를 "숫자 개수"로 담아 둔다 */
  const caretDigits = useRef<number | null>(null);

  const digits = value.replace(/\D/g, "");
  const shown = grouped ? groupDigits(digits) : digits;

  // 렌더로 DOM 값이 확정된 뒤(=React가 캐럿을 끝으로 옮긴 뒤) 되돌린다.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || caretDigits.current == null) return;
    const pos = indexAfterDigits(el.value, caretDigits.current);
    el.setSelectionRange(pos, pos);
    caretDigits.current = null;
  });

  return (
    <Input
      {...props}
      ref={ref}
      value={shown}
      inputMode="numeric"
      numeric
      onChange={(e) => {
        const el = e.currentTarget;
        const caret = el.selectionStart ?? el.value.length;
        caretDigits.current = el.value.slice(0, caret).replace(/\D/g, "").length;
        onValueChange(el.value.replace(/\D/g, ""));
      }}
    />
  );
}
