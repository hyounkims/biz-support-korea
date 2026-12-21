/**
 * 좌측 내비게이션 — 기존 상단 `ModeToggle` + `StaffTabs`를 한자리로 모은 것.
 *
 * 화면마다 상단에 흩어져 있던 전환 컨트롤을 없애고, 어느 화면에서도 같은 자리에서
 * 이동할 수 있게 한다. 좁은 화면(`lg` 미만)에서는 상단 가로 바로 내려온다.
 *
 * 인증은 없다 — 발표 시연용 모드 전환 스위치다(설계 §7.2 공통 메모).
 */
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { PIPELINE_STEPS } from "../domain/pipeline";
import { pick } from "../i18n/lang";
import { useLang } from "../i18n/LanguageProvider";
import { shellDict } from "../i18n/dict/shell";

interface NavItem {
  to: string;
  label: string;
  /** 정확히 이 경로일 때만 활성 (하위 경로에 다른 항목이 있는 경우) */
  end?: boolean;
}

function staffItems(): NavItem[] {
  const t = pick(shellDict);
  return [
    // 신규 신청 목록은 /staff 통합 큐로 흡수됐다
    { to: "/staff", label: t.staffReviewList, end: true },
    { to: "/staff/stats", label: t.staffStats },
  ];
}

