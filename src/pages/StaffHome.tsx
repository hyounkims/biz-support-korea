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
import { DECISION_LABEL, STALE_PENDING_MINUTES } from "../adapters/applications";
import { staticStatsAdapter } from "../adapters/stats";
import type { Stats } from "../domain/stats";
import type { Verdict } from "../domain/types";
import { amountBandLabel } from "../domain/bands";
import { DECISION_STYLE, pastTrackQualifier, REVIEW_TRACK_STYLE } from "../domain/constants";
import TrackBadge from "../components/TrackBadge";
import { InfoTip } from "../components/ui/Tooltip";
import ModelModeBadge from "../components/ModelModeBadge";
import { pick } from "../i18n/lang";
import { tr } from "../i18n/glossary";
import { staffDict } from "../i18n/dict/staff";

type StageFilter = "all" | ReviewStage;
/** 트랙 필터 — 트랙을 도입한 목적이 "인력을 정밀심사에 집중"이라 골라 볼 수 있어야 한다 */
type TrackFilter = "all" | Verdict;

const STAGE_BADGE: Record<ReviewStage, { label: string; className: string }> = {
  scoring: {
    get label() {
      return pick(staffDict).stageScoring;
    },
    className: "bg-amber-100 text-amber-700",
  },
  // 기다리면 되는 건("심사 중")과 색을 다르게 준다 — 같은 배지였을 때 3.4일 된 건이
  // 방금 접수한 건과 구분되지 않았다
  stalled: {
    get label() {
      return pick(staffDict).stageStalled;
    },
    className: "bg-orange-200 text-orange-900",
  },
  scoreError: {
    get label() {
      return pick(staffDict).stageScoreError;
    },
    className: "bg-rose-100 text-rose-700",
  },
  awaitingReview: {
    get label() {
      return pick(staffDict).stageAwaitingReview;
    },
    className: "bg-indigo-100 text-indigo-700",
  },
  decided: {
    get label() {
      return pick(staffDict).stageDecided;
    },
    className: "bg-emerald-100 text-emerald-700",
  },
};

