/**
 * 운영 홈 — 통합 검토 큐 (설계 §7.2-3).
 *
 * 다루는 데이터는 두 가지뿐이다: `client_results.csv`에서 추출한 심사 결과(existing)와
 * 체험 화면에서 접수돼 서버에 저장된 신규 신청(new). 어댑터가 하나의 `QueueItem[]`으로
 * 합쳐 주므로 이 화면은 출처별 조회 분기를 갖지 않는다.
 *
 * **지표는 역산하지 않는다.** 예전에는 검토대기 큐 크기를 자동처리율로 나눠 "금일 접수"를
 * 만들어내고 승인:거절을 임의 비율로 쪼갰다. 그 값(286/184/72)은 근거가 없었고, 만들어낸
 * 승인:거절 72:28은 실제 83.7:16.3과 방향까지 달랐다. 지금은 `stats.json`의 실측 집계를 쓴다.
 */
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getUnifiedQueue, type QueueItem } from "../adapters/staff";
import { staticStatsAdapter } from "../adapters/stats";
import type { Stats } from "../domain/stats";
import { amountBandLabel } from "../domain/bands";
import { VERDICT_STYLE } from "../domain/constants";
import VerdictBadge from "../components/VerdictBadge";

type SourceFilter = "all" | "existing" | "new";

const SOURCE_LABEL: Record<QueueItem["source"], string> = {
  existing: "기존 심사",
  new: "체험 접수",
};

