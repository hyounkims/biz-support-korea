/**
 * 건 상세 (PROJECT_DESIGN §7.2-4).
 * 상단바 → 신청정보 요약 → 2열(PD카드 | 사유카드) → 안내문 카드 → 하단 액션 버튼줄.
 * 시연용 — 확정 동작은 상태 어댑터(L2)로 배선, L1은 안내만.
 */
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { staticStaffAdapter } from "../adapters/staff";
import type { CaseResult } from "../domain/types";
import { VERDICT_STYLE } from "../domain/constants";
import ReasonBars from "../components/ReasonBars";
import RiskSpectrum from "../components/RiskSpectrum";
import VerdictBadge from "../components/VerdictBadge";
import BaselineComparison from "../components/BaselineComparison";
import { surnameOnly } from "../lib/mask";
import { matchQueryOfCase } from "../domain/query";
import { getDetailMatch } from "../adapters/detailStats";
import type { DetailMatchResult } from "../domain/types";

export default function StaffDetail() {
  const { lookupId } = useParams<{ lookupId: string }>();
  const navigate = useNavigate();
  const [c, setC] = useState<CaseResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [action, setAction] = useState<string | null>(null);
  const [match, setMatch] = useState<DetailMatchResult | null>(null);

  useEffect(() => {
    if (!lookupId) return;
    staticStaffAdapter.getByLookupId(lookupId).then((r) => {
      setC(r);
      setNotice(r?.noticeText ?? "");
      setLoading(false);
      // 과거 실행 사례 대비 이 건의 위치 — 담당자 판단 근거.
      // keepMissingValues: 원천에 없는 값(연매출 결측 33%)을 구간 대표값으로 채우지 않는다.
      const q = r ? matchQueryOfCase(r) : null;
      if (q) getDetailMatch(q, { keepMissingValues: true }).then(setMatch);
    });
  }, [lookupId]);

  if (loading) return <Center>불러오는 중…</Center>;
  if (!c)
    return (
      <Center>
        건을 찾을 수 없습니다.{" "}
        <button onClick={() => navigate("/staff")} className="underline">
          큐로 돌아가기
        </button>
      </Center>
    );

  const v = VERDICT_STYLE[c.verdict];
  const diffPp = c.pdPct - c.thresholdPct;
  const overLine = diffPp > 0;

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      {/* 상단바 */}
      <header className="mb-4 flex items-center gap-2 border-b border-slate-200 pb-4">
        <button
          onClick={() => navigate("/staff")}
          className="text-sm text-slate-400 hover:text-slate-600"
        >
          ← 검토 큐
        </button>
        <h1 className="ml-1 text-lg font-bold text-slate-900">건 상세</h1>
        <span className="font-mono text-xs text-slate-400">{c.lookupId}</span>
        <span className="ml-auto">
          <VerdictBadge verdict={c.verdict} showHint />
        </span>
      </header>

      {/* 신청정보 요약 */}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white p-5 text-sm sm:grid-cols-3">
        <Field label="신청자" value={surnameOnly(c.maskedName)} />
        <Field label="업종" value={c.industryName} />
        <Field label="소재지" value={c.region} />
        <Field label="자금유형" value={c.fundType} />
        <Field label="신청일" value={c.appliedDate} />
        <Field label="신청금액" value={`${c.amountManwon.toLocaleString()}만원`} />
      </dl>

      {/* 2열: PD 카드 | 사유 카드 */}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {/* PD 카드 */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-2 text-sm font-semibold text-slate-800">
            예측 위험도 · 등급
          </h2>
          <div className="flex items-baseline gap-2">
            <span className={`text-3xl font-bold tabular-nums ${v.text}`}>
              {c.pdPct.toFixed(2)}%
            </span>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-sm font-semibold text-slate-600">
              {c.grade}등급
            </span>
          </div>
          <div className="mt-4">
            <RiskSpectrum
              grade={c.grade}
              pdPct={c.pdPct}
              thresholdPct={c.thresholdPct}
            />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            허용 기준선({c.thresholdPct.toFixed(1)}%) 대비{" "}
            <strong className={overLine ? "text-rose-600" : "text-emerald-600"}>
              {Math.abs(diffPp).toFixed(2)}%p {overLine ? "초과" : "이내"}
            </strong>
            로 <strong>{v.label}</strong>으로 분류되었습니다 (최종 결정은 담당자 확인 후).
          </p>
        </section>

        {/* 사유 카드 — 양방향 막대 */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-800">
            변수 기여도 (양방향)
          </h2>
          <ReasonBars reasons={c.reasons} bidirectional />
        </section>
      </div>

      {/* 과거 실행 사례 대비 이 건 — 모형이 본 것(위) 다음에 사실 데이터가 온다 */}
      {match && <BaselineComparison match={match} variant="staff" />}

      {/* 안내문 카드 */}
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-2 text-sm font-semibold text-slate-800">
          신청자 안내문 (자동생성 · 수정 가능)
        </h2>
        <textarea
          value={notice}
          onChange={(e) => setNotice(e.target.value)}
          rows={4}
          className="w-full resize-y rounded-lg border border-slate-300 p-3 text-sm focus:border-slate-500 focus:outline-none"
        />
        <p className="mt-1 text-xs text-slate-400">
          L1에서는 수정 내용이 저장되지 않습니다 (L2에서 상태 어댑터로 영속화).
        </p>
      </section>

      {/* 하단 액션 버튼줄 */}
      <section className="mt-4 flex flex-wrap items-center gap-2">
        <GhostBtn onClick={() => setAction("원자료 조회")}>원자료 조회</GhostBtn>
        <GhostBtn onClick={() => window.print()}>결과 설명서</GhostBtn>
        <div className="ml-auto flex flex-wrap gap-2">
          <ActionBtn
            className="bg-slate-500 hover:bg-slate-600"
            onClick={() => setAction("보류")}
          >
            보류
          </ActionBtn>
          <ActionBtn
            className="bg-rose-600 hover:bg-rose-700"
            onClick={() => setAction("거절 확정")}
          >
            거절 확정
          </ActionBtn>
          <ActionBtn
            className="bg-emerald-600 hover:bg-emerald-700"
            onClick={() => setAction("승인 확정")}
          >
            승인 확정
          </ActionBtn>
        </div>
      </section>

      {action && (
        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          [체험판] "{action}" 처리는 실서비스(L2)에서 상태 어댑터를 통해 저장됩니다.
          현재 화면에서는 동작 흐름만 시연합니다.
        </div>
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-slate-400">{label}</dt>
      <dd className="font-medium text-slate-700">{value}</dd>
    </div>
  );
}

function ActionBtn({
  children,
  className,
  onClick,
}: {
  children: React.ReactNode;
  className: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-lg px-5 py-2.5 font-semibold text-white transition ${className}`}
    >
      {children}
    </button>
  );
}

function GhostBtn({
  children,
  onClick,
}: {
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
    >
      {children}
    </button>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[50vh] items-center justify-center text-slate-500">
      {children}
    </div>
  );
}
