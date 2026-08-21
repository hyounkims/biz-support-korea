/**
 * 심사 대기 패널 — 모델 결과가 오기 전 "모델링 예측" 탭 자리를 채운다.
 *
 * ## 왜 빈 스피너가 아닌가
 *
 * 1분 대기를 **결과에 무엇이 나올지 설명하는 시간**으로 쓴다. 그리고 이 화면은 통계 탭과의
 * 차이를 미리 알려주는 자리이기도 하다 — 같은 조건에 대해 두 탭이 다른 숫자를 말할 때
 * 무엇이 무엇인지 혼동되지 않아야 한다(통계는 **집단 평균**, 모델링은 **내 조건의 예측**).
 *
 * ## 어휘
 *
 * 목업의 "종합 판정 — 양호·주의·위험"을 쓰지 않는다. 화면 구간 어휘는 심사 트랙
 * (신속/일반/정밀)으로 통일돼 있고, "판정"은 모형이 결정한다는 뜻으로 읽혀 화면에서 뺐다
 * (`REVIEW_TRACK_STYLE` 주석 / 설계 §5.2).
 *
 * ## 3단계는 모형 계산 구간의 소진행이다
 *
 * 우측 패널의 6단계(1~4 웹·모형, **5~6 사람**)를 대체하지 않는다. 그 목록을 상시 노출하는
 * 것 자체가 "모형이 결정하지 않는다"의 구조적 안전장치라(설계 §1.1-4), 3단계로 갈아치우면
 * 모형이 끝이라고 읽힌다. 여기 3단계는 **모형 계산 안에서** 어디까지 왔는지만 말한다.
 *
 * ## 다크 배경
 *
 * 앱 전체는 라이트다. 이 패널만 어둡게 두어 "지금 진행 중인 구간"임을 시각적으로 분리한다.
 */
import { MINUTES_PER_CASE, STALE_PENDING_MINUTES } from "../adapters/applications";

/**
 * 이 시간을 넘기면 "평소보다 오래 걸린다"고 알린다.
 * 폴링 중단(`STALE_PENDING_MINUTES` 30분)과 나눈 이유: **알림은 일찍, 자동 재시도 포기는
 * 늦게.** 5분에 바로 포기하면 정상적으로 밀린 건을 실패로 만든다.
 */
const SLOW_WAIT_MINUTES = 5;

/**
 * 대기 → 계산 → 정리.
 *
 * `queuePosition`은 서버가 준 실제 순번이다(로컬에서 지어낸 카운트다운이 아니다) —
 * 대부분의 제출은 이 값이 없거나 0이라 곧장 "computing"으로 시작한다. 큐가 실제로
 * 밀렸을 때만(서버가 순번 > 0을 줄 때) "queued" 단계가 잠깐 보인다.
 */
type WaitPhase = "queued" | "computing" | "stalled";

