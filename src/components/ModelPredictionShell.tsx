/**
 * 모델링 예측 탭 — **껍데기**. 실제 내용은 다음 단계에서 채운다.
 *
 * 큐를 통과했지만(카운트다운 0) 모델 결과가 아직 없는 상태의 자리다.
 * 지금 모델 서버가 미연결이라 실제로 여기 머무르게 된다 — **그 사실을 숨기지 않는다.**
 * "준비 중"만 띄우고 이유를 감추면 사용자는 자기 신청이 진행되고 있다고 오해한다.
 *
 * ## TODO (다음 단계)
 *   1) 수치화된 예측 부실률 + 심사 트랙 배너
 *   2) ~~counterfactual 보완점~~ — 완료. `Result.tsx`/`StaffNewApplicationDetail.tsx`의
 *      `CounterfactualCard`(`opendata_CF` 기반)로 구현됨(2026-08-20).
 *   3) 통계 비교 탭과의 연결 — 같은 조건에 두 탭이 다른 수치를 말할 때의 문구·배치
 */
import { pick } from "../i18n/lang";
import { resultPartsDict } from "../i18n/dict/resultParts";

export default function ModelPredictionShell({
  lookupId,
  stalled,
  onRetry,
  onSeeStats,
}: {
  lookupId: string;
  /** 정체로 폴링을 멈춘 상태 */
  stalled: boolean;
  onRetry: () => void;
  onSeeStats: () => void;
}) {
  const t = pick(resultPartsDict).shell;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-indigo-100 px-3 py-1 text-sm font-bold text-indigo-700">
          {t.badge}
        </span>
        <span className="text-xs text-slate-500">{t.lookup(lookupId)}</span>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-slate-700">
        {t.bodyPre}
        <strong>{t.bodyStrong}</strong>
        {t.bodyMid}
        <strong className="font-mono">{lookupId}</strong>
        {t.bodyPost}
      </p>

      {/* 통계 탭과 무엇이 다른지 — 두 탭이 같은 조건에 다른 수치를 말하므로 미리 구분해 둔다 */}
      <div className="mt-6 overflow-hidden rounded-lg border border-slate-200">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-3 py-2 font-medium">{t.thItem}</th>
              <th className="px-3 py-2 font-medium">{t.thStats}</th>
              <th className="px-3 py-2 font-medium">{t.thThis}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <tr>
              <td className="px-3 py-2.5 font-medium text-slate-700">{t.rowRate}</td>
              <td className="px-3 py-2.5 text-slate-600">
                {t.rateStatsPre}<strong>{t.rateStatsStrong}</strong>
              </td>
              <td className="px-3 py-2.5 text-slate-600">
                <strong>{t.rateThisStrong}</strong>{t.rateThisPost}
              </td>
            </tr>
            <tr>
              <td className="px-3 py-2.5 font-medium text-slate-700">{t.rowTip}</td>
              <td className="px-3 py-2.5 text-slate-600">
                {t.tipStatsPre}<strong>{t.tipStatsStrong}</strong>
              </td>
              <td className="px-3 py-2.5 text-slate-600">
                {t.tipThisPre}<strong>{t.tipThisStrong}</strong>
              </td>
            </tr>
            <tr>
              <td className="px-3 py-2.5 font-medium text-slate-700">{t.rowBasis}</td>
              <td className="px-3 py-2.5 text-slate-600">{t.basisStats}</td>
              <td className="px-3 py-2.5 text-slate-600">{t.basisThis}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        {stalled && (
          <button
            onClick={onRetry}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            {t.retry}
          </button>
        )}
        <button
          onClick={onSeeStats}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700"
        >
          {t.seeStats}
        </button>
      </div>
    </section>
  );
}
