/**
 * 운영 홈 — 검토 큐 (PROJECT_DESIGN §7.2-3).
 * 상단바 → 지표 카드 4개 → 처리 현황 3색 스택 바 + 범례 → 검토 큐 테이블(필터·CSV export).
 * 시연용 정적 데이터.
 */
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AUTO_PROCESS_RATE, staticStaffAdapter } from "../adapters/staff";
import type { CaseResult } from "../domain/types";
import ModeToggle from "../components/ModeToggle";
import StaffTabs from "../components/StaffTabs";
import { surnameOnly } from "../lib/mask";

export default function StaffHome() {
  const navigate = useNavigate();
  const [queue, setQueue] = useState<CaseResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState("");

  useEffect(() => {
    staticStaffAdapter.getReviewQueue().then((q) => {
      setQueue(q);
      setLoading(false);
    });
  }, []);

  // 시연용 일일 집계: 검토대기 = 큐 크기, 자동처리율로 전체/승인/거절 역산
  const metrics = useMemo(() => {
    const waiting = queue.length;
    const total = waiting > 0 ? Math.round(waiting / (1 - AUTO_PROCESS_RATE)) : 0;
    const autoProcessed = total - waiting;
    const autoApproved = Math.round(autoProcessed * 0.72);
    const autoRejected = autoProcessed - autoApproved;
    const ratio = total > 0 ? autoProcessed / total : 0;
    return { total, waiting, autoApproved, autoRejected, ratio };
  }, [queue]);

  const filtered = useMemo(() => {
    const k = keyword.trim();
    if (!k) return queue;
    return queue.filter(
      (c) =>
        c.industryName.includes(k) ||
        c.lookupId.includes(k) ||
        c.maskedName.includes(k),
    );
  }, [queue, keyword]);

  function exportCsv() {
    const header = [
      "신청번호",
      "신청자",
      "업종",
      "신청금액(만원)",
      "예측PD(%)",
      "허용기준선(%)",
      "등급",
      "판정",
    ];
    const rows = filtered.map((c) => [
      c.lookupId,
      c.maskedName,
      c.industryName,
      c.amountManwon,
      c.pdPct.toFixed(2),
      c.thresholdPct.toFixed(1),
      c.grade,
      c.verdict,
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\r\n");
    // UTF-8 BOM — Excel 한글 깨짐 방지
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "review-queue.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      {/* 상단바 */}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            소상공인 금융지원 심사 운영
          </h1>
          <p className="text-xs text-slate-400">
            2026-07-20 · 심사지원부 · 담당자 홍길동 (시연용 표기)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StaffTabs />
          <ModeToggle />
        </div>
      </header>

      {loading ? (
        <p className="text-slate-400">불러오는 중…</p>
      ) : (
        <>
          {/* 지표 카드 */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Metric label="금일 접수" value={metrics.total} />
            <Metric label="승인 유력" value={metrics.autoApproved} tone="good" />
            <Metric label="거절 유력" value={metrics.autoRejected} tone="bad" />
            <Metric label="검토 대기" value={metrics.waiting} tone="warn" />
          </div>

          {/* 자동심사 처리 현황 — 3색 스택 바 + 범례 */}
          <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="font-semibold text-slate-800">자동심사 처리 현황</span>
              <span className="tabular-nums text-slate-600">
                자동처리 비율 {(metrics.ratio * 100).toFixed(1)}%{" "}
                <span className="text-xs text-slate-400">(목표 70% 이상)</span>
              </span>
            </div>
            <div className="flex h-4 w-full overflow-hidden rounded bg-slate-100">
              <Seg value={metrics.autoApproved} total={metrics.total} className="bg-emerald-500" />
              <Seg value={metrics.autoRejected} total={metrics.total} className="bg-rose-500" />
              <Seg value={metrics.waiting} total={metrics.total} className="bg-amber-400" />
            </div>
            <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
              <Legend color="bg-emerald-500" label="승인 유력" value={metrics.autoApproved} total={metrics.total} />
              <Legend color="bg-rose-500" label="거절 유력" value={metrics.autoRejected} total={metrics.total} />
              <Legend color="bg-amber-400" label="검토 대기" value={metrics.waiting} total={metrics.total} />
            </div>
            <p className="mt-2 text-xs text-slate-400">
              시연용 집계 — 검토대기 큐 규모와 근사 스코어링 자동처리율(89.5%)로 산출
            </p>
          </section>

          {/* 검토 대기 큐 테이블 */}
          <section className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
              <h2 className="text-sm font-semibold text-slate-800">
                검토 대기 큐{" "}
                <span className="text-slate-400">
                  ({filtered.length}건, 기준선 근접순)
                </span>
              </h2>
              <div className="flex items-center gap-2">
                <input
                  type="search"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="업종·신청번호·신청자 필터"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-slate-500 focus:outline-none"
                />
                <button
                  onClick={exportCsv}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  CSV 내보내기
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">신청번호</th>
                    <th className="px-4 py-2.5 font-medium">신청자</th>
                    <th className="px-4 py-2.5 font-medium">업종</th>
                    <th className="px-4 py-2.5 font-medium">금액</th>
                    <th className="px-4 py-2.5 text-right font-medium">예측PD</th>
                    <th className="px-4 py-2.5 font-medium">등급</th>
                    <th className="px-4 py-2.5 font-medium">상태</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((c) => (
                    <tr
                      key={c.lookupId}
                      onClick={() => navigate(`/staff/${c.lookupId}`)}
                      className="cursor-pointer hover:bg-slate-50"
                    >
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">
                        {c.lookupId}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{surnameOnly(c.maskedName)}</td>
                      <td className="px-4 py-3 text-slate-700">{c.industryName}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-700">
                        {c.amountManwon.toLocaleString()}만원
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                        {c.pdPct.toFixed(2)}%
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                          {c.grade}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                          검토 대기
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "good" | "bad" | "warn";
}) {
  const color =
    tone === "good"
      ? "text-emerald-600"
      : tone === "bad"
        ? "text-rose-600"
        : tone === "warn"
          ? "text-amber-600"
          : "text-slate-900";
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${color}`}>
        {value.toLocaleString()}
      </p>
    </div>
  );
}

function Seg({
  value,
  total,
  className,
}: {
  value: number;
  total: number;
  className: string;
}) {
  const pct = total > 0 ? (value / total) * 100 : 0;
  return <div className={`h-full ${className}`} style={{ width: `${pct}%` }} />;
}

function Legend({
  color,
  label,
  value,
  total,
}: {
  color: string;
  label: string;
  value: number;
  total: number;
}) {
  const pct = total > 0 ? (value / total) * 100 : 0;
  return (
    <span className="flex items-center gap-1.5">
      <span className={`h-2.5 w-2.5 rounded-full ${color}`} />
      {label} {pct.toFixed(1)}%
    </span>
  );
}
