/**
 * 신청자용 우측 패널 — 심사 파이프라인의 현재 단계 + 모형이 보는 요인.
 *
 * 이 패널의 핵심 효과는 배치 자체다: 6단계 중 모형 계산은 4번째이고 마지막 두 단계가
 * 사람이라는 사실이 화면에 상시 남는다. "모든 심사는 담당자가 직접 한다"는 설명을
 * 문구로 반복하는 대신 구조로 보여준다(설계 §1.1-4).
 */
import { MODEL_FACTORS, PIPELINE_STEPS, type StepActor } from "../domain/pipeline";

const ACTOR_BADGE: Record<StepActor, { label: string; className: string }> = {
  web: { label: "화면", className: "bg-slate-100 text-slate-500" },
  model: { label: "모형", className: "bg-indigo-100 text-indigo-700" },
  human: { label: "사람", className: "bg-emerald-100 text-emerald-700" },
};

export default function ApplicantProgressPanel({ step }: { step: number }) {
  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-3 text-sm font-bold text-slate-900">진행 상황</h2>
        <ol className="space-y-0">
          {PIPELINE_STEPS.map((s, i) => {
            const done = s.n < step;
            const current = s.n === step;
            const last = i === PIPELINE_STEPS.length - 1;
            return (
              <li key={s.n} className="flex gap-3">
                {/* 마커 + 연결선 */}
                <div className="flex flex-col items-center">
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                      current
                        ? "bg-slate-900 text-white ring-4 ring-slate-900/10"
                        : done
                          ? "bg-slate-300 text-white"
                          : "border border-slate-200 bg-white text-slate-300"
                    }`}
                  >
                    {done ? "✓" : s.n}
                  </span>
                  {!last && (
                    <span
                      className={`w-px flex-1 ${done ? "bg-slate-300" : "bg-slate-200"}`}
                      aria-hidden
                    />
                  )}
                </div>

                <div className={`pb-4 ${last ? "pb-0" : ""}`}>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-sm font-medium ${
                        current ? "text-slate-900" : done ? "text-slate-500" : "text-slate-400"
                      }`}
                    >
                      {s.label}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${ACTOR_BADGE[s.actor].className}`}
                    >
                      {ACTOR_BADGE[s.actor].label}
                    </span>
                  </div>
                  {/* 설명은 현재 단계만 펼친다 — 6개를 다 펼치면 패널이 벽처럼 보인다 */}
                  {current && (
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">{s.desc}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        <p className="mt-1 rounded-lg bg-emerald-50 px-3 py-2 text-xs leading-relaxed text-emerald-800">
          마지막 두 단계는 <strong>사람이 합니다.</strong> 모형 결과는 담당자가 참고하는
          자료이며, 지원 여부를 시스템이 결정하지 않습니다.
        </p>
      </section>

      <section>
        <h2 className="mb-1 text-sm font-bold text-slate-900">모형이 보는 것</h2>
        <p className="mb-2.5 text-xs leading-relaxed text-slate-500">
          신용점수 하나로 판단하지 않고 아래 8가지를 함께 봅니다. 각 요인이 결과에 얼마나
          영향을 줬는지는 결과 화면에서 확인할 수 있습니다.
        </p>
        <ul className="space-y-1.5">
          {MODEL_FACTORS.map((f) => (
            <li key={f.name} className="text-xs leading-snug">
              <span className="font-medium text-slate-700">{f.name}</span>
              <span className="text-slate-400"> · {f.desc}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
