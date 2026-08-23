/**
 * 설명 페이지 (`/`) — 비밀번호 게이트를 통과한 뒤 가장 먼저 보이는 화면.
 *
 * 이동 순서: 비밀번호 게이트 → 이 화면 → [체험하러가기] → `/start`(조건 입력, 구 "/").
 * 이 화면 자체는 아무 것도 계산하지 않는다 — 체험 과정을 미리 보여주고 주의사항을
 * 안내하는 순수 설명용 화면이다.
 */
import { useNavigate } from "react-router-dom";
import UiButton from "../components/ui/Button";

/** 체험 6단계 — 실제 파이프라인(`domain/pipeline.ts`의 PIPELINE_STEPS)과 같은 순서지만,
 *  여기서는 처음 오는 사람이 한눈에 감을 잡을 수 있도록 더 구체적인 이름을 쓴다. */
const JOURNEY_STEPS = [
  { label: "가상 심사", desc: "업종·업력·연매출 등 조건을 입력합니다." },
  { label: "통계로 보는 가상결과", desc: "같은 조건의 실제 평균과 즉시 비교합니다." },
  { label: "심층 모델링 심사", desc: "모형 8요인을 채워 실제로 심사를 접수합니다." },
  { label: "심층 결과", desc: "예측 위험도·등급과 근거 요인을 확인합니다." },
  { label: "담당자 검토", desc: "담당자가 서류와 사업 상황을 직접 확인합니다." },
  { label: "승인/거절/보류 가상선택", desc: "체험용 최종 결정을 담당자가 내립니다." },
];

export default function Intro() {
  const navigate = useNavigate();

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:py-14">
      <header className="rounded-3xl bg-gradient-to-br from-brand-700 via-brand-600 to-brand-500 px-6 py-12 text-center text-white shadow-sm sm:px-10 sm:py-16">
        <p className="text-sm font-semibold uppercase tracking-wide text-brand-100">
          소상공인정책자금 · AI 심사 체험
        </p>
        <h1 className="mt-3 text-2xl font-extrabold leading-snug sm:text-4xl">
          AI 소상공인 금융지원
          <br className="sm:hidden" /> 의사결정 체험
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-brand-50 sm:text-base">
          신용점수만으로는 보이지 않던 성실 상환 가능성과 매출 위험을 함께 반영한 지원 심사
          과정을, 신청부터 담당자 검토까지 직접 체험해 보세요.
        </p>
        <UiButton
          onClick={() => navigate("/start")}
          size="lg"
          className="mt-8 !bg-white !text-brand-700 hover:!bg-brand-50"
        >
          체험하러가기 →
        </UiButton>
      </header>

      <section className="mt-10">
        <h2 className="text-xl font-bold text-brand-700">체험 과정</h2>
        <p className="mt-1 text-sm text-slate-500">
          아래 6단계를 거칩니다. 마지막 두 단계는 <strong>사람(담당자)</strong>이 직접
          합니다.
        </p>
        <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {JOURNEY_STEPS.map((s, i) => (
            <li
              key={s.label}
              className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white">
                {i + 1}
              </span>
              <div>
                <p className="text-sm font-bold text-slate-900">{s.label}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{s.desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-10 rounded-2xl border border-amber-200 bg-amber-50 p-5">
        <h2 className="text-base font-bold text-amber-900">체험 전 꼭 확인해 주세요</h2>
        <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-amber-800">
          <li>
            실제 심사 과정을 간소화하기 위해 <strong>필수 입력 항목만</strong> 추렸으며,
            개인정보와 관련된 항목은 모두 제외했습니다.
          </li>
          <li>
            체험 기간이 종료되면 <strong>체험 중 생성된 데이터는 전량 폐기</strong>됩니다.
          </li>
        </ul>
      </section>

      <div className="mt-10 flex justify-center">
        <UiButton onClick={() => navigate("/start")} size="lg">
          체험하러가기 →
        </UiButton>
      </div>
    </div>
  );
}