export default function ScoringWaitPanel({
  queuePosition,
  elapsedMin,
  pollStopped,
  onRetry,
  onSeeStats,
}: {
  /** 서버가 준 실제 대기 순번. null이면 순번 정보가 없다(큐 단계를 표시하지 않는다) */
  queuePosition: number | null;
  elapsedMin: number | null;
  /** 정체로 자동 새로고침을 멈춘 상태 */
  pollStopped: boolean;
  onRetry: () => void;
  /** 통계 탭으로 이동 — 탭으로 옮기면서 떨어진 발견성을 메운다 */
  onSeeStats: () => void;
}) {
  const phase: WaitPhase = pollStopped
    ? "stalled"
    : queuePosition != null && queuePosition > 0
      ? "queued"
      : "computing";

  return (
    <section className="overflow-hidden rounded-xl bg-slate-900 px-6 py-8 text-center text-slate-300">
      <span className="inline-flex items-center gap-2 rounded-full bg-brand-500/20 px-3 py-1 text-xs font-semibold text-brand-300">
        <span className="flex gap-0.5" aria-hidden>
          <Dot delay="0ms" />
          <Dot delay="150ms" />
          <Dot delay="300ms" />
        </span>
        {phase === "stalled" ? "응답 지연" : "분석 중"}
      </span>

      <h2 className="mt-5 text-2xl font-bold text-white">
        {phase === "stalled" ? "결과가 늦어지고 있어요" : "결과를 준비하고 있어요"}
      </h2>
      <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-400">
        {phase === "queued" ? (
          <>
            앞에 <strong className="text-slate-200">{queuePosition}건</strong>이 대기하고 있어요.
            약 {MINUTES_PER_CASE}분에 1건씩 처리되고, 차례가 되면 자동으로 시작됩니다.
          </>
        ) : phase === "computing" ? (
          <>
            입력하신 정보를 <strong className="text-slate-200">5개의 예측 모델</strong>이 함께
            살펴보고 있어요. 완료되면 아래 내용을 확인하실 수 있어요.
          </>
        ) : (
          <>
            모형 서버 응답이 {STALE_PENDING_MINUTES}분을 넘겨 자동 새로고침을 멈췄어요.
            결과가 도착하면 저장되므로 조회번호로 다시 확인하실 수 있습니다.
          </>
        )}
      </p>

      {/* 진행 3단계 — 모형 계산 구간 안에서의 위치 */}
      <ol className="mx-auto mt-7 flex max-w-md items-start justify-between">
        <Step label="심사 대기" state={phase === "queued" ? "current" : "done"} />
        <Connector done={phase !== "queued"} />
        <Step
          label="모델 분석 중"
          state={phase === "queued" ? "todo" : phase === "computing" ? "current" : "stalled"}
        />
        <Connector done={false} />
        <Step label="결과 정리" state="todo" />
      </ol>

      {/* 이미 일어난 사실만 — "예상 완료 N분"처럼 약속하지 않는다 */}
      {elapsedMin != null && (
        <p className="mt-4 text-xs tabular-nums text-slate-500">
          경과 {elapsedMin < 1 ? "1분 미만" : `${elapsedMin}분`}
        </p>
      )}

      {/* 30분 전에도 오래 걸리면 알린다 — 사용자가 창을 닫아도 되는지 판단할 근거 */}
      {!pollStopped && elapsedMin != null && elapsedMin >= SLOW_WAIT_MINUTES && (
        <p className="mx-auto mt-4 max-w-md rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-200">
          평소보다 오래 걸리고 있습니다. 창을 닫아도 결과는 저장되니, 조회번호로 나중에 다시
          확인하실 수 있습니다.
        </p>
      )}

      {pollStopped && (
        <button
          onClick={onRetry}
          className="mt-4 rounded-lg border border-slate-600 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-100 transition hover:bg-slate-700"
        >
          지금 다시 확인
        </button>
      )}

      {/* 결과 예고 — 통계 탭과의 차이를 여기서 미리 구분해 준다 */}
      <div className="mt-9 border-t border-slate-800 pt-7">
        <p className="text-xs font-medium text-slate-500">이 탭에서 보여드릴 내용</p>
        <div className="mt-4 grid gap-3 text-left sm:grid-cols-3">
          <PreviewCard
            icon="🎯"
            title="심사 트랙"
            desc="신속·일반·정밀 심사 중 어디로 배정되는지 알려드려요. 수치보다 이 구간의 의미가 더 중요해요."
          />
          <PreviewCard
            icon="📊"
            title="예측 부실률"
            desc="통계 비교 탭은 같은 조건 집단의 평균을 보여드려요. 여기서는 내 조건의 수치화된 예측을 알려드려요."
          />
          <PreviewCard
            icon="🔍"
            title="구체적 보완점"
            desc="조건이 비슷한데 결과가 갈린 분들과 비교해, 어떤 요소가 크게 달랐는지 짚어드려요."
          />
        </div>
      </div>

      {/*
        탭으로 옮기면서 떨어진 통계 발견성을 메운다.

        예전에는 다크 패널 맨 아래 작은 밑줄 링크였는데 "다른 탭을 볼 수 있다"는 게 전혀
        와닿지 않는다는 피드백이 있었다. 눌러야 할 것으로 보이게 버튼으로 올리고,
        **기다리는 동안 화면을 떠나도 된다는 사실**을 한 줄로 덧붙인다.
        결과가 오면 이 탭으로 자동으로 되돌아오므로 놓칠 걱정이 없다는 것도 함께 말한다.
      */}
      <div className="mt-8 rounded-xl border border-slate-800 bg-slate-950/40 px-4 py-4">
        <p className="text-sm text-slate-400">
          기다리는 동안 <strong className="text-slate-200">다른 탭을 보실 수 있어요.</strong>{" "}
          심사가 끝나면 이 탭으로 자동으로 돌아옵니다.
        </p>
        <button
          onClick={onSeeStats}
          className="mt-3 rounded-full bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-500"
        >
          통계 비교 먼저 보기 →
        </button>
      </div>

      <p className="mt-7 text-xs leading-relaxed text-slate-600">
        GLM · Random Forest · LightGBM · XGBoost · CatBoost — 5개 모델의 예측을 함께 사용해요
      </p>
    </section>
  );
}

function Dot({ delay }: { delay: string }) {
  return (
    <span
      className="h-1 w-1 animate-pulse rounded-full bg-brand-300"
      style={{ animationDelay: delay }}
    />
  );
}

function Step({
  label,
  state,
}: {
  label: string;
  state: "done" | "current" | "todo" | "stalled";
}) {
  const circle =
    state === "done"
      ? "bg-emerald-500 text-white"
      : state === "current"
        ? "bg-brand-500/20 text-brand-300 ring-2 ring-brand-400"
        : state === "stalled"
          ? "bg-orange-500/20 text-orange-300 ring-2 ring-orange-400"
          : "bg-slate-800 text-slate-500";
  return (
    <li className="flex w-24 shrink-0 flex-col items-center gap-2">
      <span
        className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold ${circle}`}
      >
        {state === "done" ? "✓" : state === "todo" ? "···" : "●"}
      </span>
      <span
        className={`text-xs font-medium ${
          state === "current" || state === "stalled" ? "text-slate-100" : "text-slate-500"
        }`}
      >
        {label}
      </span>
    </li>
  );
}

function Connector({ done }: { done: boolean }) {
  return (
    <li aria-hidden className={`mt-4 h-px flex-1 ${done ? "bg-emerald-600" : "bg-slate-700"}`} />
  );
}

function PreviewCard({
  icon,
  title,
  desc,
}: {
  icon: string;
  title: string;
  desc: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-800/40 p-4">
      <p className="text-lg" aria-hidden>
        {icon}
      </p>
      <p className="mt-1.5 text-sm font-bold text-slate-100">{title}</p>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{desc}</p>
    </div>
  );
}
