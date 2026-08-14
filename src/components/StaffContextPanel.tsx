/**
 * 담당자용 우측 패널 — 지금 처리해야 할 건수.
 *
 * **출처가 다른 두 숫자를 절대 합치지 않는다.** 검토 큐는 시연용 정적 데이터(30건 고정)이고
 * 신규 신청은 체험자가 실제로 접수한 실시간 값이다. 합치면 발표 자리에서 시연용 30건이
 * 실적처럼 읽힌다 — 그래서 섹션을 나누고 각각 출처 라벨을 붙인다.
 */
import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { staticStaffAdapter } from "../adapters/staff";
import { getApplicationQueue } from "../adapters/applications";

/**
 * 검토 큐는 "기준선에 가장 가까운 30건"으로 뽑은 목록이라 **전원이 ±1%p 이내**다
 * (실측 최대 차이 0.03%p). 그래서 "경계 구간 몇 건"은 항상 30/30이라 정보가 없다.
 * 대신 실제로 갈리는 값 — 기준선을 넘겼는지(위험쪽) 여부와 금액 규모 — 를 보여준다.
 */
interface Counts {
  queueTotal: number;
  queueOverLine: number;
  queueAmountManwon: number;
  newTotal: number;
  newPending: number;
  newDone: number;
}

export default function StaffContextPanel() {
  const { pathname } = useLocation();
  const [counts, setCounts] = useState<Counts | null>(null);
  const [newQueueFailed, setNewQueueFailed] = useState(false);

  // 화면을 옮길 때마다 갱신한다(담당자가 건을 처리하고 목록으로 돌아오는 흐름).
  useEffect(() => {
    let cancelled = false;
    Promise.all([staticStaffAdapter.getReviewQueue(), getApplicationQueue()])
      .then(([queue, apps]) => {
        if (cancelled) return;
        setNewQueueFailed(false);
        setCounts({
          queueTotal: queue.length,
          queueOverLine: queue.filter((c) => c.pdPct > c.thresholdPct).length,
          queueAmountManwon: queue.reduce((a, c) => a + c.amountManwon, 0),
          newTotal: apps.length,
          newPending: apps.filter((a) => a.status === "pending").length,
          newDone: apps.filter((a) => a.status === "done").length,
        });
      })
      .catch(() => {
        if (!cancelled) setNewQueueFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return (
    <div className="space-y-6">
      <section>
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">검토 대기</h2>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
            시연용 정적
          </span>
        </div>
        <p className="text-3xl font-bold tabular-nums text-slate-900">
          {counts ? counts.queueTotal : "–"}
          <span className="ml-1 text-sm font-medium text-slate-400">건</span>
        </p>
        <dl className="mt-1.5 space-y-1 text-sm">
          <Row label="기준선 초과 (위험쪽)" value={counts?.queueOverLine} tone="warn" />
          <Row label="기준선 이내" value={counts ? counts.queueTotal - counts.queueOverLine : undefined} tone="good" />
        </dl>
        <p className="mt-1.5 text-xs text-slate-400">
          신청금액 합계{" "}
          {counts ? `${counts.queueAmountManwon.toLocaleString()}만원` : "–"}
          <br />
          전원 기준선 ±1%p 이내인 경계 구간입니다.
        </p>
      </section>

      <section>
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">신규 신청</h2>
          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
            실시간
          </span>
        </div>
        {newQueueFailed ? (
          <p className="text-xs text-slate-400">불러오지 못했습니다.</p>
        ) : (
          <dl className="space-y-1 text-sm">
            <Row label="전체" value={counts?.newTotal} />
            <Row label="심사 중" value={counts?.newPending} tone="warn" />
            <Row label="결과 도착" value={counts?.newDone} tone="good" />
          </dl>
        )}
        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          체험 화면에서 실제로 접수된 건입니다.
        </p>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-bold text-slate-900">바로가기</h2>
        <ul className="space-y-1">
          {[
            { to: "/staff", label: "검토 큐", end: true },
            { to: "/staff/new", label: "신규 신청 큐" },
            { to: "/staff/stats", label: "모니터링 통계" },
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
  tone?: "warn" | "good";
}) {
  const color =
    tone === "warn" ? "text-amber-600" : tone === "good" ? "text-emerald-600" : "text-slate-900";
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className={`font-semibold tabular-nums ${color}`}>
        {value ?? "–"}
        <span className="ml-0.5 text-xs font-normal text-slate-400">건</span>
      </dd>
    </div>
  );
}
