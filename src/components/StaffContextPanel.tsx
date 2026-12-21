/**
 * 담당자용 우측 패널 — 지금 처리해야 할 것.
 *
 * 검토 리스트에는 **서버에 접수된 건만** 있으므로 이 패널도 그 건들만 센다.
 * 과거 실행 사례(client_results)는 처리 대상이 아니라 비교군이라 건수로 세지 않는다 —
 * 예전에는 "검토 대기 30건"으로 함께 표시했는데, 이미 끝난 건이 할 일처럼 읽혔다.
 */
import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { getReviewList, summarize, type ReviewSummary } from "../adapters/staff";
import { pick } from "../i18n/lang";
import { staffDict } from "../i18n/dict/staff";

export default function StaffContextPanel() {
  const t = pick(staffDict);
  const { pathname } = useLocation();
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [failed, setFailed] = useState(false);

  // 화면을 옮길 때마다 갱신한다(담당자가 건을 처리하고 목록으로 돌아오는 흐름).
  useEffect(() => {
    let cancelled = false;
    getReviewList()
      .then((list) => {
        if (cancelled) return;
        setFailed(false);
        setSummary(summarize(list));
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return (
    <div className="space-y-6">
      <section>
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">{t.ctxAwaiting}</h2>
          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
            {t.ctxRealtime}
          </span>
        </div>
        {failed ? (
          <p className="text-xs text-slate-400">{t.ctxFailed}</p>
        ) : (
          <>
            <p className="text-3xl font-bold tabular-nums text-slate-900">
              {summary ? summary.awaitingReview : "–"}
              <span className="ml-1 text-sm font-medium text-slate-400">{t.ctxUnit}</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {t.ctxAwaitingNote}
            </p>
            <dl className="mt-3 space-y-1 text-sm">
              <Row label={t.stageScoring} value={summary?.scoring} tone="warn" />
              <Row label={t.stageDecided} value={summary?.decided} tone="good" />
              <Row label={t.totalReceived} value={summary?.total} />
            </dl>
          </>
        )}
      </section>

      {summary && summary.decided > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-bold text-slate-900">{t.ctxDecisions}</h2>
          <dl className="space-y-1 text-sm">
            <Row label={t.ctxApproved} value={summary.byDecision.approved} tone="good" />
            <Row label={t.ctxRejected} value={summary.byDecision.rejected} tone="bad" />
            <Row label={t.ctxHeld} value={summary.byDecision.held} />
          </dl>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-sm font-bold text-slate-900">{t.ctxShortcuts}</h2>
        <ul className="space-y-1">
          {[
            { to: "/staff", label: t.ctxLinkList, end: true },
            { to: "/staff/stats", label: t.ctxLinkStats },
          ].map((l) => (
            <li key={l.to}>
              <NavLink
                to={l.to}
                end={l.end}
                className={({ isActive }) =>
                  `block rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                    isActive
                      ? "bg-slate-100 text-slate-900"
                      : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                  }`
                }
              >
                {l.label} →
              </NavLink>
            </li>
          ))}
        </ul>
      </section>

      <p className="text-xs leading-relaxed text-slate-400">
        {t.ctxPastLead} <strong>{t.ctxPastStrong}</strong>
        {t.ctxPastTail}
      </p>
    </div>
  );
}

function Row({
  label,
  value,
  tone,
}: {
  label: string;
  value: number | undefined;
  tone?: "warn" | "good" | "bad";
}) {
  const t = pick(staffDict);
  const color =
    tone === "warn"
      ? "text-amber-600"
      : tone === "good"
        ? "text-emerald-600"
        : tone === "bad"
          ? "text-rose-600"
          : "text-slate-900";
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className={`font-semibold tabular-nums ${color}`}>
        {value ?? "–"}
        <span className="ml-0.5 text-xs font-normal text-slate-400">{t.ctxUnit}</span>
      </dd>
    </div>
  );
}
