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
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";
import ExperienceBadge from "./ExperienceBadge";
import SideNav from "./SideNav";
import ApplicantProgressPanel from "./ApplicantProgressPanel";
import StaffContextPanel from "./StaffContextPanel";

/**
 * 현재 파이프라인 단계 + "1단계(조건 입력)로 돌아가기" 핸들러.
 *
 * 기본값은 경로에서 추정하고, 더 정확히 아는 화면(결과 화면은 심사중인지 결과가 왔는지
 * 안다)이 `useProgressStep`으로 덮어쓴다.
 *
 * `landingRef`가 별도로 있는 이유(§좌측 내비 "완료 단계로 돌아가기" 참조): "/"(1단계) 항목은
 * 앱이 처음 열릴 때 생긴 히스토리라 `state`가 찍힌 적이 없다. 그래서 `navigate(-N)`으로
 * 돌아가면 `Landing.tsx`가 읽는 `prefill`이 없어 폼이 비워진다. 각 화면(Preview/ApplyDetails/
 * Result)은 이미 자기 나름의 "조건 수정" 재구성 로직을 갖고 있으므로(예: `Preview.handleEdit`,
 * `Result.goRescoreConditions`), 그 함수를 여기 등록해 좌측 내비가 대신 호출하게 한다.
 *
 * **ref로 들고 있는 이유**: 각 화면의 핸들러는 `match`/`extras` 같은 그때그때 값을 클로저로
 * 잡고 있어 매 렌더 새 함수다. 이걸 `useState`에 담으면(예전 버전) 렌더마다 effect가
 * cleanup→재등록을 반복하며 `AppShell`을 다시 렌더시키고, 그게 다시 새 함수를 만들어
 * 무한 렌더 루프가 된다. ref 대입은 렌더링 도중 해도 리렌더를 유발하지 않으므로, 렌더
 * 자체에서 최신 함수를 반영하고 **"버튼을 눌러도 되는지"(있음/없음)만** state로 다룬다.
 */
const ProgressContext = createContext<{
  step: number;
  setStep: (n: number) => void;
  landingRef: { current: (() => void) | null };
  hasLanding: boolean;
  setHasLanding: (v: boolean) => void;
}>({
  step: 1,
  setStep: () => {},
  landingRef: { current: null },
  hasLanding: false,
  setHasLanding: () => {},
});

/** 페이지가 자신의 단계를 알릴 때 쓴다. 값이 바뀔 때만 반영된다 */
export function useProgressStep(step: number) {
  const { setStep } = useContext(ProgressContext);
  useEffect(() => {
    setStep(step);
  }, [step, setStep]);
}

/**
 * 페이지가 "1단계로 돌아가기"를 어떻게 할지 등록한다. `fn`이 `null`이면(예: 아직 재구성할
 * 조건이 없음) 좌측 내비는 그 단계를 완료 표시만 하고 클릭할 수 없게 둔다.
 *
 * `fn` 자체는 매 렌더 새 참조라도 안전하다 — ref 대입은 effect 밖(렌더 중)에서 하고,
 * effect는 "있음/없음" 불리언이 실제로 바뀔 때만(같은 렌더에서 계속 true→true면 재실행
 * 안 함) `hasLanding`을 갱신한다.
 */
export function useGoToLandingHandler(fn: (() => void) | null) {
  const { landingRef, hasLanding, setHasLanding } = useContext(ProgressContext);
  landingRef.current = fn;
  const available = fn !== null;
  useEffect(() => {
    if (available !== hasLanding) setHasLanding(available);
  }, [available, hasLanding, setHasLanding]);
}

