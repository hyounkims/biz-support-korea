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
import { useEffect, useRef, useState } from "react";
import { getLang, pick } from "../i18n/lang";
import { tr } from "../i18n/glossary";
import { resultDict } from "../i18n/dict/result";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { resolveCase } from "../adapters/resolve";
import {
  DECISION_LABEL,
  STALE_PENDING_MINUTES,
  type StaffDecision,
} from "../adapters/applications";
import ModelModeBadge from "../components/ModelModeBadge";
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
import { matchQueryOf, matchQueryWithOverrides, type ScoringExtras } from "../domain/query";
import {
  DECISION_STYLE,
  humanReviewNotice,
  OUTCOME_STYLE,
  pastCaseNotice,
  REVIEW_TRACK_STYLE,
} from "../domain/constants";
import { composeTrackNotice } from "../domain/notice";
import { contributionsAsReasons, defaultedFactors } from "../domain/pipeline";
import type { RiskBandShare, Stats } from "../domain/stats";
import { staticStatsAdapter } from "../adapters/stats";
import RiskSpectrum from "../components/RiskSpectrum";
import RiskThresholdBar from "../components/RiskThresholdBar";
import CounterfactualCard from "../components/CounterfactualCard";
import ReasonBars from "../components/ReasonBars";
import DistributionChart from "../components/DistributionChart";
import BaselineComparison from "../components/BaselineComparison";
import { recommendationText } from "../adapters/detailStats";
import TrackBadge from "../components/TrackBadge";
import ScoringWaitPanel from "../components/ScoringWaitPanel";
import ModelPredictionShell from "../components/ModelPredictionShell";
import ModelPerformance from "../components/ModelPerformance";
import { scrollToAnchor } from "../lib/scroll";
import { bizAgeYearsFromOpenedYm, extrasFromScoringRequest, wonToManwon } from "../domain/applyForm";
import UiButton from "../components/ui/Button";
import { getIndustryStat, getIndustryFundStat } from "../adapters/industryStats";
import { comparePosition } from "../lib/comparePosition";
import {
  useGoToApplyHandler,
  useGoToLandingHandler,
  useGoToPreviewHandler,
  useProgressStep,
  useStaffStepUnlocked,
} from "../components/AppShell";

interface NavState {
  match?: DetailMatchResult;
  applied?: boolean;
  /**
   * 방금 제출한 13개 입력(`/apply`에서 실어 보낸다) — "다시 심사받기"의 첫 렌더용 지름길.
   * 정본은 서버의 `input_query`다(새로고침하면 이 값은 사라진다, 설계 §11).
   */
  extras?: ScoringExtras;
}

