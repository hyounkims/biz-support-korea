/**
 * 심사 트랙 배지 — 호버 시 "사람이 직접 심사한다"는 툴팁을 띄운다.
 *
 * 배지가 뜨는 자리(신청자 결과, 대표 사례 카드, 담당자 리스트·상세)마다 문구가 갈라지지
 * 않게 한 컴포넌트로 모았다. 라벨은 `REVIEW_TRACK_STYLE`에서만 가져온다 —
 * "승인 유력 / 자동승인"을 쓰지 않는 이유는 constants.ts 주석 참조.
 *
 * `mode`가 시제를 고른다:
 *   `new`  — 신규 접수건. "정밀심사 대상" (앞으로 어떻게 볼지)
 *   `past` — 과거 이력.   "정밀심사 구간" (지금 기준이라면 여기)
 * 과거 건은 이 트랙 체계로 심사된 것이 아니므로 `past`에는 시점 단서를 함께 붙인다.
 *
 * 툴팁은 네이티브 `title`이 아니라 커스텀 구현이다(즉시 표시 + 모바일에서 탭으로도 보이게
 * `focus`를 함께 받는다). 예전에는 이 파일 안에 `absolute`로 박혀 있었는데, 담당자 검토
 * 리스트처럼 조상에 `overflow-hidden`/`overflow-x-auto`가 있으면 잘렸다(맨 위 행은 위쪽이,
 * 오른쪽 끝 열은 오른쪽이). 지금은 공유 `ui/Tooltip`(portal + fixed)에 맡긴다.
 */
import type { Verdict } from "../domain/types";
import {
  HUMAN_REVIEW_TOOLTIP,
  PAST_TRACK_QUALIFIER,
  REVIEW_TRACK_STYLE,
} from "../domain/constants";
import Tooltip from "./ui/Tooltip";

export default function TrackBadge({
  verdict,
  mode,
  size = "md",
  compact = false,
  showHint = false,
}: {
  verdict: Verdict;
  /** `new` = 신규 접수건("…대상") / `past` = 과거 이력("지금 기준: …구간") */
  mode: "new" | "past";
  size?: "sm" | "md";
  /**
   * 트랙명만 표시("신속심사"). **열 머리글이 이미 "심사 트랙"이라 시제가 자명한 표 안에서만
   * 쓴다** — 전체 라벨은 좁은 칸에서 두 줄로 접혀 행 높이를 키운다.
   * 단독으로 뜨는 배지에는 쓰지 않는다(시제 단서가 사라진다).
   */
  compact?: boolean;
  /** 트랙별 부가 설명(hint)까지 툴팁에 함께 넣을지 */
  showHint?: boolean;
}) {
  const t = REVIEW_TRACK_STYLE[verdict];
  const pad = size === "sm" ? "px-2 py-0.5 text-xs" : "px-3 py-1 text-sm";
  const label = compact
    ? t.track
    : mode === "past"
      ? `${PAST_TRACK_QUALIFIER}: ${t.pastLabel}`
      : t.newLabel;

  return (
    <Tooltip
      content={
        <>
          {HUMAN_REVIEW_TOOLTIP}
          {showHint && <span className="mt-1.5 block text-slate-300">{t.hint}</span>}
        </>
      }
    >
      {/* `cursor-help` — 눌러서 이동하는 게 아니라 올려서 설명을 보는 요소다.
          전역 `button { cursor: pointer }` 규칙과 섞이지 않게 span으로 둔다. */}
      <span
        tabIndex={0}
        className={`cursor-help whitespace-nowrap rounded-full font-bold ${pad} ${t.badge} focus:outline-none focus:ring-2 focus:ring-slate-400`}
      >
        {label}
      </span>
    </Tooltip>
  );
}
