/**
 * 결과 화면 (설계 §7.1-2). 통계 비교와 서버 심사 결과가 **같은 화면에 순차적으로** 채워진다.
 *
 * 렌더 순서: 접수 안내 → (결과 도착 시) 판정·PD·사유 → 신청 정보 → 업종 평균 대비 비교 →
 *           추천 → 자금유형 현황 → 권리 고지
 *
 * 핵심 제약: **비교 섹션은 모델 서버·Supabase 가용성과 무관하게 보여야 한다.**
 * 데이터 출처 2단 폴백 — ① nav state(첫 렌더) → ② new_applications.input_query(새로고침).
 * localStorage는 쓰지 않는다(설계 §11).
 */
import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { resolveCase } from "../adapters/resolve";
import { stubStateAdapter } from "../adapters/state";
import { getDetailMatch } from "../adapters/detailStats";
import type {
  CaseResult,
  DetailMatchResult,
  DistributionStat,
  MatchQuery,
  ScoringRequest,
} from "../domain/types";
import { VERDICT_STYLE } from "../domain/constants";
import RiskSpectrum from "../components/RiskSpectrum";
import ReasonBars from "../components/ReasonBars";
import DistributionChart from "../components/DistributionChart";
import BaselineComparison from "../components/BaselineComparison";
import { surnameOnly } from "../lib/mask";
import { getIndustryStat, getIndustryFundStat } from "../adapters/industryStats";
import { comparePosition } from "../lib/comparePosition";

interface NavState {
  match?: DetailMatchResult;
  applied?: boolean;
  submitError?: string | null;
}

/** 저장된 신청 조건에서 비교 입력을 복원 — 새로고침·URL 재방문 경로 */
function queryFromInput(input: ScoringRequest): MatchQuery | null {
  if (!input.industryKey || !input.fundType) return null;
  return {
    industryGroup: input.industryGroup,
    industryKey: input.industryKey,
    industryName: input.industryName ?? input.industryKey,
    fundType: input.fundType,
    bizAgeBand: input.bizAgeBand,
    salesBand: input.salesBand,
    amountBand: input.amountBand,
    bizAgeYears: input.bizAgeYears ?? null,
    salesManwon: input.salesManwon ?? null,
    amountManwon: input.amountManwon ?? null,
  };
}