export default function SideNav({
  step,
  availableBackSteps,
  onGoToStep,
  staffStepUnlocked,
}: {
  step: number;
  availableBackSteps: Record<number, boolean>;
  onGoToStep: (n: number) => void;
  staffStepUnlocked: boolean;
}) {
  const t = pick(shellDict);
  const { lang, setLang } = useLang();
  const { pathname } = useLocation();
  const isStaff = pathname.startsWith("/staff");

  return (
    <nav className="shrink-0 border-b border-slate-200 bg-white print:hidden lg:w-56 lg:border-b-0 lg:border-r">
      <div className="flex flex-col gap-4 p-4 lg:sticky lg:top-10 lg:h-[calc(100vh-2.5rem)] lg:overflow-y-auto lg:p-5">
        <Link
          to="/"
          title={t.homeTitle}
          className="hidden items-center gap-2 rounded-lg px-1 py-1 -mx-1 transition hover:bg-slate-100 lg:flex"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
              aria-hidden="true"
            >
              <path d="M3 11.5 12 4l9 7.5" />
              <path d="M5.5 10v9a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-9" />
            </svg>
          </span>
          <p className="text-sm font-bold leading-snug text-brand-700">
            {t.brand1}
            <br />
            {t.brand2}
          </p>
        </Link>

        {/* 모드 전환 */}
        <div>
          <p className="mb-1.5 hidden text-xs font-medium text-slate-400 lg:block">{t.modeLabel}</p>
          <div className="inline-flex w-full rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-sm">
            <ModeLink to="/start" active={!isStaff} label={t.applicant} />
            <ModeLink to="/staff" active={isStaff} label={t.staff} />
          </div>
          <div
            className="mt-2 inline-flex w-full rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-sm"
            role="group"
            aria-label={t.languageLabel}
          >
            <LangButton active={lang === "ko"} onClick={() => setLang("ko")} label="KO" />
            <LangButton active={lang === "en"} onClick={() => setLang("en")} label="EN" />
          </div>
        </div>

        {/*
          화면 이동. 신청자는 단일 링크("체험 시작") 대신 전체 흐름을 보여준다 — 오른쪽
          진행상황 패널과 같은 순서(`PIPELINE_STEPS`)라 두 패널이 다른 얘기를 하지 않는다.
          이 목록 자체가 이미 "지금 몇 단계인지"를 보여주므로, 예전에 xl 미만 구간을
          메우던 압축 "진행 상황" 박스는 중복이 되어 없앴다.
        */}
        <div className="min-w-0">
          <p className="mb-1.5 hidden text-xs font-medium text-slate-400 lg:block">{t.screenLabel}</p>
          {isStaff ? (
            <ul className="flex flex-wrap gap-1 lg:flex-col">
              {staffItems().map((it) => (
                <li key={it.to}>
                  <NavLink
                    to={it.to}
                    end={it.end}
                    className={({ isActive }) =>
                      `block rounded-md px-3 py-2 text-sm font-medium transition lg:w-full ${
                        isActive
                          ? "bg-brand-700 text-white"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      }`
                    }
                  >
                    {it.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          ) : (
            <ApplicantFlowNav
              step={step}
              availableBackSteps={availableBackSteps}
              onGoToStep={onGoToStep}
              staffStepUnlocked={staffStepUnlocked}
            />
          )}
        </div>

        <p className="mt-auto hidden text-xs leading-relaxed text-slate-400 lg:block">
          {t.noLoginNote}
        </p>
      </div>
    </nav>
  );
}

/**
 * 신청자 좌측 내비의 흐름 목록 — 오른쪽 `ApplicantProgressPanel`과 같은 `PIPELINE_STEPS`를
 * 쓴다. 완료된 단계(1~3)는 **뒤로 돌아가는 링크**가 된다.
 *
 * `availableBackSteps[n]`이 참일 때만 클릭 가능하다 — 그 값은 각 화면이
 * `useGoToLandingHandler`/`useGoToPreviewHandler`/`useGoToApplyHandler`로 등록해 둔 재구성
 * 함수(`Preview.handleEdit`, `Result.goRescoreConditions`/`goRescoreStats`/`goRescoreDetails`
 * 등)가 있는지를 뜻한다. **브라우저 히스토리를 세지 않는다** — 조회번호로 `/result`에 직접
 * 들어온 경우처럼 `/preview`·`/apply`를 아예 거치지 않은 히스토리에서는 "몇 칸 뒤로"가
 * 아무 의미가 없기 때문이다(요청 확인). 대신 각 화면이 서버에 남아 있는 데이터
 * (`inputQuery`/`match`)로 다시 만든 결과를 그대로 쓰므로 어떻게 이 화면에 왔는지와
 * 무관하게 항상 옳다.
 *
 * **5단계("담당자 검토")**는 이 "완료 후 되돌아가기"와 다르다 — `Result.tsx`는 결과를 받아도
 * `step`을 4에 그대로 둔다(화면이 안 바뀌는데 단계만 앞서가면 헷갈린다, 요청 확인). 대신
 * `staffStepUnlocked`가 켜지면 5단계가 "완료"가 아니라 **"이동 가능"**으로 클릭할 수 있게
 * 된다. 눌렀을 때 하는 일은 복원이 아니라 `/staff`로 가는 것뿐이다 — 위 모드 전환의
 * "담당자"와 정확히 같은 동작.
 */
function ApplicantFlowNav({
  step,
  availableBackSteps,
  onGoToStep,
  staffStepUnlocked,
}: {
  step: number;
  availableBackSteps: Record<number, boolean>;
  onGoToStep: (n: number) => void;
  staffStepUnlocked: boolean;
}) {
  const navigate = useNavigate();

  return (
    <ul className="flex flex-wrap gap-1 lg:flex-col lg:gap-0.5">
      {PIPELINE_STEPS.map((s) => {
        const isCurrent = s.n === step;
        const isDone = s.n < step;
        const isStaffUnlock = s.n === 5 && step === 4 && staffStepUnlocked;

        let onClick: (() => void) | null = null;
        if (isDone && availableBackSteps[s.n]) {
          onClick = () => onGoToStep(s.n);
        } else if (isStaffUnlock) {
          onClick = () => navigate("/staff");
        }

        if (onClick) {
          const handleClick = onClick;
          return (
            <li key={s.n}>
              <button
                type="button"
                onClick={handleClick}
                className="block w-full rounded-md px-3 py-2 text-left text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                {s.n}. {s.label}
              </button>
            </li>
          );
        }

        return (
          <li key={s.n}>
            <span
              className={`block rounded-md px-3 py-2 text-sm font-medium ${
                isCurrent
                  ? "bg-brand-700 text-white"
                  : isDone
                    ? "text-slate-400"
                    : "text-slate-300"
              }`}
            >
              {s.n}. {s.label}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function ModeLink({ to, active, label }: { to: string; active: boolean; label: string }) {
  return (
    <NavLink
      to={to}
      className={`flex-1 rounded-md px-3 py-1.5 text-center font-medium transition ${
        active ? "bg-brand-700 text-white" : "text-slate-500 hover:text-slate-700"
      }`}
    >
      {label}
    </NavLink>
  );
}

function LangButton({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex-1 rounded-md px-3 py-1.5 text-center font-medium transition ${
        active ? "bg-brand-700 text-white" : "text-slate-500 hover:text-slate-700"
      }`}
    >
      {label}
    </button>
  );
}
