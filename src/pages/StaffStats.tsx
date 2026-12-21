/**
 * 모니터링 통계 (담당자, 설계 §7.2-6).
 *
 * 내용은 `components/ModelPerformance.tsx`에 있고 **신청자 결과 화면의 "모형 성능" 탭과
 * 공유한다.** 같은 컴포넌트를 쓰므로 두 화면의 수치가 갈라질 수 없다 — 담당자에게 보이는
 * 부실률과 신청자에게 보이는 부실률이 달라지면 어느 쪽도 믿을 수 없게 된다.
 *
 * 이 파일에 남는 것은 담당자 화면의 껍데기(제목·CSV 내보내기)뿐이다.
 */
import { useEffect, useState } from "react";
import { staticStatsAdapter } from "../adapters/stats";
import type { Stats } from "../domain/stats";
import ModelPerformance, { buildStatsCsv } from "../components/ModelPerformance";
import { pick } from "../i18n/lang";
import { staffDict } from "../i18n/dict/staff";

export default function StaffStats() {
  const t = pick(staffDict);
  const [s, setS] = useState<Stats | null>(null);

  useEffect(() => {
    staticStatsAdapter.getStats().then(setS);
  }, []);

  function exportCsv() {
    if (!s) return;
    // UTF-8 BOM — Excel 한글 깨짐 방지
    const blob = new Blob(["﻿" + buildStatsCsv(s)], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "monitoring-stats.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t.statsTitle}</h1>
          <p className="text-xs text-slate-400">
            {t.statsSub(s ? t.statsCountUnit(s.total.toLocaleString()) : "")}
          </p>
        </div>
      </header>

      {!s ? (
        <p className="text-slate-400">{t.loading}</p>
      ) : (
        <ModelPerformance s={s} onExportCsv={exportCsv} />
      )}
    </div>
  );
}
