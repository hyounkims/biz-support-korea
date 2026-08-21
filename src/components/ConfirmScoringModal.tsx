/**
 * 실제 심사 시작 확인 팝업.
 *
 * 왜 팝업을 두는가: 모형 계산이 건당 1분 정도 걸리고, **한 번 시작하면 결과가 나오기까지
 * 취소할 수 없다**. 취소 불가라는 사실을 누르기 전에 반드시 알려야 한다
 * (비동기 콜백 구조라 중간에 되돌릴 수단이 실제로 없다 — 설계 §6).
 */
import { useEffect, useRef } from "react";
import { MINUTES_PER_CASE, type IntakeGate } from "../adapters/applications";
import { eulReul } from "../lib/josa";
import UiButton from "./ui/Button";

export default function ConfirmScoringModal({
  open,
  submitting,
  error,
  gate,
  missingFactors,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  submitting: boolean;
  error: string | null;
  /** 현재 대기 상황 — 없으면(조회 전·실패) 고정 문구로 폴백한다 */
  gate?: IntakeGate | null;
  /**
   * 비워 둔 채 제출하려는 신용평점·매출액 항목("CB신용평점", "매출액(재작년)" 등).
   * 모형 12개 입력 중 예측에 큰 영향을 주는 항목이라, 비어 있으면 취소 불가 경고보다
   * 먼저 눈에 띄게 알려서 "그래도 진행할지"를 한 번 더 묻는다.
   */
  missingFactors?: string[];
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);

  // Esc로 닫기 — 단, 제출이 시작된 뒤에는 닫히지 않게 한다(취소 불가가 사실이므로).
  useEffect(() => {
    if (!open) return;
    confirmRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !submitting) onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, submitting, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-4 sm:items-center"
      onClick={() => !submitting && onCancel()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-scoring-title"
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="confirm-scoring-title" className="text-base font-bold text-slate-900">
          심층 가상 심사를 시작할까요?
        </h2>

        {missingFactors && missingFactors.length > 0 && (
          <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm leading-relaxed text-amber-900">
            <strong>{missingFactors.join(" · ")}</strong>
            {eulReul(missingFactors[missingFactors.length - 1]).slice(-1)} 입력하지 않으셨습니다.
            이 항목들은 심사 예측에 큰 영향을 주는 요인이라, 비워 두면 결과가 실제와 크게
            달라질 수 있습니다. <strong>그래도 이대로 진행하시겠습니까?</strong>
          </p>
        )}

        <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-slate-700">
          {/*
            대기 인원이 있으면 **실제 값**을 쓴다. "1분 정도"라는 고정 문구는 앞에 12건이
            밀려 있을 때 거짓이 되고, 그 거짓말은 취소할 수 없는 작업 직전에 나온다.
          */}
          <li className="flex gap-2">
            <span aria-hidden>⏱</span>
            <span>
              {gate && !gate.unknown && gate.waiting > 0 ? (
                <>
                  지금 앞에 <strong>{gate.waiting}건</strong>이 있어{" "}
                  <strong>약 {gate.etaMin}분</strong> 걸립니다 (약 {MINUTES_PER_CASE}분에 1건
                  처리 기준). 결과가 나오면 화면에 자동으로 표시됩니다.
                </>
              ) : (
                <>
                  모형 심사는 <strong>건당 1분 정도</strong> 걸립니다. 결과가 나오면 화면에
                  자동으로 표시됩니다.
                </>
              )}
            </span>
          </li>
          <li className="flex gap-2">
            <span aria-hidden>⚠️</span>
            <span>
              한 번 시작하면 <strong>결과가 나오기까지 취소할 수 없습니다.</strong> 조건을 바꾸고
              싶으시면 지금 취소하고 수정해 주세요.
            </span>
          </li>
          <li className="flex gap-2">
            <span aria-hidden>👤</span>
            <span>
              심사 결과는 참고용입니다. <strong>실제 지원 여부는 담당자가 직접 확인한 뒤</strong>
              결정합니다.
            </span>
          </li>
        </ul>

        {error && (
          <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <UiButton type="button" variant="secondary" onClick={onCancel} disabled={submitting}>
            취소
          </UiButton>
          <UiButton ref={confirmRef} type="button" onClick={onConfirm} disabled={submitting}>
            {submitting ? "접수 중…" : "확인하고 심사 시작"}
          </UiButton>
        </div>
      </div>
    </div>
  );
}
