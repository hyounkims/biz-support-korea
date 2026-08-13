/**
 * 결과 화면 (PROJECT_DESIGN §7.1-2).
 * 판정 배너 / 유사사례 고지 / 위험등급 스펙트럼 / 위험도 카드 / 사유 Top3 /
 * 다음 행동 3종(이의제기는 상태 어댑터 호출) / 하단 권리 고지.
 */
import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { resolveCase } from "../adapters/resolve";
import { stubStateAdapter } from "../adapters/state";
import type { CaseResult } from "../domain/types";
import { VERDICT_STYLE } from "../domain/constants";
import RiskSpectrum from "../components/RiskSpectrum";
import ReasonBars from "../components/ReasonBars";
import DistributionChart from "../components/DistributionChart";
import { surnameOnly } from "../lib/mask";
import { getIndustryStat, getIndustryFundStat } from "../adapters/industryStats";
import { comparePosition } from "../lib/comparePosition";
import type { DistributionStat } from "../domain/types";

export default function Result() {
  const { lookupId } = useParams<{ lookupId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const navState = location.state as { applied?: boolean } | null;
  const applied = navState?.applied ?? false;

  const [result, setResult] = useState<CaseResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [appealMsg, setAppealMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!lookupId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      const outcome = await resolveCase(lookupId!);
      if (cancelled) return;
      setLoading(false);
      if (outcome.kind === "ready") {
        setResult(outcome.result);
        setPending(false);
      } else if (outcome.kind === "pending") {
        setPending(true);
        timer = setTimeout(poll, 3000);
      } else if (outcome.kind === "error") {
        setErrorMsg(outcome.message);
        setPending(false);
      } else {
        setResult(null);
        setPending(false);
      }
    }
    poll();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [lookupId]);

  async function handleAppeal() {
    if (!result) return;
    const res = await stubStateAdapter.submitAppeal({
      lookupId: result.lookupId,
      reasonText: "(체험판) 이의제기 절차 안내 요청",
    });
    setAppealMsg(res.message);
  }

  if (loading) {
    return <CenterMsg>불러오는 중…</CenterMsg>;
  }
  if (pending) {
    return (
      <CenterMsg>
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" />
          <p>심사 중입니다… 결과가 나오는 대로 자동으로 표시됩니다.</p>
          <p className="font-mono text-xs text-slate-400">조회번호 {lookupId}</p>
        </div>
      </CenterMsg>
    );
  }
  if (errorMsg) {
    return (
      <CenterMsg>
        <div className="flex flex-col items-center gap-2 text-rose-600">
          <p>{errorMsg}</p>
          <button onClick={() => navigate("/")} className="text-sm underline">
            처음으로
          </button>
        </div>
      </CenterMsg>
    );
  }
  if (!result) {
    return (
      <CenterMsg>
        결과를 찾을 수 없습니다.{" "}
        <button onClick={() => navigate("/")} className="underline">
          처음으로
        </button>
      </CenterMsg>
    );
  }

  const v = VERDICT_STYLE[result.verdict];
  const diffPp = result.pdPct - result.thresholdPct;

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <button
        onClick={() => navigate("/")}
        className="mb-4 text-sm text-slate-400 hover:text-slate-600"
      >
        ← 처음으로
      </button>

      {applied && result && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          신규 신청이 접수되었습니다. 조회번호{" "}
          <strong className="font-mono">{result.lookupId}</strong> 로 언제든 이
          결과를 다시 확인할 수 있습니다. (체험판 심사 결과입니다)
        </div>
      )}

      {/* 판정 배너 */}
      <section className={`rounded-xl border p-5 ${v.banner}`}>
        <div className="flex items-center gap-2">
          <span className={`rounded-full px-3 py-1 text-sm font-bold ${v.badge}`}>
            {v.label}
          </span>
          <span className="text-xs text-slate-500">조회번호 {result.lookupId}</span>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-700">
          {result.noticeText}
        </p>
      </section>

      {/* 신청 정보 요약 */}
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white p-5 text-sm sm:grid-cols-3">
        <Field label="신청자" value={surnameOnly(result.maskedName)} />
        <Field label="업종" value={result.industryName} />
        <Field label="소재지" value={result.region} />
        <Field label="자금유형" value={result.fundType} />
        <Field label="신청일" value={result.appliedDate} />
        <Field label="신청금액" value={`${result.amountManwon.toLocaleString()}만원`} />
      </dl>

      {/* 위험등급 스펙트럼 */}
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-800">위험등급</h2>
        <RiskSpectrum
          grade={result.grade}
          pdPct={result.pdPct}
          thresholdPct={result.thresholdPct}
        />
      </section>

      {/* 예측 위험도 카드 */}
      <section className="mt-4 grid grid-cols-2 gap-3">
        <Stat label="예측 위험도" value={`${result.pdPct.toFixed(2)}%`} />
        <Stat
          label="허용 기준선 대비"
          value={`${diffPp >= 0 ? "+" : ""}${diffPp.toFixed(2)}%p`}
          tone={diffPp > 0 ? "bad" : "good"}
        />
      </section>

      {/* 업종 분포 대비 위치 */}
      {result.industryGroup && (
        <IndustryComparisonSection
          industryGroup={result.industryGroup}
          fundType={result.fundType}
          pdPct={result.pdPct}
        />
      )}

      {/* 사유 Top3 */}
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-800">
          주요 판정 사유
        </h2>
        <ReasonBars reasons={result.reasons} />
        <p className="mt-3 text-xs text-slate-400">
          빨강 = 위험 증가 요인, 파랑 = 위험 감소(긍정) 요인
        </p>
      </section>

      {/* 다음 행동 3종 */}
      <section className="mt-4 grid gap-3 sm:grid-cols-3">
        <ActionCard title="재신청 안내" desc="조건 변경 후 재평가받을 수 있습니다.">
          <button
            onClick={() => navigate("/")}
            className="text-sm font-semibold text-slate-700 hover:underline"
          >
            다른 조건으로 →
          </button>
        </ActionCard>
        <ActionCard title="결과 설명서" desc="판정 근거를 문서로 확인합니다.">
          <button
            onClick={() => window.print()}
            className="text-sm font-semibold text-slate-700 hover:underline"
          >
            인쇄/저장 →
          </button>
        </ActionCard>
        <ActionCard title="이의제기 접수" desc="결과에 이의가 있으면 접수합니다.">
          <button
            onClick={handleAppeal}
            className="text-sm font-semibold text-slate-700 hover:underline"
          >
            이의제기 →
          </button>
        </ActionCard>
      </section>

      {appealMsg && (
        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          {appealMsg}
        </div>
      )}

      {/* 하단 고지 */}
      <footer className="mt-8 rounded-lg bg-slate-100 px-4 py-4 text-xs leading-relaxed text-slate-500">
        본 화면의 데이터는 체험을 위한 가상 사례이며 실제 심사 결과가 아닙니다.
        신청인은 심사 결과에 대해 설명을 요구하고 이의를 제기할 권리가 있습니다.
      </footer>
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

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad";
}) {
  const color =
    tone === "bad"
      ? "text-rose-600"
      : tone === "good"
        ? "text-emerald-600"
        : "text-slate-900";
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${color}`}>{value}</p>
    </div>
  );
}

function ActionCard({
  title,
  desc,
  children,
}: {
  title: string;
  desc: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
      <p className="text-xs text-slate-500">{desc}</p>
      <div className="mt-auto pt-1">{children}</div>
    </div>
  );
}

/** 업종 PD 분포 대비 현재 값 위치 — 업종그룹 단위 / 업종×자금유형 단위 토글 */
function IndustryComparisonSection({
  industryGroup,
  fundType,
  pdPct,
}: {
  industryGroup: string;
  fundType: string;
  pdPct: number;
}) {
  const [mode, setMode] = useState<"industry" | "industryFund">("industry");
  const [industryStat, setIndustryStat] = useState<DistributionStat | null>(null);
  const [fundStat, setFundStat] = useState<DistributionStat | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      getIndustryStat(industryGroup),
      getIndustryFundStat(industryGroup, fundType),
    ]).then(([ind, fund]) => {
      setIndustryStat(ind);
      setFundStat(fund);
      setLoading(false);
    });
  }, [industryGroup, fundType]);

  if (loading) return null;

  const activeStat = mode === "industryFund" && fundStat ? fundStat : industryStat;
  if (!activeStat) return null;

  return (
    <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-800">
          같은 조건군과 비교한 내 위치
        </h2>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
          <button
            onClick={() => setMode("industry")}
            className={`rounded-md px-2.5 py-1 font-medium ${
              mode === "industry" ? "bg-white shadow-sm text-slate-900" : "text-slate-500"
            }`}
          >
            업종 단위
          </button>
          <button
            onClick={() => setMode("industryFund")}
            disabled={!fundStat}
            className={`rounded-md px-2.5 py-1 font-medium disabled:opacity-40 ${
              mode === "industryFund" ? "bg-white shadow-sm text-slate-900" : "text-slate-500"
            }`}
            title={!fundStat ? "이 자금유형은 표본이 적어 업종 단위만 제공됩니다" : ""}
          >
            업종+자금유형 단위
          </button>
        </div>
      </div>
      <DistributionChart compare={comparePosition(activeStat, pdPct)} />
    </section>
  );
}

function CenterMsg({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[50vh] items-center justify-center text-slate-500">
      {children}
    </div>
  );
}
