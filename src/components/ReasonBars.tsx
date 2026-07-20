/**
 * 사유 Top3 막대. 위험 증가(양수)=빨강, 감소(음수)=파랑. 영향 절대값 내림차순.
 * PROJECT_DESIGN §7.1 결과 화면 / §7.2 건 상세 변수기여도.
 */
import type { Reason } from "../domain/types";

interface Props {
  reasons: Reason[];
}

export default function ReasonBars({ reasons }: Props) {
  const maxAbs = Math.max(...reasons.map((r) => Math.abs(r.impactPp)), 0.01);

  return (
    <ul className="space-y-3">
      {reasons.map((r, i) => {
        const positive = r.impactPp > 0; // 위험 증가
        const widthPct = (Math.abs(r.impactPp) / maxAbs) * 100;
        return (
          <li key={i} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="text-slate-700">{r.text}</span>
              <span
                className={`shrink-0 font-semibold tabular-nums ${
                  positive ? "text-rose-600" : "text-blue-600"
                }`}
              >
                {positive ? "+" : ""}
                {r.impactPp.toFixed(2)}%p
              </span>
            </div>
            <div className="h-2 w-full rounded bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded ${positive ? "bg-rose-500" : "bg-blue-500"}`}
                style={{ width: `${widthPct}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