function stepFromPath(pathname: string): number {
  if (pathname.startsWith("/start")) return 1;
  if (pathname.startsWith("/preview")) return 2;
  if (pathname.startsWith("/apply")) return 3;
  if (pathname.startsWith("/result")) return 4;
  // "/" (설명 페이지)는 흐름 시작 전이라 0이다 — PIPELINE_STEPS엔 0번이 없어
  // 좌측 내비·우측 패널 모두 "아직 시작 전" 상태(아무 단계도 강조되지 않음)로 자연스럽게 렌더된다.
  return 0;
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

/**
 * 이번 SPA 세션에서 **우리가 직접 쌓은** 뒤로 갈 수 있는 깊이 + 안전한 다단계 뒤로가기.
 *
 * 좌측 내비의 "완료 단계로 돌아가기"(2·3단계, `/preview`·`/apply`) 링크가 `navigate(-N)`을
 * 쓰는데, 그 히스토리 항목이 실제로 이 앱 안에서 만든 것인지 모르면 N이 너무 커서 SPA 밖
 * (브라우저 이전 페이지)으로 나가 버릴 수 있다. `depth`가 그 상한이다.
 *
 * localStorage 등 영속 저장소를 쓰지 않는다(설계 §11) — 새로고침하면 0으로 되돌아가는
 * 것이 맞다. 새로고침 직후에는 실제로 되돌아갈 SPA 내부 히스토리가 없기 때문이다.
 *
 * `goBack(hops)`가 필요한 이유: `history.go(-hops)`는 몇 칸을 건너뛰든 popstate를 **한 번만**
 * 낸다. 아래 효과가 POP마다 무조건 1씩만 깎으면, 2·3칸을 한 번에 뒤로 간 뒤에는 `depth`가
 * 실제보다 커진 채로 남아 다음 클릭이 SPA 밖으로 나갈 수 있다. 그래서 다단계 이동은 이
 * 함수로만 하고, 그만큼을 직접 깎은 뒤 `suppressNextPop`으로 효과의 -1을 한 번 죽인다.
 */
function useHistoryDepth(pathname: string): {
  depth: number;
  goBack: (hops: number) => void;
} {
  const navType = useNavigationType();
  const navigate = useNavigate();
  const [depth, setDepth] = useState(0);
  const suppressNextPop = useRef(false);

  useEffect(() => {
    if (navType === "PUSH") {
      setDepth((d) => d + 1);
    } else if (navType === "POP") {
      if (suppressNextPop.current) {
        suppressNextPop.current = false;
      } else {
        setDepth((d) => Math.max(0, d - 1));
      }
    }
  }, [pathname, navType]);

  const goBack = useCallback(
    (hops: number) => {
      setDepth((d) => Math.max(0, d - hops));
      suppressNextPop.current = true;
      navigate(-hops);
    },
    [navigate],
  );

  return { depth, goBack };
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const isStaff = pathname.startsWith("/staff");
  const [step, setStep] = useState(() => stepFromPath(pathname));
  const { depth: historyDepth, goBack } = useHistoryDepth(pathname);
  const landingRef = useRef<(() => void) | null>(null);
  const [hasLanding, setHasLanding] = useState(false);
  // ref 참조라 바뀌지 않는다 — SideNav에 안정된 콜백 하나만 내려준다.
  const invokeGoToLanding = useCallback(() => {
    landingRef.current?.();
  }, []);

  useScrollToTopOnNavigate(pathname);

  // 경로가 바뀌면 일단 경로 기준으로 되돌린다 — 화면이 더 정확한 값을 알면 곧 덮어쓴다.
  useEffect(() => {
    setStep(stepFromPath(pathname));
  }, [pathname]);

  return (
    <ProgressContext.Provider value={{ step, setStep, landingRef, hasLanding, setHasLanding }}>
      {/*
        ⚠ ExperienceBadge에는 `print:hidden`을 붙이지 않는다. "체험 모드 · 실제 심사 결과가
        아닙니다"는 §1.1-4 상시 고지이고, **인쇄물은 남에게 건네지는 물건이라 화면보다 더
        필요하다.** 아래 셸(내비·보조 패널)만 인쇄에서 뺀다 — 결과 설명서를 뽑을 때
        사이드바까지 찍히면 종이 한 장이 셸로 채워진다.
      */}
      <ExperienceBadge />
      <div className="mx-auto flex w-full max-w-[110rem] flex-col lg:flex-row">
        <SideNav
          step={step}
          historyDepth={historyDepth}
          goBack={goBack}
          hasGoToLanding={hasLanding}
          onGoToLanding={invokeGoToLanding}
        />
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
