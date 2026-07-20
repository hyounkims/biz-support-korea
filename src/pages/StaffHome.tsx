/**
 * 운영 홈 — 검토 큐 (PROJECT_DESIGN §7.2-3).
 * 지표 카드 / 자동처리 비율 바(목표 70%+) / 검토 대기 큐 테이블(기준선 근접순).
 * 시연용 정적 데이터.
 */
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AUTO_PROCESS_RATE, staticStaffAdapter } from "../adapters/staff";
import type { CaseResult } from "../domain/types";

export default function StaffHome() {
  const navigate = useNavigate();
  const [queue, setQueue] = useState<CaseResult[]>([]);
  const [loading, setLoading] = useState(true);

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

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900">운영 홈 · 검토 큐</h1>
        <button
          onClick={() => navigate("/")}
          className="text-sm text-slate-400 hover:text-slate-600"
        >
          체험 화면으로
        </button>
      </div>

      {loading ? (
        <p className="text-slate-400">불러오는 중…</p>
      ) : (
        <>
          {/* 지표 카드 */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Metric label="금일 접수" value={metrics.total} />
            <Metric label="자동 승인" value={metrics.autoApproved} tone="good" />
            <Metric label="자동 거절" value={metrics.autoRejected} tone="bad" />
            <Metric label="검토 대기" value={metrics.waiting} tone="warn" />
          </div>

          {/* 자동처리 비율 바 */}
          <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="font-semibold text-slate-800">자동처리 비율</span>
              <span className="tabular-nums text-slate-600">
                {(metrics.ratio * 100).toFixed(1)}%{" "}
                <span className="text-xs text-slate-400">(목표 70%+)</span>
              </span>
            </div>
            <div className="relative h-3 w-full overflow-hidden rounded bg-slate-100">
              <div
                className="h-full rounded bg-emerald-500"
                style={{ width: `${metrics.ratio * 100}%` }}
              />
              {/* 목표선 70% */}
              <div
                className="absolute top-0 h-full w-0.5 bg-slate-900"
                style={{ left: "70%" }}
                title="목표 70%"
              />
            </div>
            <p className="mt-2 text-xs text-slate-400">
              시연용 집계 — 검토대기 큐 규모와 근사 스코어링 자동처리율(89.5%)로 산출
            </p>
          </section>

          {/* 검토 대기 큐 테이블 */}
          <section className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-5 py-3">
              <h2 className="text-sm font-semibold text-slate-800">
                검토 대기 큐{" "}
                <span className="text-slate-400">({queue.length}건, 기준선 근접순)</span>
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">조회번호</th>
                    <th className="px-4 py-2.5 font-medium">업종</th>
                    <th className="px-4 py-2.5 font-medium">신청금액</th>
                    <th className="px-4 py-2.5 font-medium">등급</th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      위험도 / 기준선
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {queue.map((c) => (
                    <tr
                      key={c.lookupId}
                      onClick={() => navigate(`/staff/${c.lookupId}`)}
                      className="cursor-pointer hover:bg-slate-50"
                    >
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">
                        {c.lookupId}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{c.industryName}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-700">
                        {c.amountManwon.toLocaleString()}만원
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">
                          {c.grade}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                        {c.pdPct.toFixed(2)}% / {c.thresholdPct.toFixed(1)}%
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