export default function StaffHome() {
  const navigate = useNavigate();
  const [items, setItems] = useState<QueueItem[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState("");
  const [source, setSource] = useState<SourceFilter>("all");

  useEffect(() => {
    Promise.all([getUnifiedQueue(), staticStatsAdapter.getStats()]).then(([q, s]) => {
      setItems(q);
      setStats(s);
      setLoading(false);
    });
  }, []);

  /** 표시용 값 — 결과가 있으면 결과값, 없으면 신청자 입력값 (설계 §7.2: 입력값을 가리지 않는다) */
  function displayOf(i: QueueItem) {
    if (i.result) {
      return {
        industry: i.result.industryName,
        region: i.result.region,
        amount: `${i.result.amountManwon.toLocaleString()}만원`,
        fromInput: false,
      };
    }
    const q = i.inputQuery;
    return {
      industry: q?.industryName ?? q?.industryKey ?? "-",
      region: q?.region ?? "-",
      amount:
        q?.amountManwon != null
          ? `${q.amountManwon.toLocaleString()}만원`
          : q?.amountBand
            ? amountBandLabel(q.amountBand)
            : "-",
      fromInput: true,
    };
  }

  const filtered = useMemo(() => {
    const k = keyword.trim();
    return items.filter((i) => {
      if (source !== "all" && i.source !== source) return false;
      if (!k) return true;
      const d = displayOf(i);
      return (
        d.industry.includes(k) ||
        d.region.includes(k) ||
        i.lookupId.includes(k) ||
        (i.result?.maskedName.includes(k) ?? false)
      );
    });
    // displayOf는 순수 함수라 의존성에서 제외한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, keyword, source]);

  const counts = useMemo(
    () => ({
      existing: items.filter((i) => i.source === "existing").length,
      newTotal: items.filter((i) => i.source === "new").length,
      newPending: items.filter((i) => i.source === "new" && i.status === "pending").length,
    }),
    [items],
  );

  function exportCsv() {
    const header = [
      "출처",
      "신청번호",
      "상태",
      "업종",
      "소재지",
      "금액",
      "예측PD(%)",
      "허용기준선(%)",
      "등급",
      "판정",
      "값출처",
    ];
    const rows = filtered.map((i) => {
      const d = displayOf(i);
      return [
        SOURCE_LABEL[i.source],
        i.lookupId,
        i.status,
        d.industry,
        d.region,
        d.amount,
        i.result ? i.result.pdPct.toFixed(2) : "",
        i.result ? i.result.thresholdPct.toFixed(1) : "",
        i.result?.grade ?? "",
        i.result ? VERDICT_STYLE[i.result.verdict].label : "",
        d.fromInput ? "신청자 입력값" : "모형 결과",
      ];
    });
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

  const verdictCount = (v: string) =>
    stats?.verdictDist.find((d) => d.verdict === v);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <header className="mb-6 border-b border-slate-200 pb-4">
        <h1 className="text-xl font-bold text-slate-900">소상공인 금융지원 심사 운영</h1>
        <p className="text-xs text-slate-400">
          {new Date().toLocaleDateString("ko-KR")} · 심사지원부
        </p>
      </header>

      {loading ? (
        <p className="text-slate-400">불러오는 중…</p>
      ) : (
        <>
          {/* 지표 — stats.json 실측 집계. "금일"이 아니라 누적 전체다 */}
          <section>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-800">심사 결과 누적</h2>
              <span className="text-xs text-slate-400">
                client_results 전수 {stats?.total.toLocaleString()}건 (2023-01~)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Metric label="전체 심사" value={stats?.total ?? 0} />
              <Metric
                label="승인 유력"
                value={verdictCount("자동승인")?.count ?? 0}
                pct={verdictCount("자동승인")?.pct}
                tone="good"
              />
              <Metric
                label="거절 유력"
                value={verdictCount("자동거절")?.count ?? 0}
                pct={verdictCount("자동거절")?.pct}
                tone="bad"
              />
              <Metric
                label="담당자 검토"
                value={verdictCount("담당자검토")?.count ?? 0}
                pct={verdictCount("담당자검토")?.pct}
                tone="warn"
              />
            </div>
          </section>

          {/* 판정 분리 현황 */}
          <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-semibold text-slate-800">모형 판정 분리 현황</span>
              <span className="tabular-nums text-slate-600">
                판정 명확 비율 {stats?.autoProcessRate.toFixed(1)}%{" "}
                <span className="text-xs text-slate-400">(목표 70% 이상)</span>
              </span>
            </div>
            <div className="flex h-4 w-full overflow-hidden rounded bg-slate-100">
              {stats?.verdictDist.map((d) => (
                <div
                  key={d.verdict}
                  className={
                    d.verdict === "자동승인"
                      ? "bg-emerald-500"
                      : d.verdict === "자동거절"
                        ? "bg-rose-500"
                        : "bg-amber-400"
                  }
                  style={{ width: `${d.pct}%` }}
                />
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
              {stats?.verdictDist.map((d) => (
                <span key={d.verdict} className="flex items-center gap-1.5">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      d.verdict === "자동승인"
                        ? "bg-emerald-500"
                        : d.verdict === "자동거절"
                          ? "bg-rose-500"
                          : "bg-amber-400"
                    }`}
                  />
                  {VERDICT_STYLE[d.verdict as keyof typeof VERDICT_STYLE].label} {d.pct}%
                </span>
              ))}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              모형이 승인·거절로 명확히 분리한 비중입니다. 최종 승인·거절은 담당자가 직접
              확인한 뒤 결정합니다.
            </p>
          </section>

          {/* 통합 검토 큐 */}
          <section className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-5 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-800">
                  검토 큐 <span className="text-slate-400">({filtered.length}건)</span>
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                    {(
                      [
                        ["all", `전체 ${items.length}`],
                        ["new", `체험 접수 ${counts.newTotal}`],
                        ["existing", `기존 심사 ${counts.existing}`],
                      ] as [SourceFilter, string][]
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        onClick={() => setSource(key)}
                        className={`rounded-md px-2.5 py-1 font-medium transition ${
                          source === key
                            ? "bg-white text-slate-900 shadow-sm"
                            : "text-slate-500 hover:text-slate-700"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="search"
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    placeholder="업종·소재지·신청번호 필터"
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
              {/* 모수를 숨기지 않는다 — 정적 배포라 검토 건 전부를 실을 수 없다 */}
              <p className="mt-1.5 text-xs text-slate-400">
                체험 접수 {counts.newTotal}건(심사 중 {counts.newPending}) + 기존 심사{" "}
                {counts.existing}건. 기존 심사는 담당자 검토{" "}
                {(verdictCount("담당자검토")?.count ?? 0).toLocaleString()}건 중 기준선 근접{" "}
                {counts.existing}건만 담고 있습니다.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">출처</th>
                    <th className="px-4 py-2.5 font-medium">신청번호</th>
                    <th className="px-4 py-2.5 font-medium">업종</th>
                    <th className="px-4 py-2.5 font-medium">소재지</th>
                    <th className="px-4 py-2.5 font-medium">금액</th>
                    <th className="px-4 py-2.5 text-right font-medium">예측PD</th>
                    <th className="px-4 py-2.5 font-medium">등급</th>
                    <th className="px-4 py-2.5 font-medium">상태</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((i) => {
                    const d = displayOf(i);
                    return (
                      <tr
                        key={`${i.source}-${i.lookupId}`}
                        onClick={() => navigate(i.detailPath)}
                        className="cursor-pointer hover:bg-slate-50"
                      >
                        <td className="px-4 py-3">
                          <span
                            className={`rounded px-1.5 py-0.5 text-xs font-medium ${
                              i.source === "new"
                                ? "bg-indigo-100 text-indigo-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {SOURCE_LABEL[i.source]}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500">
                          {i.lookupId}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {d.industry}
                          {d.fromInput && (
                            <span className="ml-1 text-xs text-slate-400">(입력값)</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{d.region}</td>
                        <td className="px-4 py-3 tabular-nums text-slate-700">{d.amount}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                          {i.result ? `${i.result.pdPct.toFixed(2)}%` : "–"}
                        </td>
                        <td className="px-4 py-3">
                          {i.result ? (
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                              {i.result.grade}
                            </span>
                          ) : (
                            <span className="text-slate-300">–</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {i.result ? (
                            <VerdictBadge verdict={i.result.verdict} size="sm" />
                          ) : (
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                i.status === "error"
                                  ? "bg-rose-100 text-rose-700"
                                  : "bg-amber-100 text-amber-700"
                              }`}
                              title={i.errorMessage ?? "모델 계산 대기 중"}
                            >
                              {i.status === "error" ? "오류" : "심사중"}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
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
  pct,
  tone,
}: {
  label: string;
  value: number;
  pct?: number;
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
      {pct != null && <p className="text-xs tabular-nums text-slate-400">{pct}%</p>}
    </div>
  );
}
