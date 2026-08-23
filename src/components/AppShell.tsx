/**
 * PC 3단 레이아웃 셸 — 좌측 내비 / 본문 / 우측 컨텍스트 패널.
 *
 * 왜 셸을 두는가: 본문이 세로로만 길고 좌우가 비어 있어 PC에서 읽기 불편했다. 양옆을
 * 채우되 **본문 폭은 그대로 유지**한다(긴 줄은 읽기 어려우므로 넓히지 않는다).
 *
 * 반응형:
 *   - `lg`(1024px) 미만: 좌측 내비가 상단 가로 바로 내려온다 (모바일 동작 유지)
 *   - `xl`(1280px) 미만: 우측 패널을 감춘다 — 보조 정보라 없어도 본문은 완결적이다
 *
 * 체험 모드 고지(`ExperienceBadge`)는 사이드바로 옮기지 않고 최상단 전체 폭에 남긴다.
 * 사이드바는 좁은 화면에서 접히는데, 공공성 고지(설계 §1.1-4)는 화면 크기와 무관하게
 * 항상 보여야 하기 때문이다.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useState } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import ExperienceBadge from "./ExperienceBadge";
import SideNav from "./SideNav";
import ApplicantProgressPanel from "./ApplicantProgressPanel";
import StaffContextPanel from "./StaffContextPanel";

/**
 * 현재 파이프라인 단계. 기본값은 경로에서 추정하고, 더 정확히 아는 화면(결과 화면은
 * 심사중인지 결과가 왔는지 안다)이 `useProgressStep`으로 덮어쓴다.
 */
const ProgressContext = createContext<{
  step: number;
  setStep: (n: number) => void;
}>({ step: 1, setStep: () => {} });

/** 페이지가 자신의 단계를 알릴 때 쓴다. 값이 바뀔 때만 반영된다 */
export function useProgressStep(step: number) {
  const { setStep } = useContext(ProgressContext);
  useEffect(() => {
    setStep(step);
  }, [step, setStep]);
}

function stepFromPath(pathname: string): number {
  if (pathname.startsWith("/preview")) return 2;
  if (pathname.startsWith("/apply")) return 3;
  if (pathname.startsWith("/result")) return 4;
  return 1;
}

/**
 * 화면을 옮기면 스크롤을 맨 위로 올린다.
 *
 * 스크롤 주체는 `document`다 — 이 셸에 고정 높이나 `overflow` 컨테이너가 없어서
 * `window.scrollTo`가 그대로 먹는다(sticky 요소들이 뷰포트 기준으로 도는 것이 그 증거다).
 * 페이지마다 넣지 않고 여기 한 곳에 두면 라우트 전환 12곳이 전부 덮인다.
 *
 * **뒤로/앞으로(POP)는 예외**다 — 브라우저의 위치 복원이 살아 있다(이 앱은 react-router의
 * `ScrollRestoration`을 쓰지 않아 `history.scrollRestoration`이 `auto`로 남아 있다).
 * `/apply`의 "← 가상 결과로"와 브라우저 뒤로가기가 여기 해당하고, 담당자가 검토 리스트로
 * 돌아갈 때도 이 경로를 타 **보던 행 위치가 복원된다**(그래서 상세 화면의 "← 검토 리스트"는
 * `navigate("/staff")`가 아니라 뒤로가기를 쓴다 — `StaffNewApplicationDetail` 참조).
 *
 * 목적지 경로로 예외를 두지 않는 이유: `/staff`를 통째로 빼면 사이드바에서 처음 들어올 때도
 * 스크롤이 안 올라가고, 정작 "리스트로 복귀"에서는 상세 화면의 스크롤 위치가 남을 뿐
 * 보던 행으로 돌아가지도 못한다. 복원은 POP이 해야 하는 일이다.
 *
 * `useLayoutEffect`인 이유: 페인트 전에 올려야 새 화면이 중간에서 시작했다가 튀는 것이
 * 보이지 않는다.
 */
function useScrollToTopOnNavigate(pathname: string) {
  const navType = useNavigationType();
  useLayoutEffect(() => {
    if (navType === "POP") return;
    window.scrollTo(0, 0);
  }, [pathname, navType]);
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const isStaff = pathname.startsWith("/staff");
  const [step, setStep] = useState(() => stepFromPath(pathname));

  useScrollToTopOnNavigate(pathname);

  // 경로가 바뀌면 일단 경로 기준으로 되돌린다 — 화면이 더 정확한 값을 알면 곧 덮어쓴다.
  useEffect(() => {
    setStep(stepFromPath(pathname));
  }, [pathname]);

  return (
    <ProgressContext.Provider value={{ step, setStep }}>
      {/*
        ⚠ ExperienceBadge에는 `print:hidden`을 붙이지 않는다. "체험 모드 · 실제 심사 결과가
        아닙니다"는 §1.1-4 상시 고지이고, **인쇄물은 남에게 건네지는 물건이라 화면보다 더
        필요하다.** 아래 셸(내비·보조 패널)만 인쇄에서 뺀다 — 결과 설명서를 뽑을 때
        사이드바까지 찍히면 종이 한 장이 셸로 채워진다.
      */}
      <ExperienceBadge />
      <div className="mx-auto flex w-full max-w-[110rem] flex-col lg:flex-row">
        <SideNav step={step} />
        <main className="min-w-0 flex-1">{children}</main>
        <aside className="hidden w-72 shrink-0 border-l border-slate-200 bg-white/60 print:hidden xl:block">
          <div className="sticky top-10 max-h-[calc(100vh-2.5rem)] overflow-y-auto p-5">
            {isStaff ? <StaffContextPanel /> : <ApplicantProgressPanel step={step} />}
          </div>
        </aside>
      </div>
    </ProgressContext.Provider>
  );
}