export default function Result() {
  const { lookupId } = useParams<{ lookupId?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const navState = (location.state as NavState | null) ?? {};

  const [result, setResult] = useState<CaseResult | null>(null);
  // 비교 결과는 nav state에서 먼저 받는다 — 접수 성공/실패와 무관하게 항상 존재한다.
  const [match, setMatch] = useState<DetailMatchResult | null>(navState.match ?? null);
  const [loading, setLoading] = useState(Boolean(lookupId));
  const [pending, setPending] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [scoreError, setScoreError] = useState<string | null>(null);
  const [appealMsg, setAppealMsg] = useState<string | null>(null);

  useEffect(() => {
    // 조회번호가 없는 경우(접수 실패) — 폴링하지 않고 nav state의 비교만 보여준다.
    if (!lookupId) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    /** nav state가 없을 때(새로고침 등) 저장된 조건으로 비교를 복원한다 */
    async function restoreMatch(inputQuery?: ScoringRequest) {
      if (!inputQuery) return;
      const q = queryFromInput(inputQuery);
      if (!q) return;
      const restored = await getDetailMatch(q);
      if (!cancelled && restored) setMatch(restored);
    }

    async function poll() {
      const outcome = await resolveCase(lookupId!);
      if (cancelled) return;
      setLoading(false);

      if (outcome.kind === "ready") {
        setResult(outcome.result);
        setPending(false);
        if (!navState.match) void restoreMatch(outcome.inputQuery);
      } else if (outcome.kind === "pending") {
        setPending(true);
        if (!navState.match) void restoreMatch(outcome.inputQuery);
        timer = setTimeout(poll, 3000);
      } else if (outcome.kind === "error") {
        setScoreError(outcome.message);
        setPending(false);
        if (!navState.match) void restoreMatch(outcome.inputQuery);
      } else {
        setNotFound(true);
        setPending(false);
      }
    }
    void poll();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // navState.match는 최초 마운트 시점의 값만 의미가 있다(라우팅으로 들어온 직후).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookupId]);

  async function handleAppeal() {
    if (!result) return;
    const res = await stubStateAdapter.submitAppeal({
      lookupId: result.lookupId,
      reasonText: "(체험판) 이의제기 절차 안내 요청",
    });
    setAppealMsg(res.message);
  }

  // 조회번호도 비교 결과도 없는 경우 — 조회번호 없는 /result를 직접 입력·북마크로 열었을 때.
  // 이 상태로 그냥 렌더하면 "비교만 표시합니다"라고 말하면서 비교가 없는 모순된 화면이 된다.
  if (!lookupId && !match) {
    return (
      <CenterMsg>
        <div className="flex flex-col items-center gap-2 text-center">
          <p>표시할 결과가 없습니다. 조건을 다시 입력해 주세요.</p>
          <button onClick={() => navigate("/")} className="text-sm underline">
            조건 입력으로 →
          </button>
        </div>
      </CenterMsg>
    );
  }

  // 보여줄 것이 아무것도 없는 경우에만 전면 메시지를 띄운다.
  if (loading && !match) {
    return <CenterMsg>불러오는 중…</CenterMsg>;
  }
  if (notFound && !match) {
    return (
      <CenterMsg>
        결과를 찾을 수 없습니다.{" "}
        <button onClick={() => navigate("/")} className="underline">
          처음으로
        </button>
      </CenterMsg>
    );
  }

  const v = result ? VERDICT_STYLE[result.verdict] : null;

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <button
        onClick={() => navigate("/")}
        className="mb-4 text-sm text-slate-400 hover:text-slate-600"
      >
        ← 처음으로
      </button>

      {/* 접수 안내 / 접수 실패 안내 */}
      {navState.applied && lookupId && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          신규 신청이 접수되었습니다. 조회번호{" "}
          <strong className="font-mono">{lookupId}</strong>로 언제든 이 결과를 다시 확인할 수
          있습니다. (체험판 심사입니다)
        </div>
      )}
      {navState.submitError && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          접수 처리에 실패해 조회번호가 발급되지 않았습니다({navState.submitError}). 아래
          <strong> 업종 평균 대비 비교 결과는 정상적으로 확인</strong>하실 수 있습니다.
        </div>
      )}

      {/* 판정 결과 — 서버 계산이 끝나야 채워진다 */}
      {result && v ? (
        <>
          <section className={`rounded-xl border p-5 ${v.banner}`}>
            <div className="flex items-center gap-2">
              <span className={`rounded-full px-3 py-1 text-sm font-bold ${v.badge}`}>
                {v.label}
              </span>
              <span className="text-xs text-slate-500">조회번호 {result.lookupId}</span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-700">{result.noticeText}</p>
          </section>

          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white p-5 text-sm sm:grid-cols-3">
            <Field label="신청자" value={surnameOnly(result.maskedName)} />
            <Field label="업종" value={result.industryName} />
            <Field label="소재지" value={result.region} />
            <Field label="자금유형" value={result.fundType} />
            <Field label="신청일" value={result.appliedDate} />
            <Field label="신청금액" value={`${result.amountManwon.toLocaleString()}만원`} />
          </dl>

          <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-800">위험등급</h2>
            <RiskSpectrum
              grade={result.grade}
              pdPct={result.pdPct}
              thresholdPct={result.thresholdPct}
            />
          </section>

          <section className="mt-4 grid grid-cols-2 gap-3">
            <Stat label="예측 위험도" value={`${result.pdPct.toFixed(2)}%`} />
            <Stat
              label="허용 기준선 대비"
              value={`${result.pdPct - result.thresholdPct >= 0 ? "+" : ""}${(
                result.pdPct - result.thresholdPct
              ).toFixed(2)}%p`}
              tone={result.pdPct - result.thresholdPct > 0 ? "bad" : "good"}
            />
          </section>

          {result.industryGroup && (
            <IndustryComparisonSection
              industryGroup={result.industryGroup}
              fundType={result.fundType}
              pdPct={result.pdPct}
            />
          )}

          <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-800">주요 판정 사유</h2>
            <ReasonBars reasons={result.reasons} />
            <p className="mt-3 text-xs text-slate-400">
              빨강 = 위험 증가 요인, 파랑 = 위험 감소(긍정) 요인
            </p>
          </section>
        </>
      ) : (
        /* 결과 자리를 비워두지 않고 진행 상태를 알린다 — 비교 섹션은 아래에서 이미 보인다 */
        <ScoringStatusBanner pending={pending} error={scoreError} notFound={notFound} />
      )}

      {/* 업종 평균 대비 내 조건 비교 + 추천 + 자금유형 현황 */}
      {match && <BaselineComparison match={match} />}

      {/* 다음 행동 */}
      <section className="mt-4 grid gap-3 sm:grid-cols-3">
        <ActionCard title="재신청 안내" desc="조건 변경 후 다시 확인할 수 있습니다.">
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
            disabled={!result}
            className="text-sm font-semibold text-slate-700 hover:underline disabled:text-slate-300 disabled:hover:no-underline"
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
        본 화면의 심사 결과는 체험용이며 실제 심사 결과가 아닙니다. 비교에 쓰인 통계는{" "}
        <strong>실제로 승인·실행된 대출만 모은 것</strong>으로 거절된 신청은 포함되지 않으며,
        표시된 비교·추천은 통계적 경향을 보여주는 것이라 심사 결과를 예측·보장하지 않습니다.
        신청인은 심사 결과에 대해 설명을 요구하고 이의를 제기할 권리가 있습니다.
      </footer>
    </div>
  );
}

/** 심사 진행 상태 — 결과가 아직 없을 때 판정 섹션 자리에 들어간다 */
function ScoringStatusBanner({
  pending,
  error,
  notFound,
}: {
  pending: boolean;
  error: string | null;
  notFound: boolean;
}) {
  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-4 text-sm text-rose-700">
        심사 중 오류가 발생했습니다: {error}
      </div>
    );
  }
  if (notFound) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-600">
        심사 결과를 찾을 수 없습니다. 아래 비교 결과만 표시합니다.
      </div>
    );
  }
  if (pending) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-600">
        <div className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" />
        <span>
          심사 중입니다 — 결과가 나오는 대로 이 화면에 자동으로 표시됩니다. 그동안 아래
          비교 결과를 먼저 확인해 보세요.
        </span>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-600">
      심사 결과 없이 업종 평균 비교만 표시합니다.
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
    tone === "bad" ? "text-rose-600" : tone === "good" ? "text-emerald-600" : "text-slate-900";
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

/** 업종 PD 분포 대비 현재 값 위치 — 모델이 낸 PD가 있을 때만 의미가 있다 */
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
          위험도 분포에서 내 위치
        </h2>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
          <button
            onClick={() => setMode("industry")}
            className={`rounded-md px-2.5 py-1 font-medium ${
              mode === "industry" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
            }`}
          >
            업종 단위
          </button>
          <button
            onClick={() => setMode("industryFund")}
            disabled={!fundStat}
            className={`rounded-md px-2.5 py-1 font-medium disabled:opacity-40 ${
              mode === "industryFund" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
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
    <div className="flex min-h-[50vh] items-center justify-center text-slate-500">{children}</div>
  );
}
