/**
 * 위험등급 스펙트럼 바 (A~E). 허용 기준선 위치와 내 위치 마커를 표시한다.
 * PROJECT_DESIGN §7.1 결과 화면.
 */
import { GRADE_ORDER, type Grade } from "../domain/types";
import { GRADE_COLOR } from "../domain/constants";
import { pick } from "../i18n/lang";
import { resultPartsDict } from "../i18n/dict/resultParts";

interface Props {
  grade: Grade;
  pdPct: number;
  thresholdPct: number;
}

export default function RiskSpectrum({ grade, pdPct, thresholdPct }: Props) {
  const t = pick(resultPartsDict).spectrum;
  const myIndex = GRADE_ORDER.indexOf(grade);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>{t.low}</span>
        <span>{t.high}</span>
      </div>
      <div className="flex gap-1">
        {GRADE_ORDER.map((g, i) => (
          <div key={g} className="flex-1 flex flex-col items-center gap-1">
            <div
              className={`h-3 w-full rounded ${GRADE_COLOR[g]} ${
                i === myIndex ? "ring-2 ring-slate-900 ring-offset-1" : "opacity-40"
              }`}
            />
            <span
              className={`text-[11px] ${
                i === myIndex ? "font-bold text-slate-900" : "text-slate-400"
              }`}
            >
              {g}
            </span>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">
        {t.mine}
        <span className="font-semibold text-slate-700">{t.grade(grade)}</span>{" "}
        {t.detail(pdPct.toFixed(2), thresholdPct.toFixed(1))}
      </p>
    </div>
  );
}
