/**
 * 좌측 내비게이션 — 기존 상단 `ModeToggle` + `StaffTabs`를 한자리로 모은 것.
 *
 * 화면마다 상단에 흩어져 있던 전환 컨트롤을 없애고, 어느 화면에서도 같은 자리에서
 * 이동할 수 있게 한다. 좁은 화면(`lg` 미만)에서는 상단 가로 바로 내려온다.
 *
 * 인증은 없다 — 발표 시연용 모드 전환 스위치다(설계 §7.2 공통 메모).
 */
import { NavLink, useLocation } from "react-router-dom";
import { PIPELINE_STEPS } from "../domain/pipeline";

interface NavItem {
  to: string;
  label: string;
  /** 정확히 이 경로일 때만 활성 (하위 경로에 다른 항목이 있는 경우) */
  end?: boolean;
}

const STAFF_ITEMS: NavItem[] = [
  // 신규 신청 목록은 /staff 통합 큐로 흡수됐다
  { to: "/staff", label: "검토 리스트", end: true },
  { to: "/staff/stats", label: "모니터링 통계" },
];

export default function SideNav({
  step,
  historyDepth,
  goBack,
  hasGoToLanding,
  onGoToLanding,
}: {
  step: number;
  historyDepth: number;
  goBack: (hops: number) => void;
  hasGoToLanding: boolean;
  onGoToLanding: () => void;
}) {
  const { pathname } = useLocation();
  const isStaff = pathname.startsWith("/staff");

  return (
    <nav className="shrink-0 border-b border-slate-200 bg-white print:hidden lg:w-56 lg:border-b-0 lg:border-r">
      <div className="flex flex-col gap-4 p-4 lg:sticky lg:top-10 lg:h-[calc(100vh-2.5rem)] lg:overflow-y-auto lg:p-5">
        <div className="hidden lg:block">
          <p className="text-sm font-bold leading-snug text-brand-700">
            소상공인
            <br />
            금융지원 체험
          </p>
        </div>

        {/* 모드 전환 */}
        <div>
          <p className="mb-1.5 hidden text-xs font-medium text-slate-400 lg:block">모드</p>
          <div className="inline-flex w-full rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-sm">
            <ModeLink to="/start" active={!isStaff} label="신청자" />
            <ModeLink to="/staff" active={isStaff} label="담당자" />
          </div>
        </div>

        {/*
          화면 이동. 신청자는 단일 링크("체험 시작") 대신 전체 흐름을 보여준다 — 오른쪽
          진행상황 패널과 같은 순서(`PIPELINE_STEPS`)라 두 패널이 다른 얘기를 하지 않는다.
          이 목록 자체가 이미 "지금 몇 단계인지"를 보여주므로, 예전에 xl 미만 구간을
          메우던 압축 "진행 상황" 박스는 중복이 되어 없앴다.
        */}
        <div className="min-w-0">
          <p className="mb-1.5 hidden text-xs font-medium text-slate-400 lg:block">화면</p>
          {isStaff ? (
            <ul className="flex flex-wrap gap-1 lg:flex-col">
              {STAFF_ITEMS.map((it) => (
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
              historyDepth={historyDepth}
              goBack={goBack}
              hasGoToLanding={hasGoToLanding}
              onGoToLanding={onGoToLanding}
            />
          )}
        </div>

        <p className="mt-auto hidden text-xs leading-relaxed text-slate-400 lg:block">
          로그인 없이 누구나 이용할 수 있는 체험 화면입니다.
        </p>
      </div>
    </nav>
  );
}

/**
 * 신청자 좌측 내비의 흐름 목록 — 오른쪽 `ApplicantProgressPanel`과 같은 `PIPELINE_STEPS`를
 * 쓴다. 완료된 단계는 **뒤로 돌아가는 링크**가 되되, 두 가지 방식을 쓴다:
 *
 *  - **1단계("/start")**: `AppShell`이 각 화면에서 등록해 준 핸들러를 `onGoToLanding`으로
 *    호출한다(`hasGoToLanding`은 그 핸들러가 있는지만 나타내는 불리언 — 실제 함수는 ref로
 *    들고 있어 매 렌더 참조가 바뀌어도 여기까지 리렌더가 번지지 않는다). "/start" 항목은
 *    처음 갈 때 `location.state`를 안 찍고 갈 수도 있어서(예: 좌측 모드 전환), 단순
 *    `navigate(-N)`(POP)만으로는 `Landing.tsx`가 읽는 `prefill`이 없어 폼이 비워질 수 있다.
 *    각 화면이 이미 갖고 있는 "조건 수정" 재구성 로직(`Preview.handleEdit`,
 *    `Result.goRescoreConditions` 등)을 대신 호출해야 값이 유지된다.
 *  - **2·3단계("/preview"·"/apply")**: 그 라우트는 처음 갈 때 이미 `state`와 함께 push됐으므로
 *    `goBack(hops)`(=`navigate(-hops)`)로 그 항목까지 되짚어 가면 값이 그대로 복원된다.
 *    `historyDepth`가 안전장치다 — 새로고침 직후처럼 이 세션에서 실제로 쌓은 히스토리가
 *    없으면(예: `/apply`를 새로고침해서 열어 되돌아갈 `/preview` 항목이 없음) 링크를 걸지
 *    않는다. 안 걸면 "완료" 표시만 하고 클릭할 수 없게 둔다 — 실제로 되돌아갈 데이터가
 *    있을 때만 클릭 가능해야 한다는 원칙(요청 확인)을 지킨다.
 */
function ApplicantFlowNav({
  step,
  historyDepth,
  goBack,
  hasGoToLanding,
  onGoToLanding,
}: {
  step: number;
  historyDepth: number;
  goBack: (hops: number) => void;
  hasGoToLanding: boolean;
  onGoToLanding: () => void;
}) {
  // 4·5·6단계는 전부 같은 라우트(/result)라 히스토리 깊이 계산은 4를 상한으로 본다.
  const routeStep = Math.min(step, 4);

  return (
    <ul className="flex flex-wrap gap-1 lg:flex-col lg:gap-0.5">
      {PIPELINE_STEPS.map((s) => {
        const isCurrent = s.n === step;
        const isDone = s.n < step;

        let onClick: (() => void) | null = null;
        if (isDone && s.n === 1) {
          onClick = hasGoToLanding ? onGoToLanding : null;
        } else if (isDone && (s.n === 2 || s.n === 3)) {
          const hops = routeStep - s.n;
          if (hops > 0 && hops <= historyDepth) onClick = () => goBack(hops);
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
