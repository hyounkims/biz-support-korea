/**
 * 실제 심사 시작 확인 팝업.
 *
 * 왜 팝업을 두는가: 모형 계산이 건당 1분 정도 걸리고, **한 번 시작하면 결과가 나오기까지
 * 취소할 수 없다**. 취소 불가라는 사실을 누르기 전에 반드시 알려야 한다
 * (비동기 콜백 구조라 중간에 되돌릴 수단이 실제로 없다 — 설계 §6).
 */
import { useEffect, useRef } from "react";

export default function ConfirmScoringModal({
  open,
  submitting,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  submitting: boolean;
  error: string | null;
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
        className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="confirm-scoring-title" className="text-base font-bold text-slate-900">
          실제 심사를 시작할까요?
        </h2>

        <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-slate-700">
          <li className="flex gap-2">
            <span aria-hidden>⏱</span>
            <span>
              모형 심사는 <strong>건당 1분 정도</strong> 걸립니다. 결과가 나오면 화면에 자동으로
              표시됩니다.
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
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
          >
            취소
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            disabled={submitting}
            className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:opacity-50"
          >
            {submitting ? "접수 중…" : "확인하고 심사 시작"}
          </button>
        </div>
      </div>
    </div>
  );
}
