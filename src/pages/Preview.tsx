/**
 * 가상 결과 화면 — 입력 조건을 업종 통계와 비교해 보여준다. **심사를 받지 않는다.**
 *
 * 흐름상의 위치:
 *   Landing (조건 입력) → [가상 결과 보기] → 이 화면 → [실제 심사 받기] → /result/:lookupId
 *                                             └─ [조건 수정] → Landing (입력값 유지)
 *
 * 왜 심사를 분리했는가: 모형 심사는 건당 1분이 걸리고 시작하면 취소할 수 없다. 조건을
 * 이리저리 바꿔 보는 단계에서 매번 심사를 걸면 사용자는 기다리기만 하고 큐도 낭비된다.
 * 통계 비교는 정적 JSON만 쓰므로 즉시·무제한으로 볼 수 있다.
 *
 * 이 화면은 Supabase·모델 서버를 **전혀 호출하지 않는다**(설계 §7.1).
 */
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { DetailMatchResult } from "../domain/types";
import { HUMAN_REVIEW_NOTICE } from "../domain/constants";
import {
  getIntakeGate,
  MINUTES_PER_CASE,
  type IntakeGate,
} from "../adapters/applications";
import type { ScoringExtras } from "../domain/query";
import BaselineComparison from "../components/BaselineComparison";
import { useGoToLandingHandler, useProgressStep } from "../components/AppShell";
import UiButton from "../components/ui/Button";
import { pick } from "../i18n/lang";
import { applicantDict } from "../i18n/dict/applicant";

export default function Preview() {
  const t = pick(applicantDict);
  useProgressStep(2); // 우측 패널: 유사 집단 비교 단계 (아직 심사 전)
  const location = useLocation();
  const navigate = useNavigate();
  const navState =
    (location.state as {
      match?: DetailMatchResult;
      region?: string;
      extras?: ScoringExtras;
    } | null) ?? {};
  const match = navState.match ?? null;
  /*
    소재지와 선택 입력(신용점수·3개년 매출·정책자금 이력)은 통계 조회 키가 아니라
    스코어링·표시용이라 MatchQuery 밖에서 따라온다(domain/query.ts의 ScoringExtras).
    `region`은 예전부터 따로 다뤄 왔으므로 extras에 없으면 그 값을 쓴다 — 조건 수정으로
    되돌아왔다가 다시 온 경로에서 한쪽만 남는 경우를 막는다.
  */
  const extras: ScoringExtras = { region: navState.region, ...(navState.extras ?? {}) };
  const region = extras.region;

  /*
    접수 게이트. 대기가 길면 심사 신청을 받지 않는다 — 건당 1분 순차 처리라
    동시 유입이 몰리면 뒷사람이 분 단위로 밀린다.
    **통계 비교는 게이트와 무관하게 계속 보인다**(§7.1의 핵심 제약).
  */
  const [gate, setGate] = useState<IntakeGate | null>(null);

  useEffect(() => {
    getIntakeGate().then(setGate);
  }, []);

  /*
    좌측 내비의 "1. 조건 입력" 링크가 부를 핸들러 — `handleEdit`은 아래에서 선언되지만
    함수 선언이라 호이스팅돼 여기서도 참조할 수 있다. 훅은 조건 없이 매 렌더 호출해야
    하므로(rules-of-hooks) `!match` 이른 반환보다 먼저 둔다.
  */
  useGoToLandingHandler(match ? handleEdit : null);

  if (!match) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2 text-center text-slate-500">
        <p>{t.noConditions}</p>
        <button onClick={() => navigate("/start")} className="text-sm underline">
          {t.toConditions}
        </button>
      </div>
    );
  }

  /** 조건 수정 — 입력값을 그대로 들고 폼으로 돌아간다(일부만 바꿔 다시 비교할 수 있게) */
  function handleEdit() {
    // 선택 입력도 함께 되돌려준다 — 일부만 복원되면 사용자가 다시 채워야 한다.
    navigate("/start", { state: { prefill: match!.query, region, extras } });
  }

  /**
   * 접수는 여기서 하지 않는다 — `/apply`에서 모형 8요인을 전부 받은 뒤에 한다.
   * 취소 불가 확인 팝업도 그쪽으로 옮겼다(정보를 다 받기 전에 경고할 이유가 없다).
   */
  function goToApply() {
    navigate("/apply", { state: { match, region, extras } });
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <button
        onClick={handleEdit}
        className="mb-4 text-sm text-slate-400 hover:text-slate-600"
      >
        {t.editConditions}
      </button>

      <header className="rounded-2xl border border-indigo-200 bg-indigo-50 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-indigo-100 px-3 py-1 text-sm font-bold text-indigo-700">
            {t.virtualResult}
          </span>
          <span className="text-xs text-indigo-600">{t.notReviewedYet}</span>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-700">
          {t.previewIntro1}
          <strong>{t.previewIntroStrong}</strong>
          {t.previewIntro2}
        </p>
      </header>

      <BaselineComparison match={match} />

      {/* 다음 단계 */}
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-xl font-bold text-brand-700">{t.nextStep}</h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          {HUMAN_REVIEW_NOTICE}
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <button
            onClick={handleEdit}
            className="rounded-lg border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            {t.retry}
          </button>
          <UiButton
            onClick={goToApply}
            disabled={gate ? !gate.open : false}
            size="lg"
            className="disabled:cursor-not-allowed"
          >
            {t.applyDeep}
          </UiButton>
        </div>
        {gate && !gate.open ? (
          <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-center text-xs leading-relaxed text-amber-800">
            {t.gateClosed}
            {/* 대기 수가 0인데 닫혔다면 상한 설정 문제다 — "0건이 밀려 있어"라고 말하지 않는다 */}
            {gate.waiting > 0 && (
              <>
                {" "}
                {t.gateAhead1}
                <strong>{t.gateAheadN(gate.waiting)}</strong>
                {t.gateAhead2}
                <strong>{t.gateEta(gate.etaMin)}</strong>
                {t.gateAhead3}
              </>
            )}
            . <strong>{t.gateKeep}</strong>
            {t.gateRetryLater}
          </p>
        ) : (
          <p className="mt-2 text-center text-xs text-slate-400">
            {gate && !gate.unknown && gate.waiting > 0
              ? t.gateQueueInfo(gate.waiting, gate.etaMin, MINUTES_PER_CASE)
              : t.gateDefaultInfo}{" "}
            {t.cannotCancel}
          </p>
        )}
      </section>

      <footer className="mt-8 rounded-lg bg-slate-100 px-4 py-4 text-xs leading-relaxed text-slate-500">
        {t.footer1}
        <strong>{t.footerStrong}</strong>
        {t.footer2}
      </footer>

    </div>
  );
}
