/**
 * 운영 홈 — 검토 리스트 (설계 §7.2-3).
 *
 * **리스트에는 서버에 접수된 건만 들어간다.** 신청자가 접수하면 여기 추가되고, 모형 심사가
 * 끝나면 결과가 붙고, 담당자가 결정하면 결정 상태로 바뀐다.
 * 과거 실행 대출사례(`client_results`)는 리스트에 섞지 않고 **상세 화면의 비교군**으로만 쓴다.
 *
 * 상단 지표는 두 층으로 나눈다:
 *   ① 이 리스트의 처리 현황 (실시간, 접수분)
 *   ② 과거 실행 사례 — **전부 승인·실행된 이력**이라 판정 분포가 아니라 실행 후 실제
 *      부실률을 보여준다. 비교 기준이라는 뜻이 드러나게 별도 표기 (설계 §9.3 ⑨)
 * **역산해서 만든 수치는 쓰지 않는다**(설계 §9.3 ⑥).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getReviewList, summarize, type ReviewItem, type ReviewStage } from "../adapters/staff";
import { DECISION_LABEL } from "../adapters/applications";
import { staticStatsAdapter } from "../adapters/stats";
import type { Stats } from "../domain/stats";
import { amountBandLabel } from "../domain/bands";
import { RISK_BAND_STYLE, VERDICT_STYLE } from "../domain/constants";
import VerdictBadge from "../components/VerdictBadge";

type StageFilter = "all" | ReviewStage;

const STAGE_BADGE: Record<ReviewStage, { label: string; className: string }> = {
  scoring: { label: "심사 중", className: "bg-amber-100 text-amber-700" },
  scoreError: { label: "심사 오류", className: "bg-rose-100 text-rose-700" },
  awaitingReview: { label: "결정 대기", className: "bg-indigo-100 text-indigo-700" },
  decided: { label: "결정 완료", className: "bg-emerald-100 text-emerald-700" },
};

export default function StaffHome() {
  const navigate = useNavigate();
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState("");
  const [stage, setStage] = useState<StageFilter>("all");

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([getReviewList(), staticStatsAdapter.getStats()]).then(([list, s]) => {
      setItems(list);
      setStats(s);
      setLoading(false);
    });
  }, []);

  useEffect(load, [load]);

  const summary = useMemo(() => summarize(items), [items]);

  /** 표시값 — 모형 결과가 있으면 그 값, 없으면 신청자 입력값(설계 §9.3 ⑦: 입력값을 가리지 않는다) */
  function displayOf(i: ReviewItem) {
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
      if (stage !== "all" && i.stage !== stage) return false;
      if (!k) return true;
      const d = displayOf(i);
      return d.industry.includes(k) || d.region.includes(k) || i.lookupId.includes(k);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, keyword, stage]);

  function exportCsv() {
    const header = [
      "신청번호",
      "접수일시",
      "단계",
      "담당자 결정",
      "업종",
      "소재지",
      "금액",
      "예측PD(%)",
      "등급",
      "모형 판정",
      "값 출처",
    ];
    const rows = filtered.map((i) => {
      const d = displayOf(i);
      return [
        i.lookupId,
        i.createdAt,
        STAGE_BADGE[i.stage].label,
        i.decision ? DECISION_LABEL[i.decision] : "",
        d.industry,
        d.region,
        d.amount,
        i.result ? i.result.pdPct.toFixed(2) : "",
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
    a.download = "review-list.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <header className="mb-6 border-b border-slate-200 pb-4">
        <h1 className="text-xl font-bold text-slate-900">소상공인 금융지원 심사 운영</h1>
        <p className="text-xs text-slate-400">
          {new Date().toLocaleDateString("ko-KR")} · 심사지원부
        </p>
      </header>

      {/* ① 처리 현황 — 이 리스트(접수분) 실시간 */}
      <section>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-800">처리 현황</h2>
          <span className="text-xs text-slate-400">체험 화면에서 접수된 건 · 실시간</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Metric label="전체 접수" value={summary.total} />
          <Metric label="결정 대기" value={summary.awaitingReview} tone="info" />
          <Metric label="심사 중" value={summary.scoring} tone="warn" />
          <Metric label="결정 완료" value={summary.decided} tone="good" />
        </div>
        {summary.decided > 0 && (
          <p className="mt-2 text-xs text-slate-500">
            결정 내역 — 승인 {summary.byDecision.approved}건 · 거절{" "}
            {summary.byDecision.rejected}건 · 보류 {summary.byDecision.held}건
          </p>
        )}
      </section>

      {/* 검토 리스트 */}
      <section className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-800">
              검토 리스트 <span className="text-slate-400">({filtered.length}건)</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                {(
                  [
                    ["all", `전체 ${summary.total}`],
                    ["awaitingReview", `결정 대기 ${summary.awaitingReview}`],
                    ["scoring", `심사 중 ${summary.scoring}`],
                    ["decided", `결정 완료 ${summary.decided}`],
                  ] as [StageFilter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setStage(key)}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      stage === key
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
                onClick={load}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                새로고침
              </button>
              <button
                onClick={exportCsv}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                CSV 내보내기
              </button>
            </div>
          </div>
          <p className="mt-1.5 text-xs text-slate-400">
            신청자가 접수하면 이 리스트에 추가되고, 모형 심사가 끝나면 결과가 붙습니다.
            담당자가 결정하면 결정 완료로 바뀝니다. 과거 실행 사례는 건 상세에서 비교군으로
            보여드립니다.
          </p>
        </div>

        {loading ? (
          <p className="p-5 text-slate-400">불러오는 중…</p>
        ) : filtered.length === 0 ? (
          <p className="p-5 text-slate-400">
            {items.length === 0
              ? "아직 접수된 건이 없습니다. 신청자 화면에서 조건을 입력하고 [실제 심사 받기]를 눌러보세요."
              : "이 조건에 맞는 건이 없습니다."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">접수일시</th>
                  <th className="px-4 py-2.5 font-medium">신청번호</th>
                  <th className="px-4 py-2.5 font-medium">업종</th>
                  <th className="px-4 py-2.5 font-medium">소재지</th>
                  <th className="px-4 py-2.5 font-medium">금액</th>
                  <th className="px-4 py-2.5 text-right font-medium">예측PD</th>
                  <th className="px-4 py-2.5 font-medium">모형 판정</th>
                  <th className="px-4 py-2.5 font-medium">단계</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((i) => {
                  const d = displayOf(i);
                  const badge = STAGE_BADGE[i.stage];
                  return (
                    <tr
                      key={i.lookupId}
                      onClick={() => navigate(i.detailPath)}
                      className="cursor-pointer hover:bg-slate-50"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                        {formatDateTime(i.createdAt)}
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
                          <VerdictBadge verdict={i.result.verdict} size="sm" />
                        ) : (
                          <span className="text-slate-300">–</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                          title={i.stage === "scoreError" ? (i.errorMessage ?? "") : ""}
                        >
                          {i.decision ? DECISION_LABEL[i.decision] : badge.label}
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

      {/*
        ② 비교 기준 — 과거 실행 사례.
        **판정 분포로 표시하지 않는다.** 42,655건은 전부 승인·실행된 이력이라 판정이 나뉜 적이
        없다. 말할 수 있는 것은 실행 후 실제로 어떻게 됐는가뿐이다 (설계 §9.3 ⑨).
      */}
      <section className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-5">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-800">
            비교 기준 — 과거 실행 사례
          </h2>
          <span className="text-xs text-slate-400">
            client_results 전수 {stats?.total.toLocaleString()}건 (2023-01~)
          </span>
        </div>
        <p className="mb-3 text-xs leading-relaxed text-slate-500">
          <strong>전부 승인·실행된 건</strong>이라 판정 분포는 없습니다. 실행 후 실제로 어떻게
          됐는지가 판단 근거입니다 — 건 상세에서 검토 중인 건을 이 집단의 평균·전례 한계와
          비교해 보여드립니다.
        </p>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <MiniStat label="전체 실행" value={stats?.total} />
          <MiniStat
            label="실제 부실"
            value={stats?.actualDefault.count}
            pct={stats?.actualDefault.pct}
            tone="bad"
          />
          <MiniStat
            label="폐업"
            value={stats?.closedBusiness.count}
            pct={stats?.closedBusiness.pct}
          />
        </div>

        {/* 모형 위험구간별 실제 부실률 — 판별력의 근거 */}
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-semibold text-slate-700">
            모형 위험구간별 실제 부실률
          </h3>
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">모형 위험구간</th>
                  <th className="px-3 py-2 text-right font-medium">건수</th>
                  <th className="px-3 py-2 text-right font-medium">비중</th>
                  <th className="px-3 py-2 text-right font-medium">실제 부실률</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats?.riskBands.map((b) => (
                  <tr key={b.verdict}>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-xs font-semibold ${RISK_BAND_STYLE[b.verdict].badge}`}
                      >
                        {RISK_BAND_STYLE[b.verdict].label}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-600">
                      {b.count.toLocaleString()}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-500">
                      {b.pct}%
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-semibold tabular-nums ${RISK_BAND_STYLE[b.verdict].text}`}
                    >
                      {b.defaultPct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {stats && (
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              위험도 높음 구간(상위 {stats.riskCapture.topBandPct}%)이 전체 부실의{" "}
              <strong>{stats.riskCapture.defaultSharePct}%</strong>를 포함합니다 — 모형이 실제
              부실을 얼마나 걸러내는지가 이 표에 드러납니다.
            </p>
          )}
        </div>

        {/*
          정책 변수임을 명시한다. serving_table2.py:129-130이 목표 비중을 재현하도록 PD
          분위수로 컷을 잡으므로 항상 같은 값이 나온다 — 성능 지표가 아니다(설계 §9.3 ⑩).
        */}
        <p className="mt-4 border-t border-slate-200 pt-3 text-xs leading-relaxed tabular-nums text-slate-500">
          모형 컷 기준으로 담당자 검토 구간 밖에 놓이는 비중 {stats?.policyCutRate.toFixed(1)}%{" "}
          <span className="text-slate-400">
            — 허용 기준선을 어디에 두느냐로 정해지는 <strong>운영 정책 변수</strong>이며 모형
            성능 지표가 아닙니다. 성능 근거는 위의 부실률 판별력과 등급별 예측·실측 일치도
            (모니터링 통계)입니다.
          </span>
        </p>
      </section>
    </div>
  );
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return `${d.getMonth() + 1}. ${d.getDate()}. ${d.toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "good" | "warn" | "info";
}) {
  const color =
    tone === "good"
      ? "text-emerald-600"
      : tone === "warn"
        ? "text-amber-600"
        : tone === "info"
          ? "text-indigo-600"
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

function MiniStat({
  label,
  value,
  pct,
  tone,
}: {
  label: string;
  value?: number;
  pct?: number;
  tone?: "bad";
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
      <p className="text-xs text-slate-400">{label}</p>
      <p
        className={`mt-0.5 font-semibold tabular-nums ${
          tone === "bad" ? "text-rose-600" : "text-slate-700"
        }`}
      >
        {value?.toLocaleString() ?? "–"}
        {pct != null && <span className="ml-1 text-xs font-normal text-slate-400">{pct}%</span>}
      </p>
    </div>
  );
}
