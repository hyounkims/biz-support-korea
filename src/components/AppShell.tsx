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
import { useLocation, useNavigationType } from "react-router-dom";
import { pick } from "../i18n/lang";
import { useLang } from "../i18n/LanguageProvider";
import { shellDict } from "../i18n/dict/shell";
import SideNav from "./SideNav";
import ApplicantProgressPanel from "./ApplicantProgressPanel";
import StaffContextPanel from "./StaffContextPanel";

/**
 * 현재 파이프라인 단계 + "완료된 단계로 돌아가기" 핸들러 등록소.
 *
 * 기본값은 경로에서 추정하고, 더 정확히 아는 화면(결과 화면은 심사중인지 결과가 왔는지
 * 안다)이 `useProgressStep`으로 덮어쓴다.
 *
 * **왜 브라우저 히스토리(`navigate(-N)`)로 되돌리지 않는가**: 처음엔 그렇게 했다가, 조회번호로
 * `/result`에 **직접** 들어온 경우(이전·`/preview`·`/apply`를 아예 거치지 않은 히스토리)에
 * 깨진다는 걸 발견했다(요청 확인) — 몇 칸을 갈지 계산해도 그 자리에 실제로 원하는 화면이
 * 있다는 보장이 없다. 대신 각 화면이 이미 갖고 있는 "조건 수정"/"다시 심사" 재구성 로직
 * (`Preview.handleEdit`, `Result.goRescoreConditions`/`goRescoreStats`/`goRescoreDetails` 등,
 * `inputQuery`·`match`처럼 **서버에 남아 있는 데이터**로 다시 만든다)을 좌측 내비가 그대로
 * 호출한다. 브라우저에 어떤 히스토리가 쌓여 있는지와 무관하게 항상 옳다.
 *
 * **ref로 들고 있는 이유**: 각 화면의 핸들러는 `match`/`extras` 같은 그때그때 값을 클로저로
 * 잡고 있어 매 렌더 새 함수다. 이걸 `useState`에 담으면(예전 버전) 렌더마다 effect가
 * cleanup→재등록을 반복하며 `AppShell`을 다시 렌더시키고, 그게 다시 새 함수를 만들어
 * 무한 렌더 루프가 된다. ref 대입은 렌더링 도중 해도 리렌더를 유발하지 않으므로, 렌더
 * 자체에서 최신 함수를 반영하고 **"눌러도 되는지"(단계별 있음/없음)만** state로 다룬다.
 */
const ProgressContext = createContext<{
  step: number;
  setStep: (n: number) => void;
  backHandlersRef: { current: Partial<Record<number, () => void>> };
  availableBackSteps: Record<number, boolean>;
  setStepAvailable: (n: number, available: boolean) => void;
  staffStepUnlocked: boolean;
  setStaffStepUnlocked: (v: boolean) => void;
}>({
  step: 1,
  setStep: () => {},
  backHandlersRef: { current: {} },
  availableBackSteps: {},
  setStepAvailable: () => {},
  staffStepUnlocked: false,
  setStaffStepUnlocked: () => {},
});

/** 페이지가 자신의 단계를 알릴 때 쓴다. 값이 바뀔 때만 반영된다 */
export function useProgressStep(step: number) {
  const { setStep } = useContext(ProgressContext);
  useEffect(() => {
    setStep(step);
  }, [step, setStep]);
}

/**
 * `Result.tsx` 전용 — 결과를 받아도 4단계(모형 계산 및 결과)에 그대로 머무르되
 * (요청 확인: 화면·라우트가 그대로인데 단계 번호만 앞서가면 헷갈린다), 5단계(담당자 검토)를
 * "이동 가능"으로 켠다. 좌측 내비는 `step === 4 && staffStepUnlocked`일 때만 5단계를
 * 클릭 가능하게 그린다 — 다른 화면으로 넘어가 `step`이 바뀌면 이 값이 남아 있어도 자동으로
 * 무시된다.
 */
export function useStaffStepUnlocked(unlocked: boolean) {
  const { staffStepUnlocked, setStaffStepUnlocked } = useContext(ProgressContext);
  useEffect(() => {
    if (unlocked !== staffStepUnlocked) setStaffStepUnlocked(unlocked);
  }, [unlocked, staffStepUnlocked, setStaffStepUnlocked]);
}

/**
 * 페이지가 "`stepNumber`단계로 돌아가기"를 어떻게 할지 등록한다. `fn`이 `null`이면(예: 아직
 * 재구성할 조건이 없음) 좌측 내비는 그 단계를 완료 표시만 하고 클릭할 수 없게 둔다.
 *
 * `fn` 자체는 매 렌더 새 참조라도 안전하다 — ref 대입은 effect 밖(렌더 중)에서 하고,
 * effect는 "있음/없음" 불리언이 실제로 바뀔 때만 그 단계의 가용성을 갱신한다.
 */
