/**
 * 공유 툴팁 — **portal + `position: fixed`**로 띄운다.
 *
 * ## 왜 portal인가
 *
 * 예전 구현(TrackBadge 안에 박혀 있던 `absolute bottom-full left-0`)은 조상에
 * `overflow-hidden`이나 `overflow-x-auto`가 있으면 잘렸다. 담당자 검토 리스트가 정확히 그
 * 구조라(카드의 `overflow-hidden` + 표의 `overflow-x-auto`) **맨 위 행에서는 위쪽이,
 * 오른쪽 끝 열에서는 오른쪽이 잘려 보였다.** 클리핑 컨텍스트 밖(`document.body`)에 그리면
 * 그 문제가 원천적으로 사라진다.
 *
 * ## 네이티브 `title`을 쓰지 않는 이유
 *
 * 이 툴팁이 담는 것 중에는 "모든 심사는 담당자가 직접 합니다" 같은 **반드시 읽혀야 하는
 * 고지**가 있다. 네이티브 `title`은 표시까지 1초쯤 걸리고 터치 기기에서는 아예 안 뜬다.
 * hover와 focus를 함께 받아 키보드·모바일에서도 도달할 수 있게 한다.
 *
 * (차트의 보조 수치처럼 "있으면 좋은" 값은 반대로 네이티브 `<title>`을 쓴다 — SVG 안에서
 * 이 컴포넌트를 쓰면 같은 클리핑 문제가 재발하기 때문이다.)
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { pick } from "../../i18n/lang";
import { shellDict } from "../../i18n/dict/shell";

/** 트리거와 툴팁 사이 간격 */
const GAP = 6;
/** 뷰포트 가장자리 최소 여백 */
const MARGIN = 8;
/**
 * 화면 맨 위는 `ExperienceBadge`("체험 모드 · 실제 심사 결과가 아닙니다")가 `sticky top-0`으로
 * 점유한다. 그 고지는 **항상 보여야 하므로**(설계 §1.1-4) 툴팁이 그 위로 올라오지 못하게
 * 상단 경계를 배지 높이만큼 내려 잡는다. 배지는 `text-xs sm:text-sm` + `py-2`라 33~37px이고
 * 여유를 둬 44px로 잡았다. z-index도 배지(z-20)보다 낮게 둬서, 계산이 어긋나도 배지가 이긴다.
 */
const TOP_SAFE = 44;
const WIDTH = 256;

export default function Tooltip({
  content,
  children,
  className = "",
}: {
  content: ReactNode;
  /** 툴팁을 띄울 트리거. 키보드로 닿아야 하면 `tabIndex={0}`을 직접 붙인다 */
  children: ReactNode;
  className?: string;
}) {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  /** 계산 전에는 null — 좌상단에서 툴팁이 튀어 들어오는 것을 막는다 */
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const place = useCallback(() => {
    const trigger = triggerRef.current;
    const tip = tipRef.current;
    if (!trigger || !tip) return;

    const r = trigger.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // 기본은 위. 위 공간이 모자라면 아래로 뒤집는다(표 맨 위 행에서 잘리던 경우).
    // 상단 경계는 MARGIN이 아니라 TOP_SAFE — 공공성 고지 배지를 덮지 않기 위해서다.
    let top = r.top - t.height - GAP;
    if (top < TOP_SAFE) {
      top = r.bottom + GAP;
      // 아래도 모자라면 뷰포트 안으로 밀어 넣는다(그래도 배지 아래까지만)
      if (top + t.height > vh - MARGIN) top = Math.max(TOP_SAFE, vh - MARGIN - t.height);
    }

    // 기본은 좌측 정렬. 오른쪽으로 넘치면 당겨 온다(표 오른쪽 끝 열에서 잘리던 경우).
    let left = r.left;
    if (left + t.width > vw - MARGIN) left = vw - MARGIN - t.width;
    if (left < MARGIN) left = MARGIN;

    setPos({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    place();
  }, [open, place]);

  // 열려 있는 동안 스크롤·리사이즈를 따라간다. `true`(capture)라야 내부 스크롤 컨테이너
  // (표의 가로 스크롤 등)의 스크롤도 잡힌다.
  useEffect(() => {
    if (!open) return;
    const onChange = () => place();
    window.addEventListener("scroll", onChange, true);
    window.addEventListener("resize", onChange);
    return () => {
      window.removeEventListener("scroll", onChange, true);
      window.removeEventListener("resize", onChange);
    };
  }, [open, place]);

  return (
    <>
      <span
        ref={triggerRef}
        className={`inline-flex ${className}`}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        // React의 onFocus/onBlur는 focusin/focusout이라 자식에서 올라온다 —
        // 트리거에 tabIndex를 준 호출부가 그대로 동작한다.
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        {children}
      </span>
      {open &&
        createPortal(
          <div
            ref={tipRef}
            role="tooltip"
            style={{
              position: "fixed",
              top: pos?.top ?? 0,
              left: pos?.left ?? 0,
              width: WIDTH,
              maxWidth: `calc(100vw - ${MARGIN * 2}px)`,
              visibility: pos ? "visible" : "hidden",
            }}
            /* z-[15]: 본문 sticky 바(z-10)보다는 위, ExperienceBadge(z-20)보다는 아래 */
            className="pointer-events-none z-[15] rounded-md bg-slate-900 px-3 py-2 text-left text-xs font-normal leading-relaxed text-white shadow-lg print:hidden"
          >
            {content}
          </div>,
          document.body,
        )}
    </>
  );
}

/**
 * 물음표 마커 + 툴팁. "익숙해지면 안 읽어도 되는 설명"을 본문에서 걷어낼 때 쓴다.
 *
 * ⚠ 아무 문구나 이걸로 접으면 안 된다 — 고지·면책·표본 한계처럼 **항상 보여야 하는 문구**는
 * 본문에 남긴다(설계 §1.1-4). 여기 들어갈 것은 조작 설명·읽는 법 안내다.
 */
export function InfoTip({ content, label }: { content: ReactNode; label?: string }) {
  const aria = label ?? pick(shellDict).infoTipLabel;
  return (
    <Tooltip content={content} className="align-middle">
      <button
        type="button"
        aria-label={aria}
        // 클릭으로 뭔가 일어나지 않는다 — hover/focus 트리거일 뿐이라 기본 동작을 막는다.
        onClick={(e) => e.preventDefault()}
        className="ml-1 inline-flex h-4 w-4 items-center justify-center rounded-full border border-slate-300 text-[10px] font-bold leading-none text-slate-400 transition hover:border-slate-500 hover:text-slate-600 focus:outline-none focus:ring-2 focus:ring-slate-400"
      >
        ?
      </button>
    </Tooltip>
  );
}
