/**
 * 사유/변수기여도 막대. 위험 증가(양수)=빨강, 감소(음수)=파랑. 영향 절대값 내림차순.
 * - 단방향(기본, 신청자용 §7.1): 왼쪽부터 채워지는 막대
 * - 양방향(bidirectional, 담당자용 §7.2): 중앙 축 기준 증가=오른쪽 / 감소=왼쪽
 */
import type { Reason } from "../domain/types";
import { pick } from "../i18n/lang";
import { resultPartsDict } from "../i18n/dict/resultParts";

interface Props {
  reasons: Reason[];
  bidirectional?: boolean;
  /** 값 뒤에 붙는 단위 표기. 담당자 화면은 CF 카드와 같은 "점"을 쓴다(§변수 기여도/CF 단위 통일). */
  unit?: string;
}

export default function ReasonBars({ reasons, bidirectional = false, unit = "%p" }: Props) {
  const t = pick(resultPartsDict).bars;
  const maxAbs = Math.max(...reasons.map((r) => Math.abs(r.impactPp)), 0.01);

  if (bidirectional) {
    return (
      <ul className="space-y-3">
        {reasons.map((r, i) => {
          const positive = r.impactPp > 0;
          const widthPct = (Math.abs(r.impactPp) / maxAbs) * 50; // 중앙 기준 최대 50%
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
                  {r.impactPp.toFixed(2)}{unit}
                </span>
              </div>
              {/* 중앙 축 기준 양방향 막대 */}
              <div className="relative h-3 w-full rounded bg-slate-100">
                <div className="absolute left-1/2 top-0 h-full w-px bg-slate-300" />
                <div
                  className={`absolute top-0 h-full ${
                    positive
                      ? "left-1/2 rounded-r bg-rose-500"
                      : "rounded-l bg-blue-500"
                  }`}
                  style={
                    positive
                      ? { width: `${widthPct}%` }
                      : { right: "50%", width: `${widthPct}%` }
                  }
                />
              </div>
            </li>
          );
        })}
        <li className="flex justify-center gap-4 pt-1 text-[11px] text-slate-400">
          <span>{t.decrease}</span>
          <span>{t.increase}</span>
        </li>
      </ul>
    );
  }

  return (
    <ul className="space-y-3">
      {reasons.map((r, i) => {
        const positive = r.impactPp > 0;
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
                {r.impactPp.toFixed(2)}{unit}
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