function useGoToStepHandler(stepNumber: number, fn: (() => void) | null) {
  const { backHandlersRef, availableBackSteps, setStepAvailable } = useContext(ProgressContext);
  backHandlersRef.current[stepNumber] = fn ?? undefined;
  const available = fn !== null;
  useEffect(() => {
    if (availableBackSteps[stepNumber] !== available) setStepAvailable(stepNumber, available);
  }, [stepNumber, available, availableBackSteps, setStepAvailable]);
  // 화면을 떠날 때(언마운트) 그 단계의 가용성을 즉시 꺼 둔다 — 다음 화면이 같은 단계를
  // 다시 등록하지 않으면(예: 다른 단계로는 못 돌아가는 화면) 이전 화면의 값이 그대로
  // 남아 좌측 내비가 죽은 버튼을 눌러도 되는 것처럼 보일 수 있어서다.
  useEffect(() => {
    return () => setStepAvailable(stepNumber, false);
  }, [stepNumber, setStepAvailable]);
}

/** 1단계(조건 입력)로 돌아가는 핸들러 등록 — `Preview`/`ApplyDetails`/`Result`가 각자 쓴다. */
export function useGoToLandingHandler(fn: (() => void) | null) {
  useGoToStepHandler(1, fn);
}

/** 2단계(유사 집단 비교)로 돌아가는 핸들러 등록 — `ApplyDetails`/`Result`가 각자 쓴다. */
export function useGoToPreviewHandler(fn: (() => void) | null) {
  useGoToStepHandler(2, fn);
}

/** 3단계(심사 접수)로 돌아가는 핸들러 등록 — `Result`가 쓴다. */
export function useGoToApplyHandler(fn: (() => void) | null) {
  useGoToStepHandler(3, fn);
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

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const { lang, setLang } = useLang();
  const isStaff = pathname.startsWith("/staff");
  const [step, setStep] = useState(() => stepFromPath(pathname));
  const backHandlersRef = useRef<Partial<Record<number, () => void>>>({});
  const [availableBackSteps, setAvailableBackSteps] = useState<Record<number, boolean>>({});
  const [staffStepUnlocked, setStaffStepUnlocked] = useState(false);
  // 중복 갱신을 한 번 더 막는다 — 호출부(useGoToStepHandler)도 이미 걸러 주지만, 두 군데서
  // 막아도 손해는 없고 여기서 막으면 이 함수 하나만 보고도 안전한지 알 수 있다.
  const setStepAvailable = useCallback((n: number, available: boolean) => {
    setAvailableBackSteps((prev) => (prev[n] === available ? prev : { ...prev, [n]: available }));
  }, []);
  // ref 참조라 바뀌지 않는다 — SideNav에 안정된 콜백 하나만 내려준다.
  const invokeGoToStep = useCallback((n: number) => {
    backHandlersRef.current[n]?.();
  }, []);

  useScrollToTopOnNavigate(pathname);

  // 경로가 바뀌면 일단 경로 기준으로 되돌린다 — 화면이 더 정확한 값을 알면 곧 덮어쓴다.
  useEffect(() => {
    setStep(stepFromPath(pathname));
  }, [pathname]);

  return (
    <ProgressContext.Provider
      value={{
        step,
        setStep,
        backHandlersRef,
        availableBackSteps,
        setStepAvailable,
        staffStepUnlocked,
        setStaffStepUnlocked,
      }}
    >
      {/*
        ⚠ ExperienceBadge에는 `print:hidden`을 붙이지 않는다. "체험 모드 · 실제 심사 결과가
        아닙니다"는 §1.1-4 상시 고지이고, **인쇄물은 남에게 건네지는 물건이라 화면보다 더
        필요하다.** 아래 셸(내비·보조 패널)만 인쇄에서 뺀다 — 결과 설명서를 뽑을 때
        사이드바까지 찍히면 종이 한 장이 셸로 채워진다.
      */}
      <div className="mx-auto flex w-full max-w-[110rem] flex-col lg:flex-row">
        <SideNav
          step={step}
          availableBackSteps={availableBackSteps}
          onGoToStep={invokeGoToStep}
          staffStepUnlocked={staffStepUnlocked}
        />
        <main className="min-w-0 flex-1">
          <div className="flex justify-end px-4 pt-3 print:hidden">
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value === "en" ? "en" : "ko")}
              aria-label={pick(shellDict).languageLabel}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-600"
            >
              <option value="ko">KO</option>
              <option value="en">EN</option>
            </select>
          </div>
          {children}
        </main>
        <aside className="hidden w-72 shrink-0 border-l border-slate-200 bg-white/60 print:hidden xl:block">
          <div className="sticky top-10 max-h-[calc(100vh-2.5rem)] overflow-y-auto p-5">
            {isStaff ? <StaffContextPanel /> : <ApplicantProgressPanel step={step} />}
          </div>
        </aside>
      </div>
    </ProgressContext.Provider>
  );
}
