/**
 * 신청자용 우측 패널 — 심사 파이프라인의 현재 단계 + 모형이 보는 요인.
 *
 * 이 패널의 핵심 효과는 배치 자체다: 6단계 중 모형 계산은 4번째이고 마지막 두 단계가
 * 사람이라는 사실이 화면에 상시 남는다. "모든 심사는 담당자가 직접 한다"는 설명을
 * 문구로 반복하는 대신 구조로 보여준다(설계 §1.1-4).
 */
import { MODEL_FACTORS, PIPELINE_STEPS, type StepActor } from "../domain/pipeline";
import Tooltip from "./ui/Tooltip";

/**
 * 각 단계를 **누가** 하는가. 배지 자체는 상시 노출한다 — "어느 단계가 사람인지"가 이
 * 패널의 존재 이유이기 때문이다(설계 §1.1-4). 배지가 무슨 뜻인지 모르겠다는 피드백이 있어
 * 설명만 호버로 덧붙인다(가리는 게 아니라 보태는 것).
 */
const ACTOR_BADGE: Record<
  StepActor,
  { label: string; className: string; hint: string }
> = {
  web: {
    label: "화면",
    className: "bg-slate-100 text-slate-500",
    hint: "이 웹 화면에서 처리되는 단계입니다. 입력하신 내용을 정리해 보여 주기만 하고 심사에 관여하지 않습니다.",
  },
  model: {
    label: "모형",
    className: "bg-indigo-100 text-indigo-700",
    hint: "통계 모형이 자동으로 계산하는 단계입니다. 결과는 담당자가 참고하는 자료이며, 이 단계에서 지원 여부가 정해지지 않습니다.",
  },
  human: {
    label: "사람",
    className: "bg-emerald-100 text-emerald-700",
    hint: "담당자가 직접 하는 단계입니다. 서류를 확인하고 최종 결정을 내리는 것은 사람입니다.",
  },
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
                    {/*
                      단계 이름에 호버하면 그 단계 설명이 뜬다 — 아래에서 현재 단계만 펼치므로
                      나머지 5개가 무슨 뜻인지 알 방법이 없었다. 이름은 계속 상시 노출한다
                      (6단계의 순서 자체가 §1.1-4의 안전장치라 접으면 안 된다).
                    */}
                    <Tooltip content={s.desc}>
                      <span
                        tabIndex={0}
                        className={`cursor-help text-sm font-medium underline decoration-slate-300 decoration-dotted underline-offset-4 focus:outline-none focus:ring-2 focus:ring-slate-400 ${
                          current ? "text-slate-900" : done ? "text-slate-500" : "text-slate-400"
                        }`}
                      >
                        {s.label}
                      </span>
                    </Tooltip>
                    {/* 배지는 감추지 않는다 — 설명만 호버로 보탠다 */}
                    <Tooltip content={ACTOR_BADGE[s.actor].hint}>
                      <span
                        tabIndex={0}
                        className={`cursor-help rounded px-1.5 py-0.5 text-[10px] font-semibold focus:outline-none focus:ring-2 focus:ring-slate-400 ${ACTOR_BADGE[s.actor].className}`}
                      >
                        {ACTOR_BADGE[s.actor].label}
                      </span>
                    </Tooltip>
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
        {/*
          8개 요인의 **이름**은 상시 노출한다 — 화면이 8개를 약속하고 실제로 그만큼 보내는지
          대조하는 축이다(설계 §9.3 ⑭). 접는 것은 각 요인의 부연 설명뿐이다. 이름 8개에
          설명까지 나열하면 패널이 글자 벽이 돼 정작 이름이 안 읽힌다는 피드백이 있었다.
        */}
        <ul className="flex flex-wrap gap-1.5">
          {MODEL_FACTORS.map((f) => (
            <li key={f.name}>
              <Tooltip content={f.desc}>
                <span
                  tabIndex={0}
                  className="cursor-help rounded-full border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 transition hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-400"
                >
                  {f.name}
                </span>
              </Tooltip>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-slate-400">각 요인에 마우스를 올리면 설명이 나옵니다.</p>
      </section>
    </div>
  );
}