export default function StaffHome() {
  const t = pick(staffDict);
  const navigate = useNavigate();
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState("");
  const [stage, setStage] = useState<StageFilter>("all");
  const [track, setTrack] = useState<TrackFilter>("all");
  const [page, setPage] = useState(1);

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
        industry: tr(i.result.industryName),
        region: tr(i.result.region),
        amount: t.amountManwon(i.result.amountManwon),
        fromInput: false,
      };
    }
    const q = i.inputQuery;
    return {
      industry: tr(q?.industryName ?? q?.industryKey ?? "-"),
      region: tr(q?.region ?? "-"),
      amount:
        q?.amountManwon != null
          ? t.amountManwon(q.amountManwon)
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
      // 결과가 없는 건은 트랙이 없다 — 트랙을 고르면 자연히 빠진다
      if (track !== "all" && i.result?.verdict !== track) return false;
      if (!k) return true;
      const d = displayOf(i);
      return d.industry.includes(k) || d.region.includes(k) || i.lookupId.includes(k);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, keyword, stage, track]);

  // 필터가 바뀌면 1페이지로 되돌린다 — 안 그러면 이전 필터의 뒷페이지에 그대로 머물러
  // "이 조건에 맞는 건이 없습니다"로 보일 수 있다(실제로는 앞쪽에 있는데).
  useEffect(() => {
    setPage(1);
  }, [keyword, stage, track]);

  const PAGE_SIZE = 50;
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  /**
   * 트랙별 건수 — **리스트 실측**이다. stats.json의 과거 비중(74.9/10.5/14.6%)이 아니다.
   * 두 수치를 섞으면 "지금 접수분의 트랙 분포"와 "과거 이력의 구간 비중"이 뒤엉킨다.
   */
  const trackCounts = useMemo(() => {
    const m = new Map<Verdict, number>();
    for (const i of items) {
      if (i.result) m.set(i.result.verdict, (m.get(i.result.verdict) ?? 0) + 1);
    }
    return m;
  }, [items]);

  function exportCsv() {
    const header = t.csvHeader;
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
        i.result ? REVIEW_TRACK_STYLE[i.result.verdict].newLabel : "",
        d.fromInput ? t.csvFromInput : t.csvFromModel,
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

  /**
   * 신속·정밀 비중은 `riskBands`에서 읽는다 — 하드코딩하거나 policyCutRate에서 역산하지
   * 않는다(설계 §9.3 ⑥). 통계를 못 읽었으면 "–"로 두고 만들어내지 않는다.
   */
  const pctOf = (verdict: Verdict) => {
    const b = stats?.riskBands.find((x) => x.verdict === verdict);
    return b ? `${b.pct}%` : "–";
  };
  const fastTrackPct = pctOf("자동승인");
  const precisePct = pctOf("자동거절");

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <header className="mb-6 border-b border-slate-200 pb-4">
        <h1 className="text-xl font-bold text-slate-900">{t.homeTitle}</h1>
        <p className="text-xs text-slate-400">
          {new Date().toLocaleDateString(t.dateLocale)} · {t.homeDept}
        </p>
      </header>

      {/* 모형 서버 상태 — 지연·mock 원인을 운영자가 바로 봐야 한다 */}
      <div className="mb-4">
        <ModelModeBadge variant="staff" />
      </div>

      {/* ① 처리 현황 — 이 리스트(접수분) 실시간 */}
      <section>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-800">{t.statusTitle}</h2>
          <span className="text-xs text-slate-400">
            {t.statusSub}
          </span>
        </div>
        {/*
          지표를 누르면 아래 리스트가 그 단계로 걸린다. **① 처리 현황(접수분 실시간)에만**
          붙인다 — ② 비교 기준의 과거 42,655건은 이 리스트에 없는 모집단이라, 눌러서 0건이
          나오면 두 모집단이 같은 것처럼 읽힌다(설계 §9.3 ⑨).
        */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Metric
            label={t.totalReceived}
            value={summary.total}
            active={stage === "all"}
            onSelect={() => setStage("all")}
          />
          <Metric
            label={t.stageAwaitingReview}
            value={summary.awaitingReview}
            tone="info"
            active={stage === "awaitingReview"}
            onSelect={() => setStage("awaitingReview")}
          />
          <Metric
            label={t.stageScoring}
            value={summary.scoring}
            tone="warn"
            active={stage === "scoring"}
            onSelect={() => setStage("scoring")}
          />
          <Metric
            label={t.stageStalled}
            value={summary.stalled}
            tone="bad"
            active={stage === "stalled"}
            onSelect={() => setStage("stalled")}
          />
          <Metric
            label={t.stageDecided}
            value={summary.decided}
            tone="good"
            active={stage === "decided"}
            onSelect={() => setStage("decided")}
          />
        </div>
        {/*
          모형 서버가 응답하지 못하고 있다는 사실은 **운영자가 알아야 한다.**
          이전에는 지연 건이 "심사 중"에 섞여 있어 화면 어디서도 드러나지 않았다.
        */}
        {summary.stalled > 0 && (
          <p className="mt-2 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs leading-relaxed text-orange-900">
            <strong>{t.stalledStrong(summary.stalled)}</strong>{" "}
            {t.stalledRest(STALE_PENDING_MINUTES)}
          </p>
        )}
        {summary.decided > 0 && (
          <p className="mt-2 text-xs text-slate-500">
            {t.decisionSummary(
              summary.byDecision.approved,
              summary.byDecision.rejected,
              summary.byDecision.held,
            )}
          </p>
        )}
      </section>

      {/* 검토 리스트 */}
      <section className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-800">
              {t.listTitle} <span className="text-slate-400">{t.countUnit(filtered.length)}</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                {(
                  [
                    ["all", t.chipAll(summary.total)],
                    ["awaitingReview", t.chipAwaiting(summary.awaitingReview)],
                    ["scoring", t.chipScoring(summary.scoring)],
                    ["stalled", t.chipStalled(summary.stalled)],
                    ["decided", t.chipDecided(summary.decided)],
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
              {/* 트랙 필터 — 정렬은 건드리지 않는다(단계 우선 정렬 유지) */}
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                {(
                  [
                    ["all", t.trackAll([...trackCounts.values()].reduce((a, b) => a + b, 0))],
                    ...(["자동승인", "담당자검토", "자동거절"] as Verdict[]).map(
                      (v) =>
                        [v, `${REVIEW_TRACK_STYLE[v].track} ${trackCounts.get(v) ?? 0}`] as [
                          TrackFilter,
                          string,
                        ],
                    ),
                  ] as [TrackFilter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setTrack(key)}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      track === key
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {/*
                `type="search"`의 네이티브 X는 12px쯤이고 CSS로 키울 수 없어 잘 안 눌렸다.
                직접 그려 최소 히트 영역을 확보한다. Esc로도 비운다(네이티브가 주던 동작).
                매칭 규칙(업종·소재지·신청번호)은 그대로 — placeholder와 어긋나면 안 된다.
              */}
              <div className="relative">
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  onKeyDown={(e) => e.key === "Escape" && setKeyword("")}
                  placeholder={t.filterPlaceholder}
                  className="w-full rounded-lg border border-slate-300 py-1.5 pl-3 pr-9 text-sm focus:border-slate-500 focus:outline-none"
                />
                {keyword !== "" && (
                  <button
                    type="button"
                    aria-label={t.clearFilter}
                    onClick={() => setKeyword("")}
                    className="absolute right-0 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center text-slate-400 transition hover:text-slate-700"
                  >
                    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
                      <path
                        d="M4 4l8 8M12 4l-8 8"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                )}
              </div>
              <button
                onClick={load}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                {t.refresh}
              </button>
              <button
                onClick={exportCsv}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                {t.exportCsv}
              </button>
            </div>
          </div>
          {/*
            리스트 동작 설명 — 익숙해지면 다시 읽을 필요가 없는 조작 안내라 호버로 접는다.
            (고지·면책 문구는 접지 않는다. 설계 §1.1-4)
          */}
          <p className="mt-1.5 text-xs text-slate-400">
            {t.listHelpLead}
            <InfoTip
              label={t.listHelpLabel}
              content={t.listHelpBody}
            />
          </p>
        </div>

        {loading ? (
          <p className="p-5 text-slate-400">{t.loading}</p>
        ) : filtered.length === 0 ? (
          <p className="p-5 text-slate-400">
            {items.length === 0
              ? t.emptyNone
              : t.emptyFiltered}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              {/* 머리글도 nowrap — "심사 트랙"이 두 줄로 접히면 헤더 높이가 커진다 */}
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr className="whitespace-nowrap">
                  <th className="px-4 py-2.5 font-medium">{t.thReceivedAt}</th>
                  <th className="px-4 py-2.5 font-medium">{t.thLookupId}</th>
                  <th className="min-w-[7rem] px-4 py-2.5 font-medium">{t.thIndustry}</th>
                  <th className="min-w-[7rem] px-4 py-2.5 font-medium">{t.thRegion}</th>
                  <th className="px-4 py-2.5 font-medium">{t.thAmount}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t.thPd}</th>
                  <th className="px-4 py-2.5 font-medium">{t.thTrack}</th>
                  <th className="px-4 py-2.5 font-medium">{t.thStage}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageItems.map((i) => {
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
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-500">
                        {i.lookupId}
                        <CopyButton value={i.lookupId} />
                      </td>
                      <td className="min-w-[7rem] px-4 py-3 text-slate-700">
                        {d.industry}
                        {d.fromInput && (
                          <span className="ml-1 text-xs text-slate-400">{t.inputValue}</span>
                        )}
                      </td>
                      <td className="min-w-[7rem] whitespace-nowrap px-4 py-3 text-slate-700">
                        {d.region}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-700">{d.amount}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                        {i.result ? `${i.result.pdPct.toFixed(2)}%` : "–"}
                      </td>
                      {/* 열 머리글이 "심사 트랙"이라 배지는 트랙명만으로 충분하다.
                          nowrap — 좁아지면 "신속심사"가 두 줄로 접혀 행 높이가 들쭉날쭉해진다.
                          라벨을 줄이지 않고 표를 가로 스크롤시킨다(위 overflow-x-auto) */}
                      <td className="whitespace-nowrap px-4 py-3">
                        {i.result ? (
                          <TrackBadge verdict={i.result.verdict} mode="new" size="sm" compact />
                        ) : (
                          <span className="text-slate-300">–</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {/*
                          결정이 있으면 **결정 팔레트**를 쓴다. 예전에는 색을 언제나
                          STAGE_BADGE에서 가져와서 "거절 확정"이 결정 완료의 초록 배지에
                          얹혔다 — 색은 stage에서, 글자는 decision에서 와 두 축이 어긋난 버그.
                          단계 정보("결정 완료")가 라벨 교체로 사라지므로 옆에 병기한다.
                        */}
                        <span
                          className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            i.decision ? DECISION_STYLE[i.decision].badge : badge.className
                          }`}
                          title={i.stage === "scoreError" ? (i.errorMessage ?? "") : ""}
                        >
                          {i.decision ? DECISION_LABEL[i.decision] : badge.label}
                        </span>
                        {i.decision && (
                          <span className="ml-1.5 text-xs text-slate-400">{badge.label}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* 페이지네이션 — 접수분이 쌓일수록 표 전체를 한 번에 그리면 느려진다. 50건씩 끊는다 */}
        {!loading && filtered.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
            <span>
              {t.pageOf(
                filtered.length.toLocaleString(),
                (page - 1) * PAGE_SIZE + 1,
                Math.min(page * PAGE_SIZE, filtered.length).toLocaleString(),
              )}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {t.prev}
              </button>
              <span className="tabular-nums">
                {page} / {pageCount}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                disabled={page >= pageCount}
                className="rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {t.next}
              </button>
            </div>
          </div>
        )}
      </section>

      {/*
        ② 비교 기준 — 과거 실행 사례.
        **판정 분포로 표시하지 않는다.** 42,655건은 전부 승인·실행된 이력이라 판정이 나뉜 적이
        없다. 말할 수 있는 것은 실행 후 실제로 어떻게 됐는가뿐이다 (설계 §9.3 ⑨).
      */}
      <section className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-5">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-800">
            {t.pastTitle}
          </h2>
          <span className="text-xs text-slate-400">
            {t.pastTotal(stats?.total.toLocaleString() ?? "")}
          </span>
        </div>
        <p className="mb-3 text-xs leading-relaxed text-slate-500">
          <strong>{t.pastNoteStrong}</strong>
          {t.pastNoteRest}
        </p>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <MiniStat label={t.miniTotal} value={stats?.total} />
          <MiniStat
            label={t.miniDefault}
            value={stats?.actualDefault.count}
            pct={stats?.actualDefault.pct}
            tone="bad"
          />
          <MiniStat
            label={t.miniClosed}
            value={stats?.closedBusiness.count}
            pct={stats?.closedBusiness.pct}
          />
        </div>

        {/*
          심사 트랙별 실제 부실률 — 판별력의 근거이자 트랙 구분의 정당성.

          **"지금 기준"을 표 제목과 행 라벨, CSV에 모두 넣는다.** 과거 42,655건은 이 트랙
          체계로 심사된 것이 아니라 사후에 환산한 구간이다. 화면 캡션에만 적어 두면
          발표 자료에는 "신속심사" 한 단어만 옮겨 가 과거가 그 절차로 처리된 것처럼 읽힌다
          (설계 §9.3 ⑨).
        */}
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-semibold text-slate-700">
            {t.trackDefaultTitle}{" "}
            <span className="font-normal text-slate-400">
              {t.trackDefaultSub(pastTrackQualifier())}
            </span>
          </h3>
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  {/* 여기엔 "지금 기준"을 다시 쓰지 않는다 — 바로 위 표 제목이 이미 같은
                      말을 한다. 설계가 요구하는 세 자리(표 제목·행 라벨·CSV 헤더)는
                      그대로 지킨다: 제목은 위 h3, 행 라벨은 아래 배지, CSV는 exportCsv */}
                  <th className="px-3 py-2 font-medium">{t.thTrack}</th>
                  <th className="px-3 py-2 text-right font-medium">{t.thCount}</th>
                  <th className="px-3 py-2 text-right font-medium">{t.thShare}</th>
                  <th className="px-3 py-2 text-right font-medium">{t.thDefaultRate}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats?.riskBands.map((b) => (
                  <tr key={b.verdict}>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-xs font-semibold ${REVIEW_TRACK_STYLE[b.verdict].badge}`}
                      >
                        {pastTrackQualifier()} {REVIEW_TRACK_STYLE[b.verdict].pastLabel}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-600">
                      {b.count.toLocaleString()}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-500">
                      {b.pct}%
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-semibold tabular-nums ${REVIEW_TRACK_STYLE[b.verdict].text}`}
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
              {t.captureLead(stats.riskCapture.topBandPct)}{" "}
              <strong>{stats.riskCapture.defaultSharePct}%</strong>
              {t.captureTail}
            </p>
          )}
        </div>

        {/*
          70% 목표는 **신속심사 비중**으로 읽는다 — "70% 이상을 신속심사로 처리해 인력을
          정밀심사에 집중한다"가 자연스러운 해석이다. policyCutRate(89.5%)는 정밀심사까지
          "처리됨"으로 묶는 값이라 참고로만 병기한다.

          둘 다 정책 변수다. serving_table2.py:129-130이 목표 비중을 재현하도록 PD 분위수로
          컷을 잡으므로 항상 같은 값이 나온다 — 성능 지표가 아니다(설계 §9.3 ⑩).
        */}
        <div className="mt-4 border-t border-slate-200 pt-3 text-xs leading-relaxed text-slate-500">
          <p className="tabular-nums">
            {t.fastShareLabel} <strong className="text-slate-700">{fastTrackPct}</strong>{" "}
            <span className="text-slate-400">{t.fastTarget}</span> {t.fastFocus(precisePct)}
          </p>
          <p className="mt-1 tabular-nums text-slate-400">
            {t.refLead(stats?.policyCutRate.toFixed(1) ?? "")} <strong>{t.refStrong}</strong>
            {t.refTail}
          </p>
        </div>
      </section>
    </div>
  );
}

function formatDateTime(iso: string): string {
  const t = pick(staffDict);
  const d = new Date(iso);
  return t.dateTimeFmt(
    d.getMonth() + 1,
    d.getDate(),
    d.toLocaleTimeString(t.dateLocale, {
      hour: "2-digit",
      minute: "2-digit",
    }),
  );
}

/**
 * 처리 현황 지표 카드. **누르면 리스트가 그 단계로 걸린다** — 숫자를 보고 나면 바로 그
 * 건들을 보고 싶은데 아래 칩까지 내려가서 다시 눌러야 했다. `stage` state를 칩과 **공유**해
 * 두 UI가 어긋나지 않는다.
 *
 * `<button>`이라 키보드로도 닿고 `aria-pressed`로 현재 선택이 읽힌다.
 */
function Metric({
  label,
  value,
  tone,
  active,
  onSelect,
}: {
  label: string;
  value: number;
  tone?: "good" | "warn" | "info" | "bad";
  active: boolean;
  onSelect: () => void;
}) {
  const color =
    tone === "good"
      ? "text-emerald-600"
      : tone === "warn"
        ? "text-amber-600"
        : tone === "info"
          ? "text-indigo-600"
          : tone === "bad"
            ? "text-orange-700"
            : "text-slate-900";
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={`rounded-2xl border bg-white p-4 text-left transition hover:border-slate-400 ${
        active ? "border-brand-500 ring-1 ring-brand-500" : "border-slate-200"
      }`}
    >
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${color}`}>
        {value.toLocaleString()}
      </p>
    </button>
  );
}

/**
 * 신청번호 복사 버튼. 행 전체가 상세로 이동하므로 **stopPropagation이 필수**다 —
 * 없으면 복사와 동시에 화면이 넘어가 버린다(그래서 지금까지 복사가 사실상 불가능했다).
 *
 * 아이콘 라이브러리를 두지 않는 저장소라(의존성 4개) 인라인 SVG로 그린다.
 * `navigator.clipboard`는 HTTPS/localhost에서만 동작하므로 실패를 조용히 넘기지 않는다.
 */
function CopyButton({ value }: { value: string }) {
  const t = pick(staffDict);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  function copy(e: React.MouseEvent) {
    e.stopPropagation();
    /*
      `navigator.clipboard`는 보안 컨텍스트(HTTPS·localhost)에서만 존재한다. 없을 때
      옵셔널 체이닝으로 조용히 넘기면 버튼이 아무 반응도 안 해 고장으로 보인다 —
      실패했다는 것을 화면에 남긴다.
    */
    if (!navigator.clipboard) {
      setFailed(true);
      return;
    }
    navigator.clipboard
      .writeText(value)
      .then(() => {
        setCopied(true);
        setFailed(false);
        window.setTimeout(() => setCopied(false), 1200);
      })
      .catch(() => setFailed(true));
  }

  return (
    <button
      type="button"
      aria-label={t.copyLabel}
      title={failed ? t.copyFailedTitle : t.copyLabel}
      onClick={copy}
      className={`ml-1.5 inline-flex h-6 w-6 items-center justify-center rounded align-middle transition hover:bg-slate-100 ${
        failed ? "text-rose-500" : "text-slate-400 hover:text-slate-700"
      }`}
    >
      {copied ? (
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
          <path
            d="M3 8.5l3.5 3.5L13 5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        /* 네모 두 개 — 복사의 관용 아이콘 */
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
          <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path
            d="M10.5 3.5a1.5 1.5 0 00-1.5-1.5H4a1.5 1.5 0 00-1.5 1.5V9A1.5 1.5 0 004 10.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      )}
      {copied && <span className="sr-only">{t.copied}</span>}
      {failed && <span className="sr-only">{t.copyFailed}</span>}
    </button>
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
