/**
 * 결과 화면 (설계 §7.1-2). 통계 비교와 서버 심사 결과가 **같은 화면에 순차적으로** 채워진다.
 *
 * 렌더 순서: 접수 안내 → (결과 도착 시) 심사 트랙·PD·위험요인 → 신청 정보 → 업종 평균 대비 비교 →
 *           추천 → 자금유형 현황 → 권리 고지
 *
 * 핵심 제약: **비교 섹션은 모델 서버·Supabase 가용성과 무관하게 보여야 한다.**
 * 데이터 출처 2단 폴백 — ① nav state(첫 렌더) → ② new_applications.input_query(새로고침).
 * localStorage는 쓰지 않는다(설계 §11).
 */
import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { resolveCase } from "../adapters/resolve";
import {
  DECISION_LABEL,
  STALE_PENDING_MINUTES,
  type StaffDecision,
} from "../adapters/applications";
import { stubStateAdapter } from "../adapters/state";
import { getDetailMatch } from "../adapters/detailStats";
import type {
  CaseOutcome,
  CaseResult,
  DetailMatchResult,
  DistributionStat,
  ScoringRequest,
} from "../domain/types";
import type { ResultOrigin } from "../adapters/resolve";
import { matchQueryOf } from "../domain/query";
import {
  HUMAN_REVIEW_NOTICE,
  OUTCOME_STYLE,
  PAST_CASE_NOTICE,
  REVIEW_TRACK_STYLE,
} from "../domain/constants";
import { composeTrackNotice } from "../domain/notice";
import { contributionsAsReasons, defaultedFactors } from "../domain/pipeline";
import type { RiskBandShare } from "../domain/stats";
import { staticStatsAdapter } from "../adapters/stats";
import RiskSpectrum from "../components/RiskSpectrum";
import ReasonBars from "../components/ReasonBars";
import DistributionChart from "../components/DistributionChart";
import BaselineComparison from "../components/BaselineComparison";
import TrackBadge from "../components/TrackBadge";
import { surnameOnly } from "../lib/mask";
import { getIndustryStat, getIndustryFundStat } from "../adapters/industryStats";
import { comparePosition } from "../lib/comparePosition";
import { useProgressStep } from "../components/AppShell";

