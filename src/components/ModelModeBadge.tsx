/**
 * 모형 서버 상태 배지.
 *
 * **mock 모드일 때 그 사실을 숨기지 않는다.** 지금 서버가 `inference_mode: "mock"`,
 * `model_pipeline_present: false` 상태다 — 화면에 나오는 예측은 지어낸 값이다.
 * 그걸 실제 예측처럼 보여주면 이 프로젝트에서 반복해 고쳐 온 문제(근거 없는 수치를
 * 근거처럼)를 그대로 되풀이한다.
 *
 * `variant`로 대상을 나눈다:
 *   `applicant` — 짧게. "왜 그런지"보다 "믿을 값이 아니다"가 전달돼야 한다
 *   `staff`     — broker·result backend 상태까지. 지연 원인을 바로 봐야 한다
 */
import { useEffect, useState } from "react";
import { pick } from "../i18n/lang";
import { shellDict } from "../i18n/dict/shell";
import { getModelHealth, isMockMode, type ModelHealth } from "../adapters/modelHealth";

export default function ModelModeBadge({
  variant = "applicant",
}: {
  variant?: "applicant" | "staff";
}) {
  const t = pick(shellDict);
  const [health, setHealth] = useState<ModelHealth | null>(null);

  useEffect(() => {
    getModelHealth().then(setHealth);
  }, []);

  if (!health) return null;

  // 서버에 닿지 못한 것과 mock인 것은 다르다 — 담당자에게만 알린다(신청자는 대기 화면이 안내).
  if (!health.reachable) {
    if (variant !== "staff") return null;
    return (
      <p className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs leading-relaxed text-orange-900">
        <strong>{t.mmUnreachable}</strong>{" "}
        {health.configured ? health.reason : t.mmNotConfigured}
      </p>
    );
  }

  if (!isMockMode(health)) {
    // 정상 모드에서는 아무것도 띄우지 않는다 — 빈 상태 배지를 상시 노출하지 않는다.
    if (variant !== "staff") return null;
    const problem = health.brokerReady === false || health.resultBackendReady === false;
    if (!problem) return null;
    return (
      <p className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs leading-relaxed text-orange-900">
        <strong>{t.mmComponentProblem}</strong> {t.mmQueue}{" "}
        {health.brokerReady === false ? t.mmBad : t.mmOk} · {t.mmResultStore}{" "}
        {health.resultBackendReady === false ? t.mmBad : t.mmOk} — {t.mmMayDelay}
      </p>
    );
  }

  if (health.inferenceMode === "mock") {
    return (
      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700">
        {t.mmDemo}
      </p>
    );
  }

  return (
    <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
      <strong>{t.mmMockHead}</strong> {t.mmMockMid}{" "}
      <strong>{t.mmMockNotReal}</strong> — {t.mmMockTail}
      {variant === "staff" && (
        <>
          {" "}
          ({t.mmQueue} {health.brokerReady ? t.mmOk : t.mmBad} · {t.mmResultStore}{" "}
          {health.resultBackendReady ? t.mmOk : t.mmBad})
        </>
      )}
    </p>
  );
}
