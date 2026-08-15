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
  submitApplication,
  type IntakeGate,
} from "../adapters/applications";
import { scoringRequestOf, type ScoringExtras } from "../domain/query";
import BaselineComparison from "../components/BaselineComparison";
import ConfirmScoringModal from "../components/ConfirmScoringModal";
import { useProgressStep } from "../components/AppShell";

export default function Preview() {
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

  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  /*
    접수 게이트. 대기가 길면 심사 신청을 받지 않는다 — 건당 1분 순차 처리라
    동시 유입이 몰리면 뒷사람이 분 단위로 밀린다.
    **통계 비교는 게이트와 무관하게 계속 보인다**(§7.1의 핵심 제약).
  */
  const [gate, setGate] = useState<IntakeGate | null>(null);

  useEffect(() => {
    getIntakeGate().then(setGate);
  }, []);

  /**
   * 모달을 열 때 **다시 읽는다.** 마운트 시 한 번만 읽으면, 이 화면에 20분 머문 사용자가
   * 취소 불가 작업 직전에 20분 묵은 "대기 N건"을 보게 된다.
   *
   * (알려진 한계: 게이트의 창은 브라우저 시계 기준이고 `created_at`은 서버가 찍는다.
   *  `getQueuePosition`은 행 자신의 시각을 기준으로 잡아 이 문제를 피한다 — 게이트는
   *  "지금 대기 인원"이라 기준 삼을 행이 없다. 시계 오차만큼 창이 밀린다.)
   */
  function openModal() {
    setModalOpen(true);
    void getIntakeGate().then(setGate);
  }

  if (!match) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2 text-center text-slate-500">
        <p>표시할 조건이 없습니다. 조건을 먼저 입력해 주세요.</p>
        <button onClick={() => navigate("/")} className="text-sm underline">
          조건 입력으로 →
        </button>
      </div>
    );
  }

  /** 조건 수정 — 입력값을 그대로 들고 폼으로 돌아간다(일부만 바꿔 다시 비교할 수 있게) */
  function handleEdit() {
    // 선택 입력도 함께 되돌려준다 — 일부만 복원되면 사용자가 다시 채워야 한다.
    navigate("/", { state: { prefill: match!.query, region, extras } });
  }

  async function handleConfirmScoring() {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const { lookupId } = await submitApplication(scoringRequestOf(match!.query, extras));
      // 비교 결과를 함께 넘겨 결과 화면에서 다시 계산하지 않게 한다.
      navigate(`/result/${lookupId}`, { state: { match, applied: true } });
    } catch (err) {
      // 접수 실패 — 이 화면에 머무른다. 비교 결과는 그대로 보이므로 잃는 것이 없다.
      setSubmitError(
        err instanceof Error ? err.message : "접수에 실패했습니다. 잠시 후 다시 시도해 주세요.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <button
        onClick={handleEdit}
        className="mb-4 text-sm text-slate-400 hover:text-slate-600"
      >
        ← 조건 수정
      </button>

      <header className="rounded-xl border border-indigo-200 bg-indigo-50 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-indigo-100 px-3 py-1 text-sm font-bold text-indigo-700">
            가상 결과
          </span>
          <span className="text-xs text-indigo-600">아직 심사를 받지 않았습니다</span>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-700">
          입력하신 조건을 <strong>같은 업종·자금유형으로 대출받은 분들의 실제 평균</strong>과
          비교한 결과입니다. 심사 결과가 아니므로 조건을 바꿔가며 자유롭게 확인해 보세요.
        </p>
      </header>

      <BaselineComparison match={match} />

      {/* 다음 단계 */}
      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-800">다음 단계</h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          {HUMAN_REVIEW_NOTICE}
        </p>
        {/* 모달이 열려 있는 동안은 모달 안에만 표시한다 — 같은 오류가 두 번 보이지 않게 */}
        {submitError && !modalOpen && (
          <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {submitError} 위 비교 결과는 그대로 확인하실 수 있습니다.
          </p>
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <button
            onClick={handleEdit}
            className="rounded-lg border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            조건 바꿔서 다시 보기
          </button>
          <button
            onClick={openModal}
            disabled={gate ? !gate.open : false}
            className="rounded-lg bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            실제 심사 받기
          </button>
        </div>
        {gate && !gate.open ? (
          <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-center text-xs leading-relaxed text-amber-800">
            지금은 심사 신청을 받지 않습니다
            {/* 대기 수가 0인데 닫혔다면 상한 설정 문제다 — "0건이 밀려 있어"라고 말하지 않는다 */}
            {gate.waiting > 0 && (
              <>
                {" "}
                — 앞에 <strong>{gate.waiting}건</strong>이 밀려 있어{" "}
                <strong>약 {gate.etaMin}분</strong>이 걸립니다
              </>
            )}
            . <strong>위 비교 결과는 그대로 확인하실 수 있습니다.</strong> 잠시 후 다시
            시도해 주세요.
          </p>
        ) : (
          <p className="mt-2 text-center text-xs text-slate-400">
            {gate && !gate.unknown && gate.waiting > 0
              ? `지금 대기 ${gate.waiting}건 · 예상 ${gate.etaMin}분 (약 ${MINUTES_PER_CASE}분에 1건 처리 기준)`
              : "심사는 건당 1분 정도 걸립니다."}{" "}
            시작하면 취소할 수 없습니다.
          </p>
        )}
      </section>

      <footer className="mt-8 rounded-lg bg-slate-100 px-4 py-4 text-xs leading-relaxed text-slate-500">
        비교에 쓰인 통계는 <strong>실제로 승인·실행된 대출만 모은 것</strong>으로 거절된 신청은
        포함되지 않습니다. 표시된 비교·추천은 통계적 경향을 보여주는 것이며 심사 결과를
        예측·보장하지 않습니다.
      </footer>

      <ConfirmScoringModal
        open={modalOpen}
        submitting={submitting}
        error={submitError}
        gate={gate}
        onConfirm={handleConfirmScoring}
        onCancel={() => setModalOpen(false)}
      />
    </div>
  );
}