interface NavState {
  match?: DetailMatchResult;
  applied?: boolean;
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
  const [queuePosition, setQueuePosition] = useState<number | null>(null);
  const [pendingSince, setPendingSince] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  // 과거 실행 건인지 체험 접수건인지 — 라벨을 고르는 기준이다(설계 §9.3 ⑨)
  const [origin, setOrigin] = useState<ResultOrigin>("application");
  const [outcome, setOutcome] = useState<CaseOutcome | null>(null);
  const [scoreError, setScoreError] = useState<string | null>(null);
  const [appealMsg, setAppealMsg] = useState<string | null>(null);
  // 안내문의 "과거 이 구간의 실제 결말"에 쓴다. 못 읽으면 그 문장만 빠진다(수치를 만들지 않는다).
  const [bands, setBands] = useState<RiskBandShare[] | null>(null);
  // 어떤 요인이 기본값으로 계산됐는지 판단하는 폴백 근거(설계 §9.3 ⑭).
  // 모델 서버가 `appliedDefaults`를 실어 주면 그쪽이 정본이 된다.
  const [inputQuery, setInputQuery] = useState<ScoringRequest | null>(null);
  /**
   * 폴링을 멈춘 상태. 모형 서버가 응답하지 않으면 3초마다 영원히 두드려 봐야 소용이 없고
   * 서버가 살아날 때 부하만 늘린다. 대신 [다시 확인] 버튼으로 사용자가 직접 재시도한다.
   */
  /** 담당자 최종 결정 — 있으면 트랙보다 이것이 우선 표시된다 */
  const [decision, setDecision] = useState<StaffDecision | null>(null);
  const [pollStopped, setPollStopped] = useState(false);
  /** [다시 확인]을 누르면 올라가 폴링 effect를 처음부터 다시 돌린다 */
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    staticStatsAdapter
      .getStats()
      .then((s) => setBands(s.riskBands))
      .catch(() => setBands(null));
  }, []);

  useEffect(() => {
    // 라우트가 /result/:lookupId 하나뿐이라 실제로는 항상 존재한다(방어적 가드).
    if (!lookupId) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    /** nav state가 없을 때(새로고침 등) 저장된 조건으로 비교를 복원한다 */
    async function restoreMatch(inputQuery?: ScoringRequest) {
      if (!inputQuery) return;
      const q = matchQueryOf(inputQuery);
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
        setOrigin(outcome.origin);
        setOutcome(outcome.outcome ?? null);
        setDecision(outcome.decision ?? null);
        setInputQuery(outcome.inputQuery ?? null);
        setPending(false);
        if (!navState.match) void restoreMatch(outcome.inputQuery);
      } else if (outcome.kind === "pending") {
        setPending(true);
        setQueuePosition(outcome.queuePosition);
        setPendingSince(outcome.createdAt);
        setInputQuery(outcome.inputQuery ?? null);
        if (!navState.match) void restoreMatch(outcome.inputQuery);
        /*
          접수 후 STALE_PENDING_MINUTES가 지나도 결과가 없으면 **폴링을 멈춘다.**
          지금 프로덕션에 3.4일 된 pending이 13건 있는데, 그 화면들은 3초마다 무한히
          질의하고 있었다. 서버가 죽은 동안 부하만 늘리고 사용자에게 주는 정보는 없다.
          늦게 도착한 콜백은 DB에 반영되므로 [다시 확인]이나 재방문으로 볼 수 있다.
        */
        const elapsedMin = (Date.now() - new Date(outcome.createdAt).getTime()) / 60_000;
        if (elapsedMin >= STALE_PENDING_MINUTES) {
          setPollStopped(true);
        } else {
          setPollStopped(false);
          timer = setTimeout(poll, 3000);
        }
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
  }, [lookupId, retryTick]);

  /*
    우측 패널 단계 — 담당자가 결정하면 **6단계(최종 결정)까지 간다.**
    예전에는 result만 보고 5로 고정해서, 담당자가 승인·거절을 눌러도 신청자 화면은
    영원히 "담당자 검토 중"이었다. 6단계는 도달 불가능한 단계였다.
  */
  useProgressStep(decision ? 6 : result ? 5 : 4);

  async function handleAppeal() {
    if (!result) return;
    const res = await stubStateAdapter.submitAppeal({
      lookupId: result.lookupId,
      reasonText: "(체험판) 이의제기 절차 안내 요청",
    });
    setAppealMsg(res.message);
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

  const v = result ? REVIEW_TRACK_STYLE[result.verdict] : null;
  const isPastCase = origin === "pastCase";
  // 신규 접수건 안내문은 웹이 조립한다 — 모델 원문에 "지원이 어렵습니다"가 들어 있다(§9.3 ⑫)
  const notice = result && !isPastCase ? composeTrackNotice(result, bands) : null;
  /*
    기본값으로 계산된 요인 — **과거 건에는 계산하지 않는다.**
    대표 사례 6건은 `client_results`라 8요인이 전부 실측이다. 여기서 안 막으면
    "기본값으로 계산됐다"는 거짓말이 과거 건에 붙는다(설계 §9.3 ⑨·⑫와 같은 누출).
  */
  const defaulted = result && !isPastCase ? defaultedFactors(inputQuery) : [];
  const measureLine = result
    ? `예측 위험도 ${result.pdPct.toFixed(2)}% (${result.grade}등급) · 허용 기준선 ${result.thresholdPct.toFixed(1)}%`
    : "";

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

      {/* 심사 트랙 + 안내문 — 서버 계산이 끝나야 채워진다 */}
      {result && v ? (
        <>
          {isPastCase ? (
            /*
              과거 실행 건 — **모형이 생성한 안내문을 쓰지 않는다.**
              이 건은 이미 승인·실행이 끝났고, 원문("이번 심사에서는 지원이 어렵습니다")은
              사실과 다르다. 트랙 라벨은 시제를 밝혀("지금 기준: 정밀심사 구간") 붙이고,
              실행 후 실제 결말을 함께 보여준다(설계 §9.3 ⑨).
            */
            <section className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <TrackBadge verdict={result.verdict} mode="past" showHint />
                {outcome && (
                  <span
                    className={`rounded-full px-3 py-1 text-sm font-bold ${
                      outcome.defaulted
                        ? OUTCOME_STYLE.defaulted.badge
                        : OUTCOME_STYLE.normal.badge
                    }`}
                  >
                    실제: {outcome.label}
                  </span>
                )}
                <span className="text-xs text-slate-500">조회번호 {result.lookupId}</span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-700">{PAST_CASE_NOTICE}</p>
              {outcome && (
                <p className="mt-3 rounded-lg bg-white/70 px-3 py-2.5 text-xs leading-relaxed text-slate-600">
                  {outcome.modelAgreed
                    ? "모형이 본 위험도와 실제 결말이 같은 방향이었던 건입니다."
                    : "모형이 본 위험도와 실제 결말이 어긋난 건입니다 — 모형은 참고 자료일 뿐이고, 그래서 최종 결정은 담당자가 직접 합니다."}
                </p>
              )}
            </section>
          ) : (
            <section
              className={`rounded-xl border p-5 ${decision ? DECISION_STYLE[decision].banner : v.banner}`}
            >
              {/*
                담당자 결정이 있으면 **그것이 머리에 온다.** 트랙은 "얼마나 자세히 볼지"였고
                이건 실제 결론이다 — 둘을 나란히 두면 무엇이 최종인지 흐려진다.
              */}
              <div className="flex flex-wrap items-center gap-2">
                {decision ? (
                  <span
                    className={`rounded-full px-3 py-1 text-sm font-bold ${DECISION_STYLE[decision].badge}`}
                  >
                    담당자 결정: {DECISION_LABEL[decision]}
                  </span>
                ) : (
                  <TrackBadge verdict={result.verdict} mode="new" showHint />
                )}
                <span className="text-xs text-slate-500">조회번호 {result.lookupId}</span>
              </div>
              {/*
                **모형이 생성한 `noticeText`는 렌더하지 않는다.** 원문에
                "지원 가능 기준을 충족하였습니다" / "이번 심사에서는 지원이 어렵습니다" /
                "자동 판정 경계 구간"이 들어 있어(serving_table2.py:180-188) 배지를 트랙으로
                고쳐도 본문이 판정을 말해 버린다. 구조화 필드로 다시 조립한다(설계 §9.3 ⑫).
                트랙 배정을 기준선 비교로 설명하지 않는 이유는 notice.ts 주석 참조(§9.3 ⑬).
              */}
              {decision ? (
                <>
                  <p className="mt-3 text-sm leading-relaxed text-slate-700">
                    담당자가 서류와 사업 상황을 직접 확인하고 내린 결정입니다.
                  </p>
                  {/*
                    트랙과 결정이 어긋난 건은 그 사실을 말한다 — 대표 사례의 modelAgreed
                    문구와 같은 취지다. "모형은 참고 자료일 뿐"이 문구가 아니라 사례로 드러난다.
                  */}
                  <p className="mt-2 rounded-lg bg-white/70 px-3 py-2.5 text-xs leading-relaxed text-slate-600">
                    모형은 이 건을 <strong>{v.track}</strong> 트랙으로 보았고
                    {decisionMatchesTrack(result.verdict, decision)
                      ? ", 담당자 결정도 같은 방향이었습니다."
                      : ", 담당자 결정은 그와 다른 방향이었습니다 — 모형이 보지 못한 사정이 있었다는 뜻입니다."}
                  </p>
                  <p className="mt-2 text-xs tabular-nums text-slate-500">{measureLine}</p>
                </>
              ) : (
                notice && (
                  <>
                    <p className="mt-3 text-base font-bold text-slate-800">{notice.headline}</p>
                    <p className="mt-1 text-sm leading-relaxed text-slate-700">{notice.body}</p>
                    <p className="mt-2 text-xs tabular-nums text-slate-500">{notice.measure}</p>
                    {notice.precedent && (
                      <p className="mt-2 text-xs leading-relaxed text-slate-500">
                        {notice.precedent}
                      </p>
                    )}
                  </>
                )
              )}
              {/* 결정 전에만 "아직 최종이 아니다"를 강조한다 — 결정 후에는 사실이 아니다 */}
              {!decision && (
                <p className="mt-3 flex gap-2 rounded-lg bg-white/70 px-3 py-2.5 text-xs leading-relaxed text-slate-600">
                  <span aria-hidden>👤</span>
                  <span>{HUMAN_REVIEW_NOTICE}</span>
                </p>
              )}
            </section>
          )}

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
            <h2 className="mb-3 text-sm font-semibold text-slate-800">주요 위험 요인</h2>
            {/*
              입력하지 않아 모집단 기본값이 쓰인 요인을 밝힌다. 이 안내가 없으면 8개를
              나열해 놓고 절반만 보낸 상태가 개인화된 설명처럼 읽힌다(설계 §9.3 ⑭).
              **모두 입력했으면 나오지 않는다** — 빈 경고를 상시 노출하지 않는다.
            */}
            {defaulted.length > 0 && (
              <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
                <strong>{defaulted.join(" · ")}</strong>은(는) 입력하지 않으셔서 전체 신청자의
                중앙값으로 계산됐습니다. 조건을 다시 입력할 때 &quot;더 정확하게 보기&quot;에
                채우시면 이 요인들도 본인 값으로 반영됩니다.
              </p>
            )}
            <ReasonBars reasons={result.reasons} />
            <p className="mt-3 text-xs text-slate-400">
              빨강 = 위험 증가 요인, 파랑 = 위험 감소(긍정) 요인
            </p>
            {/* 모형이 낸 8개 기여도 전체 — 위 3건은 이 값을 절대값 순으로 자른 것이다 */}
            {result.contributions && (
              <details className="mt-4 border-t border-slate-100 pt-3">
                <summary className="cursor-pointer text-xs font-medium text-slate-500 hover:text-slate-700">
                  모형이 본 8개 요인 전체 보기
                </summary>
                <div className="mt-3">
                  <ReasonBars reasons={contributionsAsReasons(result.contributions)} />
                  <p className="mt-3 text-xs leading-relaxed text-slate-400">
                    위 3건은 이 8개를 영향이 큰 순으로 자른 것입니다.{" "}
                    <strong>0.00%p는 정보가 없다는 뜻이 아니라</strong> 그 요인이 이 건의
                    위험도를 올리지도 내리지도 않았다는 뜻입니다.
                  </p>
                </div>
              </details>
            )}
          </section>
        </>
      ) : (
        /* 결과 자리를 비워두지 않고 진행 상태를 알린다 — 비교 섹션은 아래에서 이미 보인다 */
        <ScoringStatusBanner
          pending={pending}
          pollStopped={pollStopped}
          onRetry={() => setRetryTick((t) => t + 1)}
          error={scoreError}
          notFound={notFound}
          queuePosition={queuePosition}
          pendingSince={pendingSince}
        />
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
        <ActionCard title="결과 설명서" desc="트랙 배정 근거를 문서로 확인합니다.">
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

      {/*
        하단 고지 — 과거 건과 신규 접수건은 고지 내용이 다르다.
        과거 건에는 심사 절차 자체가 달랐으므로 트랙을 현재형으로 말하면 안 된다.
      */}
      <footer className="mt-8 rounded-lg bg-slate-100 px-4 py-4 text-xs leading-relaxed text-slate-500">
        {isPastCase ? (
          <>
            <strong>이 건은 과거에 승인·실행된 대출입니다.</strong> 화면의 심사 트랙은 모형이
            사후에 다시 평가해 지금 기준으로 환산한 구간이고, 함께 표시된 결말은 실행 이후
            실제로 관측된 사실입니다. 당시 심사가 이 트랙 체계로 이뤄진 것은 아니며, 어떤
            판정이 있었는지는 이 데이터에 들어 있지 않습니다.
          </>
        ) : decision ? (
          <>
            <strong>이 결과는 담당자가 직접 내린 결정입니다.</strong> 모형이 배정한 심사
            트랙은 담당자가 참고한 자료 중 하나였습니다. 결정에 대해 설명을 요구하고 이의를
            제기할 권리가 있습니다.
          </>
        ) : (
          <>
            <strong>모형은 지원 여부를 결정하지 않습니다.</strong> 모형이 하는 일은 담당자가
            어느 정도로 자세히 볼지를 나누는 것(신속 / 일반 / 정밀 심사)이고, 승인·거절은
            담당자가 서류를 직접 확인한 뒤 결정합니다. 정밀심사는 거절이 아니며, 신속심사도
            승인 확정이 아닙니다.
          </>
        )}
        <br />
        <br />
        본 화면은 체험용이며 실제 심사 결과가 아닙니다. 비교에 쓰인 통계는{" "}
        <strong>실제로 승인·실행된 대출만 모은 것</strong>으로 거절된 신청은 포함되지 않으며,
        표시된 비교·추천은 통계적 경향을 보여주는 것이라 심사 결과를 예측·보장하지 않습니다.
        신청인은 심사 결과에 대해 설명을 요구하고 이의를 제기할 권리가 있습니다.
      </footer>
    </div>
  );
}

/** 담당자 결정 배지 색 — 트랙 색과 구분되게 둔다(결정은 트랙이 아니다) */
const DECISION_STYLE: Record<StaffDecision, { banner: string; badge: string }> = {
  approved: { banner: "bg-emerald-50 border-emerald-300", badge: "bg-emerald-600 text-white" },
  rejected: { banner: "bg-rose-50 border-rose-300", badge: "bg-rose-600 text-white" },
  held: { banner: "bg-slate-50 border-slate-300", badge: "bg-slate-600 text-white" },
};

/**
 * 모형 트랙과 담당자 결정이 같은 방향인가.
 *
 * 신속심사(위험 낮게 봄) ↔ 승인, 정밀심사(위험 높게 봄) ↔ 거절이 "같은 방향"이다.
 * 일반심사와 보류는 방향이 없으므로 **일치로 보지 않는다** — 억지로 맞다고 말하면
 * 없는 인과를 만드는 것이다(설계 §9.3 ⑬).
 */
function decisionMatchesTrack(verdict: CaseResult["verdict"], decision: StaffDecision): boolean {
  if (decision === "approved") return verdict === "자동승인";
  if (decision === "rejected") return verdict === "자동거절";
  return false;
}

/** 이 시간을 넘기면 "평소보다 오래 걸린다"고 알린다 (건당 1분 기준의 여유값) */
const SLOW_WAIT_MINUTES = 5;

/** 심사 진행 상태 — 결과가 아직 없을 때 트랙 섹션 자리에 들어간다 */
function ScoringStatusBanner({
  pending,
  pollStopped,
  onRetry,
  error,
  notFound,
  queuePosition,
  pendingSince,
}: {
  pending: boolean;
  /** 자동 새로고침을 멈춘 상태 — 서버 응답이 지연되고 있다 */
  pollStopped: boolean;
  onRetry: () => void;
  error: string | null;
  notFound: boolean;
  /** 심사 대기 순번. null이면 순번 없이 표시한다 */
  queuePosition: number | null;
  /** 접수 시각(ISO) — 경과 시간 계산용 */
  pendingSince: string | null;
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
  const elapsedMin =
    pendingSince != null
      ? Math.floor((Date.now() - new Date(pendingSince).getTime()) / 60_000)
      : null;

  // 화면 문구는 SLOW_WAIT_MINUTES(5분)부터 바뀌고, 폴링은 STALE_PENDING_MINUTES(30분)에 멈춘다.
  // 둘을 나눈 이유: "오래 걸린다"는 알림은 일찍 줘야 하고, 자동 재시도는 늦게 포기해야 한다.
  const slow = elapsedMin != null && elapsedMin >= SLOW_WAIT_MINUTES;

  if (pending) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-600">
        <div className="flex flex-wrap items-center gap-2">
          <div className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" />
          <span className="font-semibold text-slate-700">심사 중</span>
          {/* 대기 순번 — 서버가 자기 큐 순번을 주기 시작하면 그 값으로 교체된다 */}
          {/* 정체된 건은 순번이 접수 시점 값이라 현재 상태를 말해주지 않는다 → 감춘다 */}
          {queuePosition != null && !slow && (
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700 tabular-nums">
              대기 {queuePosition}번째
            </span>
          )}
          {/*
            "예상 N분"처럼 완료 시점을 약속하지 않는다 — 모형 서버 처리량을 알 수 없고,
            서버가 응답하지 못하는 동안에도 카운트다운이 그럴듯하게 흘러가 거짓 기대를 만든다.
            대신 이미 일어난 사실(경과 시간)만 보여주고, 오래 걸리면 그 사실을 알린다.
          */}
          {elapsedMin != null && (
            <span className="text-xs tabular-nums text-slate-500">
              경과 {elapsedMin < 1 ? "1분 미만" : `${elapsedMin}분`}
            </span>
          )}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-500">
          모형 심사는 보통 건당 1분 정도 걸립니다. 결과가 나오는 대로 이 화면에 자동으로
          표시되며, 창을 닫아도 조회번호로 다시 확인할 수 있습니다. 그동안 아래 비교 결과를
          먼저 확인해 보세요.
        </p>
        {pollStopped ? (
          <div className="mt-2 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2.5 text-xs leading-relaxed text-orange-900">
            <p>
              <strong>모형 서버 응답이 지연되고 있습니다.</strong> 자동 새로고침을 멈췄습니다 —
              결과가 도착하면 저장되므로, 조회번호로 나중에 다시 확인하실 수 있습니다.
            </p>
            <button
              onClick={onRetry}
              className="mt-2 rounded-lg border border-orange-300 bg-white px-3 py-1.5 font-semibold text-orange-900 transition hover:bg-orange-100"
            >
              지금 다시 확인
            </button>
          </div>
        ) : (
          slow && (
            <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-700">
              평소보다 오래 걸리고 있습니다. 모형 서버가 응답하지 못하는 상태일 수 있습니다 —
              조회번호를 저장해 두시면 나중에 결과를 확인하실 수 있습니다.
            </p>
          )
        )}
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
