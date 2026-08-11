/**
 * 신규 신청 큐 — 사용자가 체험 화면에서 직접 접수한 신청 목록 (L2, new_applications).
 * 검토 큐(정적 staff-demo.json)와 달리 실시간으로 쌓이는 동적 데이터다.
 * 데이터는 applications 어댑터를 통해서만 접근한다 (직접 fetch 금지).
 */
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getApplicationQueue, type ApplicationRow } from "../adapters/applications";
import { VERDICT_STYLE } from "../domain/constants";
import ModeToggle from "../components/ModeToggle";
import StaffTabs from "../components/StaffTabs";

export default function StaffNewApplications() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<ApplicationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [keyword, setKeyword] = useState("");

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const data = await getApplicationQueue();
      setRows(data);
    } catch {
      setError("신규 신청 목록을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const k = keyword.trim();
    if (!k) return rows;
    return rows.filter(
      (r) =>
        (r.result?.industryName.includes(k) ?? false) ||
        (r.result?.region.includes(k) ?? false) ||
        r.lookupId.includes(k),
    );
  }, [rows, keyword]);

  const verdictCounts = useMemo(() => {
    const c = { 자동승인: 0, 담당자검토: 0, 자동거절: 0, 심사중: 0 };
    for (const r of rows) {
      if (r.result) c[r.result.verdict]++;
      else c.심사중++;
    }
    return c;
  }, [rows]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      {/* 상단바 */}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">신규 신청 큐</h1>
          <p className="text-xs text-slate-400">
            체험 화면에서 접수된 신청 · 모델 서버 비동기 심사(미가용 시 버킷 대표값 폴백)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StaffTabs />
          <ModeToggle />
        </div>
      </header>

      {/* 지표 카드 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Metric label="총 접수" value={rows.length} />
        <Metric label="심사 중" value={verdictCounts.심사중} tone="warn" />
        <Metric label="자동 승인" value={verdictCounts.자동승인} tone="good" />
        <Metric label="담당자 검토" value={verdictCounts.담당자검토} tone="warn" />
        <Metric label="자동 거절" value={verdictCounts.자동거절} tone="bad" />
      </div>

      {/* 목록 */}
      <section className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
          <h2 className="text-sm font-semibold text-slate-800">
            접수 목록{" "}
            <span className="text-slate-400">({filtered.length}건, 최신순)</span>
          </h2>
          <div className="flex items-center gap-2">
            <input
              type="search"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="업종·소재지·조회번호 필터"
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-slate-500 focus:outline-none"
            />
            <button
              onClick={load}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              새로고침
            </button>
          </div>
        </div>

        {loading ? (
          <p className="p-5 text-slate-400">불러오는 중…</p>
        ) : error ? (
          <p className="p-5 text-rose-600">{error}</p>
        ) : filtered.length === 0 ? (
          <p className="p-5 text-slate-400">
            아직 접수된 신규 신청이 없습니다. 체험 화면에서 [이 조건으로 신규 신청]을
            눌러보세요.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">접수일시</th>
                  <th className="px-4 py-2.5 font-medium">조회번호</th>
                  <th className="px-4 py-2.5 font-medium">업종</th>
                  <th className="px-4 py-2.5 font-medium">소재지</th>
                  <th className="px-4 py-2.5 font-medium">금액</th>
                  <th className="px-4 py-2.5 text-right font-medium">예측PD</th>
                  <th className="px-4 py-2.5 font-medium">등급</th>
                  <th className="px-4 py-2.5 font-medium">판정</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r) => {
                  if (r.status !== "done" || !r.result) {
                    return (
                      <tr
                        key={r.lookupId}
                        onClick={() => navigate(`/staff/new/${r.lookupId}`)}
                        className="cursor-pointer hover:bg-slate-50"
                      >
                        <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500">
                          {formatDateTime(r.createdAt)}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500">
                          {r.lookupId}
                        </td>
                        <td className="px-4 py-3 text-slate-500" colSpan={4}>
                          {r.status === "error"
                            ? r.errorMessage ?? "심사 중 오류가 발생했습니다."
                            : "모델 계산 대기 중…"}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              r.status === "error"
                                ? "bg-rose-100 text-rose-700"
                                : "bg-amber-100 text-amber-700"
                            }`}
                          >
                            {r.status === "error" ? "오류" : "심사중"}
                          </span>
                        </td>
                      </tr>
                    );
                  }
                  const v = VERDICT_STYLE[r.result.verdict];
                  return (
                    <tr
                      key={r.lookupId}
                      onClick={() => navigate(`/staff/new/${r.lookupId}`)}
                      className="cursor-pointer hover:bg-slate-50"
                    >
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500">
                        {formatDateTime(r.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">
                        {r.lookupId}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {r.result.industryName}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{r.result.region}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-700">
                        {r.result.amountManwon.toLocaleString()}만원
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                        {r.result.pdPct.toFixed(2)}%
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                          {r.result.grade}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${v.badge}`}
                        >
                          {v.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("ko-KR", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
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
