/**
 * 모니터링 통계 (PROJECT_DESIGN §7.2-6, 정적 집계).
 * 자동처리 비중 추이(라인) / 판정 분포 / 등급 분포 / 등급별 예측PD-실측부실률 calibration.
 * 발표평가에서 성능목표(자동처리 70%+, calibration 정합)를 시각적으로 증명한다.
 * 데이터는 stats 어댑터(stats.json)를 통해서만 접근한다.
 */
import { useEffect, useState } from "react";
import { staticStatsAdapter } from "../adapters/stats";
import type { Stats } from "../domain/stats";
import { GRADE_COLOR, VERDICT_STYLE } from "../domain/constants";
import ModeToggle from "../components/ModeToggle";
import StaffTabs from "../components/StaffTabs";

export default function StaffStats() {
  const [s, setS] = useState<Stats | null>(null);

  useEffect(() => {
    staticStatsAdapter.getStats().then(setS);
  }, []);

  function exportCsv() {
    if (!s) return;
    const lines: string[] = ["구분,항목,값"];
    lines.push(`요약,총 심사건수,${s.total}`);
    lines.push(`요약,자동처리 비율(%),${s.autoProcessRate}`);
    s.verdictDist.forEach((v) => lines.push(`판정분포,${v.verdict},${v.count}(${v.pct}%)`));
    s.gradeDist.forEach((g) => lines.push(`등급분포,${g.grade},${g.count}`));
    s.calibration.forEach((c) =>
      lines.push(`calibration,${c.grade},예측 ${c.predPd}% / 실측 ${c.actualPd}%`),
    );
    s.trend.forEach((t) => lines.push(`추이,${t.month},${t.autoRate}%`));
    const blob = new Blob(["﻿" + lines.join("\r\n")], {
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
          <h1 className="text-xl font-bold text-slate-900">모니터링 통계</h1>
          <p className="text-xs text-slate-400">
            심사 결과 전수 집계 (시연용 정적 데이터)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StaffTabs />
          <ModeToggle />
        </div>
      </header>

      {!s ? (
        <p className="text-slate-400">불러오는 중…</p>
      ) : (
        <div className="space-y-4">
          {/* KPI */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Kpi label="총 심사건수" value={s.total.toLocaleString()} />
            <Kpi
              label="자동처리 비율"
              value={`${s.autoProcessRate}%`}
              sub="목표 70% 이상"
              tone={s.autoProcessRate >= 70 ? "good" : "bad"}
            />
            <div className="flex items-center justify-end sm:col-span-1 col-span-2">
              <button
                onClick={exportCsv}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                통계 CSV 내보내기
              </button>
            </div>
          </div>

          {/* 자동처리 비중 추이 */}
          <Card title="자동처리 비중 추이 (월별)">
            <TrendChart trend={s.trend} />
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            {/* 판정 분포 */}
            <Card title="판정 분포">
              <div className="space-y-3">
                {s.verdictDist.map((v) => (
                  <div key={v.verdict} className="space-y-1">
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-700">
                        {VERDICT_STYLE[v.verdict].label}
                      </span>
                      <span className="tabular-nums text-slate-500">
                        {v.count.toLocaleString()}건 ({v.pct}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded bg-slate-100">
                      <div
                        className={`h-full rounded ${
                          VERDICT_STYLE[v.verdict].badge.split(" ")[0]
                        }`}
                        style={{ width: `${v.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {/* 등급 분포 */}
            <Card title="등급 분포">
              <GradeBars gradeDist={s.gradeDist} />
            </Card>
          </div>

          {/* calibration */}
          <Card title="등급별 예측 부도확률 vs 실측 부실률 (Calibration)">
            <Calibration points={s.calibration} />
            <p className="mt-3 text-xs text-slate-400">
              등급이 낮아질수록(A→E) 실측 부실률이 단조 증가하면 모델이 위험을 올바르게
              서열화하고 있음을 뜻합니다.
            </p>
          </Card>
        </div>
      )}
    </div>
  );
}

/* ---------- 차트 (경량 SVG/CSS, 외부 라이브러리 없음) ---------- */

function TrendChart({ trend }: { trend: Stats["trend"] }) {
  const W = 720;
  const H = 200;
  const P = 28; // padding
  const n = trend.length;
  const xs = (i: number) => P + (i / Math.max(n - 1, 1)) * (W - 2 * P);
  const ys = (v: number) => H - P - (v / 100) * (H - 2 * P);
  const points = trend.map((t, i) => `${xs(i)},${ys(t.autoRate)}`).join(" ");
  const targetY = ys(70);

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[560px]">
        {/* y축 격자 */}
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={P} y1={ys(v)} x2={W - P} y2={ys(v)} stroke="#e2e8f0" />
            <text x={4} y={ys(v) + 4} fontSize="10" fill="#94a3b8">
              {v}
            </text>
          </g>
        ))}
        {/* 목표선 70% */}
        <line
          x1={P}
          y1={targetY}
          x2={W - P}
          y2={targetY}
          stroke="#0f172a"
          strokeDasharray="4 3"
        />
        <text x={W - P - 60} y={targetY - 4} fontSize="10" fill="#0f172a">
          목표 70%
        </text>
        {/* 추이선 */}
        <polyline
          points={points}
          fill="none"
          stroke="#059669"
          strokeWidth="2"
        />
        {/* 시작/끝 라벨 */}
        <text x={P} y={H - 6} fontSize="10" fill="#94a3b8">
          {trend[0]?.month}
        </text>
        <text x={W - P} y={H - 6} fontSize="10" fill="#94a3b8" textAnchor="end">
          {trend[n - 1]?.month}
        </text>
      </svg>
    </div>
  );
}

function GradeBars({ gradeDist }: { gradeDist: Stats["gradeDist"] }) {
  const max = Math.max(...gradeDist.map((g) => g.count), 1);
  return (
    <div>
      {/* 막대 영역 — 열마다 h-full 로 확정 높이 체인 유지 (%높이 계산용) */}
      <div className="flex h-40 items-end gap-3">
        {gradeDist.map((g) => (
          <div
            key={g.grade}
            className="flex h-full flex-1 flex-col justify-end items-center gap-1"
          >
            <span className="text-[11px] tabular-nums text-slate-500">
              {g.count.toLocaleString()}
            </span>
            <div
              className={`w-full rounded-t ${GRADE_COLOR[g.grade]}`}
              style={{ height: `${(g.count / max) * 85}%` }}
            />
          </div>
        ))}
      </div>
      {/* 축 라벨 */}
      <div className="mt-1 flex gap-3">
        {gradeDist.map((g) => (
          <div
            key={g.grade}
            className="flex-1 text-center text-xs font-medium text-slate-600"
          >
            {g.grade}
          </div>
        ))}
      </div>
    </div>
  );
}

function Calibration({ points }: { points: Stats["calibration"] }) {
  const max = Math.max(...points.flatMap((p) => [p.predPd, p.actualPd]), 1);
  return (
    <div>
      <div className="flex h-48 items-end gap-4">
        {points.map((p) => (
          <div
            key={p.grade}
            className="flex h-full flex-1 items-end justify-center gap-1"
          >
            <Bar value={p.predPd} max={max} className="bg-slate-400" />
            <Bar value={p.actualPd} max={max} className="bg-indigo-500" />
          </div>
        ))}
      </div>
      {/* 축 라벨 */}
      <div className="mt-1 flex gap-4">
        {points.map((p) => (
          <div
            key={p.grade}
            className="flex-1 text-center text-xs font-medium text-slate-600"
          >
            {p.grade}
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-400" /> 예측 부도확률
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" /> 실측 부실률
        </span>
      </div>
    </div>
  );
}

function Bar({
  value,
  max,
  className,
}: {
  value: number;
  max: number;
  className: string;
}) {
  return (
    <div className="flex h-full w-4 flex-col justify-end">
      <span className="mb-0.5 text-center text-[10px] tabular-nums text-slate-400">
        {value}
      </span>
      <div
        className={`w-full rounded-t ${className}`}
        style={{ height: `${(value / max) * 85}%` }}
      />
    </div>
  );
}

function Kpi({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "good" | "bad";
}) {
  const color =
    tone === "good" ? "text-emerald-600" : tone === "bad" ? "text-rose-600" : "text-slate-900";
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${color}`}>{value}</p>
      {sub && <p className="text-xs text-slate-400">{sub}</p>}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="mb-3 text-sm font-semibold text-slate-800">{title}</h2>
      {children}
    </section>
  );
}
