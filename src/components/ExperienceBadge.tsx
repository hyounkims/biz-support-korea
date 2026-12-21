/**
 * 상단 고정 배지 — 체험 모드 고지 (설계 §7.1 / §1.1-4).
 *
 * "가상 사례"라는 표현은 쓰지 않는다. mock 데이터를 쓰던 시절의 문구이며, 지금 비교에
 * 사용하는 통계는 **실제로 승인·실행된 대출을 집계한 값**이다(개인정보는 제외·마스킹).
 * 사실과 다른 고지는 공공성 요건에 오히려 어긋난다 — 정확히 "심사 결과가 실제가 아니다"만
 * 알린다.
 */
import { pick } from "../i18n/lang";
import { shellDict } from "../i18n/dict/shell";

export default function ExperienceBadge() {
  const t = pick(shellDict);
  return (
    <div className="sticky top-0 z-20 w-full bg-slate-900 px-4 py-2 text-center text-xs text-white sm:text-sm">
      {t.experienceNotice}
    </div>
  );
}