export default function Result() {
  const { lookupId } = useParams<{ lookupId?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const navState = (location.state as NavState | null) ?? {};
  const t = pick(resultDict);

  const [result, setResult] = useState<CaseResult | null>(null);
  // 비교 결과는 nav state에서 먼저 받는다 — 접수 성공/실패와 무관하게 항상 존재한다.
  const [match, setMatch] = useState<DetailMatchResult | null>(navState.match ?? null);
  const [loading, setLoading] = useState(Boolean(lookupId));
  const [pending, setPending] = useState(false);
  // 영어 번역이 아직 준비 중인 결과(원문을 보여 주는 중)
  const [translationPending, setTranslationPending] = useState(false);
  const [pendingSince, setPendingSince] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  // 과거 실행 건인지 체험 접수건인지 — 라벨을 고르는 기준이다(설계 §9.3 ⑨)
  const [origin, setOrigin] = useState<ResultOrigin>("application");
  const [outcome, setOutcome] = useState<CaseOutcome | null>(null);
  const [scoreError, setScoreError] = useState<string | null>(null);
  // model-poll이 소재지 폴백 재제출을 썼는가 — 실제 대체 소재지는 밝히지 않고
  // "범위를 전체로 넓혔다"고만 안내한다(담당자 화면에는 실값이 보인다).
  const [regionFallbackApplied, setRegionFallbackApplied] = useState(false);
  const [appealMsg, setAppealMsg] = useState<string | null>(null);
  // 안내문의 "과거 이 구간의 실제 결말"에 쓴다. 못 읽으면 그 문장만 빠진다(수치를 만들지 않는다).
  const [bands, setBands] = useState<RiskBandShare[] | null>(null);
  /** 탭 ③(모형 성능)이 쓰는 전체 통계. 탭 ①·②는 bands만 쓴다 */
  const [stats, setStats] = useState<Stats | null>(null);
  const [tab, setTab] = useState<TabKey>("model");
  /**
   * 서버가 알려준 실제 대기 순번(`model-poll`이 5초 간격으로 DB에 적어 둔 값).
   * 없으면(null) `queueRank`(로컬 계산 순번)로 대체한다 — 실제 모델 서버는 이 값을
   * 거의/전혀 내려주지 않는다(2026-08-20 확인). 둘 다 없으면 큐 단계를 표시하지 않고
   * **바로 "모델 분석 중"으로 진행한다** — 로컬에서 지어낸 카운트다운으로 진행을 흉내
   * 내지 않는다(예전에는 여기서 mock 값을 썼다).
   */
  const [serverQueuePos, setServerQueuePos] = useState<number | null>(null);
  /** `model-poll`이 같은 5초 루프에서 계산해 둔 로컬 대기 순번 — `serverQueuePos`의 폴백 */
  const [queueRank, setQueueRank] = useState<number | null>(null);
  const [mockReadyAt, setMockReadyAt] = useState<string | null>(null);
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
  /**
   * 탭 바 앵커 — 탭을 옮길 때 문서 맨 위가 아니라 여기로 올린다. 맨 위로 올리면 접수 안내와
   * 신청 정보 요약을 매번 다시 지나쳐야 해서 정작 누른 탭이 화면 아래에 남는다.
   */
  const tabBarRef = useRef<HTMLDivElement>(null);
  /** 직전 폴에서 대기 중이었는가 — 결과 도착 순간을 판별한다(위 switchToModelTab 주석 참조) */
  const wasPendingRef = useRef(false);
  /** 현재 탭을 폴링 클로저에서도 최신값으로 읽기 위한 거울 */
  const tabRef = useRef<TabKey>(tab);
  tabRef.current = tab;
  /**
   * 대기 중에 다른 탭을 보고 있다가 결과가 도착하면 모델링 탭으로 되돌린다.
   *
   * 왜 필요한가: 대기 패널이 "기다리는 동안 통계 비교를 먼저 보기"로 사용자를 탭 ②로
   * 보내는데, **돌아올 길이 없었다**(`setTab("model")` 호출이 저장소 어디에도 없었다).
   * 결과가 와도 활성 탭은 그대로라, 기다리던 결과를 코앞에 두고 못 보는 상태가 됐다.
   *
   * 읽던 화면을 빼앗지 않도록 **대기 중이었다가 도착한 순간에만** 발동한다 — 이미 결과를
   * 본 뒤 사용자가 직접 통계 탭으로 간 경우에는 건드리지 않는다.
   */
  function switchToModelTab() {
    /*
      **이미 모델 탭이면 아무것도 하지 않는다.** 초기 탭이 "model"이라 탭을 한 번도 옮기지
      않은 사용자가 다수인데, 그들에게까지 스크롤을 옮기면 결과가 도착하는 순간 읽던 화면이
      멋대로 튄다. 전환이 실제로 일어날 때만 위치를 다시 잡는다.

      `tab` state가 아니라 ref로 읽는 이유: 이 함수는 폴링 effect(deps `[lookupId, retryTick]`)
      안에서 불리므로 클로저의 `tab`은 effect가 돌던 시점 값으로 굳어 있다.
    */
    if (tabRef.current === "model") return;
    setTab("model");
    // 탭 패널은 `hidden` 토글이라 세 탭이 스크롤을 공유한다 — 전환만 하면 엉뚱한 위치가 보인다.
    requestAnimationFrame(() => scrollToAnchor(tabBarRef.current));
  }

  /** 탭을 옮길 때는 항상 탭 바로 위치를 다시 잡는다(패널 높이가 달라 스크롤이 어긋난다) */
  function goToTab(next: TabKey) {
    setTab(next);
    requestAnimationFrame(() => scrollToAnchor(tabBarRef.current));
  }

  useEffect(() => {
    staticStatsAdapter
      .getStats()
      .then((s) => {
        setBands(s.riskBands);
        setStats(s);
      })
      .catch(() => setBands(null));
  }, []);

  useEffect(() => {
    // 라우트가 /result/:lookupId 하나뿐이라 실제로는 항상 존재한다(방어적 가드).
    if (!lookupId) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    // 번역 대기 중 재조회는 최대 2분까지만 — 처음 본 시각에서 센다
    let translationDeadline: number | null = null;
    const TRANSLATION_POLL_MS = 3000;
    const TRANSLATION_MAX_MS = 120_000;
    /** 번역이 아직이면 3초마다 다시 읽는다 */
    function scheduleTranslationPoll(pendingFlag: boolean) {
      if (!pendingFlag || getLang() !== "en") return;
      translationDeadline ??= Date.now() + TRANSLATION_MAX_MS;
      if (Date.now() >= translationDeadline) return;
      timer = setTimeout(poll, TRANSLATION_POLL_MS);
    }

    /**
     * nav state가 없을 때(새로고침·조회번호 직접 입력 등) 저장된 조건으로 비교를 복원한다.
     * 이때도 밴드 대표값(`matchQueryOf`가 그대로 옮기는 1단계 근사값)이 아니라 실제
     * 접수된 원금·매출·개업일자로 덮어써야 한다 — 아래 아래(`match`+`rescoreExtras`
     * effect)와 같은 이유다. `poll()`이 대기 중 3초마다 다시 부르므로 매번 새로 계산해도
     * 항상 같은 결과라 별도 "한 번만" 방지 장치가 필요 없다.
     */
    async function restoreMatch(inputQuery?: ScoringRequest) {
      if (!inputQuery) return;
      const q = matchQueryOf(inputQuery);
      if (!q) return;
      const overridden = matchQueryWithOverrides(q, {
        bizAgeYears: inputQuery.openedYm ? bizAgeYearsFromOpenedYm(inputQuery.openedYm) : null,
        salesManwon: inputQuery.salesY1Manwon ?? null,
        amountManwon: wonToManwon(inputQuery.principalWon ?? null),
      });
      const restored = await getDetailMatch(overridden);
      if (!cancelled && restored) setMatch(restored);
    }

    async function poll() {
      const outcome = await resolveCase(lookupId!);
      if (cancelled) return;
      setLoading(false);

      if (outcome.kind === "ready") {
        /*
          **직전까지 대기 중이었다면** 기다리던 결과가 방금 도착한 것이다 — 다른 탭을 보고
          있었더라도 모델링 탭으로 되돌린다. 처음부터 결과가 있던 경우(과거 사례·새로고침)에는
          화면을 건드리지 않는다.
          `pending` state가 아니라 ref로 판단하는 이유: setState 업데이터는 순수해야 해서
          그 안에서 탭 전환 같은 부수효과를 낼 수 없다(StrictMode에서 두 번 불린다).
        */
        if (wasPendingRef.current) {
          wasPendingRef.current = false;
          switchToModelTab();
        }
        setPending(false);
        setResult(outcome.result);
        setOrigin(outcome.origin);
        setOutcome(outcome.outcome ?? null);
        setDecision(outcome.decision ?? null);
        setInputQuery(outcome.inputQuery ?? null);
        setRegionFallbackApplied(Boolean(outcome.regionFallbackApplied));
        if (!navState.match) void restoreMatch(outcome.inputQuery);
        const tp = (outcome as { translationPending?: boolean }).translationPending === true;
        setTranslationPending(tp && getLang() === "en");
        scheduleTranslationPoll(tp);
      } else if (outcome.kind === "pending") {
        setPending(true);
        // 다음 폴에서 결과가 오면 "기다리다 도착했다"로 판단할 근거
        wasPendingRef.current = true;
        setRegionFallbackApplied(Boolean(outcome.regionFallbackApplied));
        /*
          화면에 보여주는 건 `serverQueuePosition ?? queueRank`다. 둘 다 `model-poll` 배치
          루프가 5초 간격으로 DB에 적어 둔 값을 이 3초 DB 폴링이 그대로 읽은 것이고
          (브라우저는 모델 서버에 직접 묻지 않는다, 설계 §5.2), 모델 서버가 준 실제 순번이
          최우선이지만 실제로는 거의/전혀 내려오지 않아(2026-08-20 확인) 우리 쪽에서 계산한
          `queueRank`가 사실상의 기본값이다. 둘 다 없으면(null) 큐 단계를 건너뛰고 바로
          "모델 분석 중"으로 보여준다.
        */
        setServerQueuePos(outcome.serverQueuePosition);
        setQueueRank(outcome.queueRank);
        setMockReadyAt(outcome.mockReadyAt ?? null);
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
        /*
          실패도 "기다리던 심사가 끝난" 순간이다 — 성공했을 때와 똑같이 모델 탭으로 되돌린다.
          안 그러면 통계 탭을 보던 사용자는 심사가 실패한 사실도, 재시도 버튼도 못 본다
          (그 버튼들이 전부 모델 탭 안에 있다).
        */
        if (wasPendingRef.current) {
          wasPendingRef.current = false;
          switchToModelTab();
        }
        setScoreError(outcome.message);
        setPending(false);
        setRegionFallbackApplied(Boolean(outcome.regionFallbackApplied));
        setInputQuery(outcome.inputQuery ?? null);
        if (!navState.match) void restoreMatch(outcome.inputQuery);
        const tp = (outcome as { translationPending?: boolean }).translationPending === true;
        setTranslationPending(tp && getLang() === "en");
        scheduleTranslationPoll(tp);
      } else {
        if (wasPendingRef.current) {
          wasPendingRef.current = false;
          switchToModelTab();
        }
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
    우측/좌측 패널 단계 — 결과가 와도 **4단계(모형 계산 및 결과)에 그대로 머문다**(요청 확인).
    화면(라우트)이 바뀌지 않는데 단계 번호만 5·6으로 앞서가면 "다른 화면으로 넘어갔나?"
    싶게 헷갈렸다. 대신 결과가 오면 5단계(담당자 검토)를 "이동 가능"으로만 켠다 — 좌측
    내비에서 그 항목을 누르면 모드 전환의 "담당자"를 누른 것과 같이 `/staff`로 이동한다.
  */
  useProgressStep(4);
  useStaffStepUnlocked(Boolean(result));

  async function handleAppeal() {
    if (!result) return;
    const res = await stubStateAdapter.submitAppeal({
      lookupId: result.lookupId,
      reasonText: t.appealReason,
    });
    setAppealMsg(res.message);
  }

  const isPastCase = origin === "pastCase";
  /*
    재심사 — 지난번 입력을 되살릴 재료.

    `inputQuery`는 서버에 저장된 요청(`new_applications.input_query`)이라 13개 입력을 전부
    담고 있다. nav state가 아니라 이쪽을 쓰는 이유: nav state는 새로고침 한 번에 사라지는데
    (설계 §11, localStorage 금지) 조회번호로 다시 들어온 사람도 재심사할 수 있어야 한다.
    과거 사례(`client_results`)는 남의 이력이라 재심사 대상이 아니다.
  */
  const rescoreExtras = isPastCase
    ? null
    : inputQuery
      ? extrasFromScoringRequest(inputQuery)
      : (navState.extras ?? null);
  /*
    **심사가 실패한 건에도 띄운다.** `result`를 조건에 걸면 정작 다시 받아야 할 사람
    (모형이 INFERENCE_FAILED를 낸 건 등)에게만 버튼이 안 뜬다 — 가장 필요한 경로다.
    아직 대기 중일 때는 띄우지 않는다(진행 중인 심사를 두고 또 넣게 만들 이유가 없다).
  */
  const rescoreDone = Boolean(result) || scoreError != null;
  const canRescore = Boolean(rescoreDone && !pending && match && rescoreExtras);

  /**
   * `match`를 실제 접수된 원금·매출·개업일자로 다시 만든다 — **막 접수하고 넘어온 경우**
   * (`navState.match`가 있어 위 폴링의 `restoreMatch`가 아예 돌지 않는 경로) 전용이다.
   * 이걸 안 하면 이 페이지 안의 "통계 비교" 탭도, 좌측 내비 "2. 유사 집단 비교"로
   * 돌아갔을 때도 1단계의 옛 근사값(예: 희망금액 1천만원)을 그대로 보여준다 — 3단계에서
   * 고친 값이 반영되지 않는 오류다. ref로 한 번만 막는 이유: `rescoreExtras`는 매 렌더
   * 새 객체라 그대로 의존성에 넣으면 매번 이 effect가 돌지만(비용은 없다), `setMatch`가
   * `match`를 바꾸므로 재적용을 막지 않으면 무한 루프가 된다. `restoreMatch` 경로와는
   * 서로 배타적이라(`navState.match` 유무로 갈린다) 두 곳이 같은 `match`를 놓고
   * 경합하지 않는다.
   */
  const appliedOverrideRef = useRef(false);
  useEffect(() => {
    if (appliedOverrideRef.current || !match || !rescoreExtras) return;
    appliedOverrideRef.current = true;
    const query = matchQueryWithOverrides(match.query, {
      bizAgeYears: rescoreExtras.openedYm ? bizAgeYearsFromOpenedYm(rescoreExtras.openedYm) : null,
      salesManwon: rescoreExtras.salesY1Manwon ?? null,
      amountManwon: wonToManwon(rescoreExtras.principalWon ?? null),
    });
    getDetailMatch(query)
      .then((updated) => updated && setMatch(updated))
      .catch(() => {});
  }, [match, rescoreExtras]);

  /** 13개 항목만 고쳐 다시 심사 — 업종·금액·신용평점 등 심사에 들어가는 값이 전부 여기 있다 */
  function goRescoreDetails() {
    if (!match || !rescoreExtras) return;
    navigate("/apply", {
      state: { match, region: rescoreExtras.region, extras: rescoreExtras },
    });
  }
  /** 통계 비교 조건(업력·연매출·희망금액)부터 다시 — 13개 입력은 그대로 이어진다 */
  function goRescoreConditions() {
    if (!match || !rescoreExtras) return;
    navigate("/start", {
      state: { prefill: match.query, region: rescoreExtras.region, extras: rescoreExtras },
    });
  }
  /**
   * 좌측 내비의 "2. 유사 집단 비교" — 통계 비교 화면을 지금 조건으로 다시 그린다.
   * `match`는 위 effect가 이미 실제 접수된 원금·매출·개업일자로 바꿔 둔 뒤라
   * 그대로 넘기면 된다(다시 계산할 필요 없다).
   */
  function goRescoreStats() {
    if (!match || !rescoreExtras) return;
    navigate("/preview", {
      state: { match, region: rescoreExtras.region, extras: rescoreExtras },
    });
  }
  /*
    좌측 내비의 1~3단계 핸들러 — 이미 있는 재심사 재구성 로직을 그대로 재사용한다. 훅은
    조건 없이 매 렌더 호출해야 하므로(rules-of-hooks) 위 정의들과 이 등록을 아래 이른
    반환(로딩·결과 없음)보다 먼저 둔다. `canRescore`가 대기 중·과거 사례를 이미 걸러내므로
    별도 조건을 더 얹지 않는다.
  */
  useGoToLandingHandler(canRescore ? goRescoreConditions : null);
  useGoToPreviewHandler(canRescore ? goRescoreStats : null);
  useGoToApplyHandler(canRescore ? goRescoreDetails : null);

  // 보여줄 것이 아무것도 없는 경우에만 전면 메시지를 띄운다.
  if (loading && !match) {
    return <CenterMsg>{t.loading}</CenterMsg>;
  }
  if (notFound && !match) {
    return (
      <CenterMsg>
        {t.notFoundMsg}{" "}
        <button onClick={() => navigate("/start")} className="underline">
          {t.toStart}
        </button>
      </CenterMsg>
    );
  }

  const v = result ? REVIEW_TRACK_STYLE[result.verdict] : null;
  // 신규 접수건 안내문은 웹이 조립한다 — 모델 원문에 "지원이 어렵습니다"가 들어 있다(§9.3 ⑫)
  const notice = result && !isPastCase ? composeTrackNotice(result, bands) : null;
  /*
    기본값으로 계산된 요인 — **과거 건에는 계산하지 않는다.**
    대표 사례 6건은 `client_results`라 8요인이 전부 실측이다. 여기서 안 막으면
    "기본값으로 계산됐다"는 거짓말이 과거 건에 붙는다(설계 §9.3 ⑨·⑫와 같은 누출).
  */
  const defaulted = result && !isPastCase ? defaultedFactors(inputQuery) : [];

  /** 경과 분 — 대기 패널과 상태 배너가 같은 값을 쓰게 상위에서 계산한다 */
  const elapsedMin =
    pendingSince != null
      ? Math.floor((Date.now() - new Date(pendingSince).getTime()) / 60_000)
      : null;
  /**
   * 화면에 보여줄 대기 순번 — 서버가 준 실제 값이 최우선이고, 없으면 우리 쪽 계산값
   * (`queueRank`)으로 대체한다. 둘 다 없으면 큐 단계를 표시하지 않는다.
   */
  const displayQueue = serverQueuePos ?? queueRank;
  const tabs = tabsFor(isPastCase);
  // 과거 건으로 진입했는데 통계 탭이 골라져 있으면(직전 화면의 상태) 첫 탭으로 되돌린다
  const activeTab = tabs.some((tb) => tb.key === tab) ? tab : "model";
  // 등급·기준선은 과거 사례에만 있다. 없으면 그 조각을 빼고 만든다(notice.ts와 같은 규칙).
  const measureLine = result
    ? [
        t.measure.pd(result.pdPct.toFixed(2)),
        result.grade ? t.measure.grade(result.grade) : null,
        result.riskPercentile != null ? t.measure.percentile(result.riskPercentile.toFixed(1)) : null,
        result.thresholdPct != null ? t.measure.threshold(result.thresholdPct.toFixed(1)) : null,
      ]
        .filter(Boolean)
        .join(t.measure.sep)
    : "";

  return (
    <div className="mx-auto max-w-2xl px-4 pb-8">
      {/*
        뒤로가기를 고정한다 — 결과 화면이 길어서 아래로 내려가면 되돌아갈 방법이 안 보였다.
        `top-0`: 화면 맨 위에 붙는다(상단 배지는 제거됨) —
        공공성 고지를 덮으면 안 된다(설계 §1.1-4). 인쇄 시에는 흐름에 되돌린다.
      */}
      <div className="sticky top-0 z-10 -mx-4 mb-4 border-b border-slate-200 bg-slate-50/95 px-4 py-3 backdrop-blur print:static print:border-0 print:bg-transparent">
        <button
          onClick={() => navigate("/start")}
          className="text-sm text-slate-400 hover:text-slate-600"
        >
          {t.backToStart}
        </button>
      </div>

      {/* 접수 안내 / 접수 실패 안내 */}
      {navState.applied && lookupId && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {t.appliedNoticePre} <strong className="font-mono">{lookupId}</strong>
          {t.appliedNoticePost}
        </div>
      )}

      {regionFallbackApplied && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          {t.regionFallback}
        </div>
      )}

      {translationPending && (
        <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
          {t.translationPending}
        </div>
      )}

      {/*
        신청 정보 요약 — **탭 밖**에 둔다. 어느 탭을 보고 있든 내 조건이 보여야 한다.
        결과가 없어도(심사 중) 입력값은 보여준다 — 모델 결과가 없다는 이유로 사용자가
        제출한 정보까지 가리지 않는다(설계 §9.3 ⑦).
      */}
      {result && (
        <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded-2xl border border-slate-200 bg-white p-5 text-sm sm:grid-cols-3">
          <Field label={t.field.industry} value={tr(result.industryName)} />
          <Field label={t.field.region} value={tr(result.region)} />
          <Field label={t.field.fundType} value={tr(result.fundType)} />
          <Field label={t.field.appliedDate} value={result.appliedDate} />
          <Field label={t.field.amount} value={t.manwon(result.amountManwon)} />
        </dl>
      )}

      {/*
        3탭 — 셋을 나눈 기준은 **데이터 출처와 가용성**이다.
          ① 모델링 예측 : 모델 서버가 줘야 채워진다 (없으면 대기 패널)
          ② 통계 비교   : 정적 JSON + 내 입력뿐이라 **항상** 채워져 있다 (설계 §7.1의 핵심 제약)
          ③ 모형 성능   : 정적 JSON. 담당자 화면과 같은 컴포넌트를 써 수치가 갈라지지 않는다
        탭으로 나누면 ②의 발견성이 떨어지므로 대기 패널에서 ②로 보내는 링크를 둔다.

        **대기 중에는 탭마다 상태를 적는다.** 예전에는 탭 바가 평상시와 완전히 같아서
        (배지도 스피너도 없이 라벨만) "지금 다른 탭을 볼 수 있다"는 게 전혀 드러나지 않았다.
        ①은 계산 중이고 ②③은 지금 바로 볼 수 있다는 사실 자체가 안내가 된다.
      */}
      <div
        ref={tabBarRef}
        role="tablist"
        className="mb-4 flex gap-1 rounded-2xl border border-slate-200 bg-slate-50 p-1"
      >
        {tabs.map((tb) => {
          const hint = tabHint(tb.key, { pending, pollStopped });
          return (
            <button
              key={tb.key}
              role="tab"
              aria-selected={activeTab === tb.key}
              onClick={() => {
                // 탭 패널이 `hidden` 토글이라 세 탭이 스크롤을 공유한다 — 탭 바로 올려 준다.
                goToTab(tb.key);
              }}
              className={`flex-1 rounded-lg px-2 py-2 text-sm font-medium transition ${
                activeTab === tb.key
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              <span className="flex flex-col items-center leading-tight">
                <span className="flex items-center gap-1">
                  {/* 계산 중인 탭에만 점이 뛴다 — 어디가 아직 안 됐는지 한눈에 */}
                  {hint?.busy && (
                    <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-brand-500" />
                  )}
                  {tb.label}
                </span>
                {hint && (
                  <span className={`text-[11px] font-normal ${hint.className}`}>{hint.text}</span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* ── 탭 ① 모델링 예측 ── */}
      <div hidden={activeTab !== "model"}>
      {/* 모형 서버 상태 배지(서버 미연결 등). MODEL_MODE=mock은 표시하지 않는다 */}
      {!isPastCase && (
        <div className="mb-4">
          <ModelModeBadge />
        </div>
      )}
      {result && v ? (
        <>
          {isPastCase ? (
            /*
              과거 실행 건 — **모형이 생성한 안내문을 쓰지 않는다.**
              이 건은 이미 승인·실행이 끝났고, 원문("이번 심사에서는 지원이 어렵습니다")은
              사실과 다르다. 트랙 라벨은 시제를 밝혀("지금 기준: 정밀심사 구간") 붙이고,
              실행 후 실제 결말을 함께 보여준다(설계 §9.3 ⑨).
            */
            <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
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
                    {t.actual(outcome.label)}
                  </span>
                )}
                <span className="text-xs text-slate-500">{t.lookupNo(result.lookupId)}</span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-700">{pastCaseNotice()}</p>
              {outcome && (
                <p className="mt-3 rounded-lg bg-white/70 px-3 py-2.5 text-xs leading-relaxed text-slate-600">
                  {outcome.modelAgreed ? t.modelAgreed : t.modelDisagreed}
                </p>
              )}
            </section>
          ) : (
            <section
              className={`rounded-2xl border p-5 ${decision ? DECISION_STYLE[decision].banner : v.banner}`}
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
                    {t.staffDecision(DECISION_LABEL[decision])}
                  </span>
                ) : (
                  <TrackBadge verdict={result.verdict} mode="new" showHint />
                )}
                <span className="text-xs text-slate-500">{t.lookupNo(result.lookupId)}</span>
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
                    {t.staffDecisionBody}
                  </p>
                  {/*
                    트랙과 결정이 어긋난 건은 그 사실을 말한다 — 대표 사례의 modelAgreed
                    문구와 같은 취지다. "모형은 참고 자료일 뿐"이 문구가 아니라 사례로 드러난다.
                  */}
                  <p className="mt-2 rounded-lg bg-white/70 px-3 py-2.5 text-xs leading-relaxed text-slate-600">
                    {t.modelSawPre} <strong>{v.track}</strong> {t.modelSawPost}
                    {decisionMatchesTrack(result.verdict, decision) ? t.decisionSame : t.decisionDiff}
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
                  <span>{humanReviewNotice()}</span>
                </p>
              )}
            </section>
          )}

          {/*
            등급 스펙트럼은 `grade`·`thresholdPct`가 있을 때만 그린다 — 둘 다 과거 사례
            (`client_results`)에만 있는 값이고, 실제 모델 서버는 주지 않는다.
            없는 값을 파생해 그리면 근거 없는 등급이 된다(설계 §9.3 ⑬과 같은 부류).
          */}
          {result.grade && result.thresholdPct != null && (
            <>
              <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="mb-3 text-xl font-bold text-brand-700">{t.riskGrade}</h2>
                <RiskSpectrum
                  grade={result.grade}
                  pdPct={result.pdPct}
                  thresholdPct={result.thresholdPct}
                />
              </section>

              <section className="mt-4 grid grid-cols-2 gap-3">
                <Stat label={t.predictedRisk} value={`${result.pdPct.toFixed(2)}%`} />
                <Stat
                  label={t.vsThreshold}
                  value={`${result.pdPct - result.thresholdPct >= 0 ? "+" : ""}${(
                    result.pdPct - result.thresholdPct
                  ).toFixed(2)}%p`}
                  tone={result.pdPct - result.thresholdPct > 0 ? "bad" : "good"}
                />
              </section>
            </>
          )}

          {/*
            등급이 없는 결과(모델 서버)는 경계값 막대로 위치를 말한다. 경계값(caution/risk
            threshold)까지 있으면 막대로, 없으면(옛 응답 등) 기존 숫자 두 개로 폴백한다.
          */}
          {!result.grade &&
            (result.cautionThresholdPct != null && result.riskThresholdPct != null ? (
              <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="mb-3 text-xl font-bold text-brand-700">{t.predictedRisk}</h2>
                <RiskThresholdBar
                  pdPct={result.pdPct}
                  cautionThresholdPct={result.cautionThresholdPct}
                  riskThresholdPct={result.riskThresholdPct}
                />
              </section>
            ) : (
              <section className="mt-4 grid grid-cols-2 gap-3">
                <Stat label={t.predictedRisk} value={`${result.pdPct.toFixed(2)}%`} />
                {result.riskPercentile != null && (
                  <Stat
                    label={t.positionOverall}
                    value={t.topPct(result.riskPercentile.toFixed(1))}
                  />
                )}
              </section>
            ))}

          {result.industryGroup && (
            <IndustryComparisonSection
              industryGroup={result.industryGroup}
              fundType={result.fundType}
              pdPct={result.pdPct}
            />
          )}

          <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-xl font-bold text-brand-700">{t.keyFactors}</h2>
            {/*
              입력하지 않아 모집단 기본값이 쓰인 요인을 밝힌다. 이 안내가 없으면 8개를
              나열해 놓고 절반만 보낸 상태가 개인화된 설명처럼 읽힌다(설계 §9.3 ⑭).
              **모두 입력했으면 나오지 않는다** — 빈 경고를 상시 노출하지 않는다.
            */}
            {defaulted.length > 0 && (
              <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
                {t.defaultedPre}
                <strong>{defaulted.map((d) => tr(d)).join(" · ")}</strong>
                {t.defaultedTail(defaulted[defaulted.length - 1])}
              </p>
            )}
            {/*
              막대가 없으면 범례도 함께 감춘다 — 예전에는 `reasons`가 비어도 제목과 범례가
              남아 "빨강/파랑" 설명만 떠 있는 빈 껍데기가 됐다. 빈 이유를 말로 적는다.
              **"기여도가 0"이라고 쓰면 안 된다** — 0은 결측이 아니라 "영향 없음"이다(types.ts).
            */}
            {result.reasons.length > 0 ? (
              <>
                <ReasonBars reasons={result.reasons} />
                <p className="mt-3 text-xs text-slate-400">
                  {t.legendPre}
                  <strong>{t.legendPp}</strong>
                  {t.legendPost}
                </p>
              </>
            ) : (
              <p className="text-xs leading-relaxed text-slate-500">
                {t.noReasons}
              </p>
            )}
            {/* 모형이 낸 8개 기여도 전체 — 위 3건은 이 값을 절대값 순으로 자른 것이다 */}
            {result.contributions && (
              <details className="mt-4 border-t border-slate-100 pt-3">
                <summary className="cursor-pointer text-xs font-medium text-slate-500 hover:text-slate-700">
                  {t.allFactors}
                </summary>
                <div className="mt-3">
                  <ReasonBars reasons={contributionsAsReasons(result.contributions)} />
                  <p className="mt-3 text-xs leading-relaxed text-slate-400">
                    {t.allFactorsNote1}
                    <strong>{t.allFactorsNoteStrong}</strong>
                    {t.allFactorsNote2}
                  </p>
                </div>
              </details>
            )}
          </section>

          <CounterfactualCard
            counterfactual={result.counterfactual}
            variant="applicant"
            /* mock 결과에 한해 유사집단 비교의 보완점을 함께 보여준다 */
            peerTips={
              result.isMock && match
                ? match.recommendations.map((r) => recommendationText(r, match)).filter((x) => x.detail)
                : undefined
            }
          />
        </>
      ) : scoreError || notFound ? (
        <ScoringStatusBanner error={scoreError} notFound={notFound} />
      ) : displayQueue != null && displayQueue > 0 ? (
        /* 서버가 실제 대기 순번을 줬을 때만 이 단계를 보여준다 */
        <ScoringWaitPanel
          queuePosition={displayQueue}
          mockReadyAt={mockReadyAt}
          elapsedMin={elapsedMin}
          pollStopped={pollStopped}
          onRetry={() => setRetryTick((t) => t + 1)}
          onSeeStats={() => goToTab("stats")}
        />
      ) : pending && !pollStopped ? (
        /* 대기 순번이 없으면(대부분의 경우) 곧장 이 단계로 — 접수하면 바로 심사를 받는다 */
        <ScoringWaitPanel
          queuePosition={0}
          mockReadyAt={mockReadyAt}
          elapsedMin={elapsedMin}
          pollStopped={false}
          onRetry={() => setRetryTick((t) => t + 1)}
          onSeeStats={() => goToTab("stats")}
        />
      ) : lookupId ? (
        /*
          정체 또는 결과 없음 — 껍데기가 자리를 지킨다.
          모형 서버 미연결 상태를 숨기지 않는다(다음 단계에서 실제 내용으로 교체).
        */
        <ModelPredictionShell
          lookupId={lookupId}
          stalled={pollStopped}
          onRetry={() => setRetryTick((t) => t + 1)}
          onSeeStats={() => goToTab("stats")}
        />
      ) : null}
      </div>

      {/* ── 탭 ② 통계 비교 — 심사 상태와 무관하게 항상 채워져 있다 (신규 건 전용) ── */}
      {!isPastCase && (
        <div hidden={activeTab !== "stats"}>
          {match ? (
            <BaselineComparison match={match} />
          ) : (
            <p className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
              {t.noMatch}
            </p>
          )}
        </div>
      )}

      {/* ── 탭 ③ 모형 성능 — 담당자 모니터링 통계와 같은 컴포넌트 ── */}
      <div hidden={activeTab !== "perf"}>
        {stats ? (
          <>
            <p className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600">
              {t.perfIntroPre}
              <strong>{t.perfIntroStrong}</strong>
              {t.perfIntroMid}
              {t.perfIntroCount(stats.total.toLocaleString())}
              {t.perfIntroPost}
            </p>
            <ModelPerformance s={stats} />
          </>
        ) : (
          <p className="text-slate-400">{t.loading}</p>
        )}
      </div>

      {/*
        다시 심사받기 — 눈에 띄는 자리에 따로 둔다.

        예전에는 아래 "재신청 안내" 카드의 작은 링크가 전부였고, 그마저 state 없이 첫 화면으로
        보내서 **13개 입력이 통째로 사라졌다.** 조건 하나만 바꿔 보려던 사람이 신용평점부터
        다시 채워야 했다. 지금은 지난 입력을 그대로 들고 가고, 어디부터 고칠지 두 갈래로 나눈다.
        심사 결과가 있을 때만 보인다(과거 사례는 남의 이력이라 대상이 아니다).
      */}
      {canRescore && (
        <section className="mt-4 rounded-2xl border border-brand-200 bg-brand-50 p-5">
          <h2 className="text-sm font-semibold text-slate-800">
            {scoreError ? t.rescoreTitleError : t.rescoreTitle}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {scoreError ? t.rescoreDescError : t.rescoreDesc}
            {!scoreError && t.rescoreDescNew}
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <UiButton onClick={goRescoreDetails} size="lg">
              {t.rescoreDetails}
            </UiButton>
            <UiButton onClick={goRescoreConditions} variant="secondary" size="lg">
              {t.rescoreConditions}
            </UiButton>
          </div>
        </section>
      )}

      {/* 다음 행동 */}
      <section className="mt-4 grid gap-3 sm:grid-cols-3">
        <ActionCard title={t.actions.reapplyTitle} desc={t.actions.reapplyDesc}>
          <button
            /* 지난 입력을 들고 갈 수 있으면 그렇게 한다 — state 없이 보내면 전부 날아간다 */
            onClick={() => (canRescore ? goRescoreConditions() : navigate("/start"))}
            className="text-sm font-semibold text-slate-700 hover:underline"
          >
            {t.actions.reapplyBtn}
          </button>
        </ActionCard>
        <ActionCard title={t.actions.explainTitle} desc={t.actions.explainDesc}>
          <button
            onClick={() => window.print()}
            className="text-sm font-semibold text-slate-700 hover:underline"
          >
            {t.actions.explainBtn}
          </button>
        </ActionCard>
        <ActionCard title={t.actions.appealTitle} desc={t.actions.appealDesc}>
          <button
            onClick={handleAppeal}
            disabled={!result}
            className="text-sm font-semibold text-slate-700 hover:underline disabled:text-slate-300 disabled:hover:no-underline"
          >
            {t.actions.appealBtn}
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
            <strong>{t.footerPastStrong}</strong>
            {t.footerPast}
          </>
        ) : decision ? (
          <>
            <strong>{t.footerDecisionStrong}</strong>
            {t.footerDecision}
          </>
        ) : (
          <>
            <strong>{t.footerModelStrong}</strong>
            {t.footerModel}
          </>
        )}
        <br />
        <br />
        {t.footerCommonPre}
        <strong>{t.footerCommonStrong}</strong>
        {t.footerCommonPost}
      </footer>
    </div>
  );
}

/**
 * 탭 3개 — 나눈 기준은 **데이터 출처와 가용성**이다.
 * 순서가 중요하다: 심사를 받으러 온 사람이 가장 먼저 볼 것이 ①이다.
 */
type TabKey = "model" | "stats" | "perf";

/**
 * 탭 목록은 **대상에 따라 다르다.**
 *
 * 통계 비교 탭의 내용은 "같은 조건 집단의 평균 대비 **내 조건**"이다. 과거 사례를 볼 때는
 * 비교할 "내 조건"이 없어(그 건은 남의 조건이고 `inputQuery`도 없다) 빈 탭이 된다 —
 * 빈 탭을 두면 고장난 것처럼 보이므로 아예 내보내지 않는다.
 *
 * 첫 탭 라벨도 다르다: 신규 건은 앞으로의 **예측**이고, 과거 건은 모형이 사후에 다시
 * 매긴 **평가**다. 같은 라벨을 쓰면 과거 건이 지금 예측된 것처럼 읽힌다(§9.3 ⑨와 같은 부류).
 */
function tabsFor(isPastCase: boolean): { key: TabKey; label: string }[] {
  const t = pick(resultDict);
  return isPastCase
    ? [
        { key: "model", label: t.tabs.pastModel },
        { key: "perf", label: t.tabs.perf },
      ]
    : [
        { key: "model", label: t.tabs.model },
        { key: "stats", label: t.tabs.stats },
        { key: "perf", label: t.tabs.perf },
      ];
}

/**
 * 대기 중 탭 라벨 아래 붙는 한 줄 — "지금 무엇을 볼 수 있는가"를 탭 바 자체가 말하게 한다.
 *
 * 심사가 끝나면 전부 사라진다(`null`) — 볼 수 있는 게 당연해진 뒤에도 안내가 남아 있으면
 * 글자만 늘어난다. 결과가 이미 있는 화면(과거 사례·새로고침)에서는 처음부터 뜨지 않는다.
 */
function tabHint(
  key: TabKey,
  s: { pending: boolean; pollStopped: boolean },
): { text: string; className: string; busy?: boolean } | null {
  if (!s.pending) return null;
  const t = pick(resultDict);
  if (key === "model") {
    return s.pollStopped
      ? { text: t.hint.stalled, className: "text-orange-600" }
      : { text: t.hint.computing, className: "text-brand-600", busy: true };
  }
  // ②③은 정적 데이터라 심사와 무관하게 항상 채워져 있다(설계 §7.1의 핵심 제약).
  return { text: t.hint.available, className: "text-slate-400" };
}

/** 담당자 결정 배지 색 — 트랙 색과 구분되게 둔다(결정은 트랙이 아니다) */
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

/**
 * 오류·미발견 전용 배너.
 *
 * 대기 표시(순번·경과·정체)는 `ScoringWaitPanel`로 옮겼다 — 목업 디자인의 대기 화면이
 * 그 역할을 대체하되 기능은 전부 가져갔다. 여기 남은 것은 "심사가 진행될 수 없는 상태"뿐이다.
 */
function ScoringStatusBanner({
  error,
  notFound,
}: {
  error: string | null;
  notFound: boolean;
}) {
  const t = pick(resultDict);
  if (error) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-4 text-sm text-rose-700">
        {t.scoreError(error)}
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-600">
      {notFound
        ? t.statusNotFound
        : t.statusNoResult}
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
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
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
    <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4">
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
  const t = pick(resultDict);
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
    <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-brand-700">
          {t.positionTitle}
        </h2>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
          <button
            onClick={() => setMode("industry")}
            className={`rounded-md px-2.5 py-1 font-medium ${
              mode === "industry" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
            }`}
          >
            {t.byIndustry}
          </button>
          <button
            onClick={() => setMode("industryFund")}
            disabled={!fundStat}
            className={`rounded-md px-2.5 py-1 font-medium disabled:opacity-40 ${
              mode === "industryFund" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
            }`}
            title={!fundStat ? t.fewSamples : ""}
          >
            {t.byIndustryFund}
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
