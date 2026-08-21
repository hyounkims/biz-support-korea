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

/*
  항목이 하나뿐이다. 조회번호 재조회는 **체험 시작 화면 맨 위**에 입력칸으로 두었다 —
  NavLink에 해시(`/#lookup`)를 걸면 같은 라우트에서는 스크롤이 일어나지 않아
  "눌러도 아무 일이 없는" 메뉴가 된다. 동작하지 않는 입구는 없는 것보다 나쁘다.
*/
const APPLICANT_ITEMS: NavItem[] = [{ to: "/", label: "체험 시작", end: true }];

const STAFF_ITEMS: NavItem[] = [
  // 신규 신청 목록은 /staff 통합 큐로 흡수됐다
  { to: "/staff", label: "검토 리스트", end: true },
  { to: "/staff/stats", label: "모니터링 통계" },
];

export default function SideNav({ step }: { step: number }) {
  const { pathname } = useLocation();
  const isStaff = pathname.startsWith("/staff");
  const items = isStaff ? STAFF_ITEMS : APPLICANT_ITEMS;
  const currentStep = PIPELINE_STEPS.find((s) => s.n === step);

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
            <ModeLink to="/" active={!isStaff} label="신청자" />
            <ModeLink to="/staff" active={isStaff} label="담당자" />
          </div>
        </div>

        {/* 화면 이동 */}
        <div className="min-w-0">
          <p className="mb-1.5 hidden text-xs font-medium text-slate-400 lg:block">화면</p>
          <ul className="flex flex-wrap gap-1 lg:flex-col">
            {items.map((it) => (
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
        </div>

        {/*
          우측 패널은 xl 미만에서 감춰지므로, 그 폭(1024~1280px)에서는 진행 상황을 볼
          방법이 없어진다. 여기 압축 표시를 두어 그 구간을 메운다 (xl 이상에서는 우측
          패널과 중복이라 감춘다).
        */}
        {!isStaff && currentStep && (
          <div className="hidden rounded-lg border border-slate-200 bg-slate-50 p-3 lg:block xl:hidden">
            <p className="text-xs font-medium text-slate-400">진행 상황</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-800">
              {currentStep.n}/{PIPELINE_STEPS.length} {currentStep.label}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">{currentStep.desc}</p>
          </div>
        )}

        <p className="mt-auto hidden text-xs leading-relaxed text-slate-400 lg:block">
          로그인 없이 누구나 이용할 수 있는 체험 화면입니다.
        </p>
      </div>
    </nav>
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
