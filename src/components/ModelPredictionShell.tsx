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
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-indigo-100 px-3 py-1 text-sm font-bold text-indigo-700">
          모형 계산 대기
        </span>
        <span className="text-xs text-slate-500">조회번호 {lookupId}</span>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-slate-700">
        심사 대기는 끝났습니다. <strong>모형 서버가 아직 연결되지 않아</strong> 예측 결과를
        받지 못했습니다 — 서버가 붙으면 이 자리에 결과가 채워지고, 조회번호{" "}
        <strong className="font-mono">{lookupId}</strong>로 다시 확인하실 수 있습니다.
      </p>

      {/* 통계 탭과 무엇이 다른지 — 두 탭이 같은 조건에 다른 수치를 말하므로 미리 구분해 둔다 */}
      <div className="mt-6 overflow-hidden rounded-lg border border-slate-200">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-3 py-2 font-medium">항목</th>
              <th className="px-3 py-2 font-medium">통계 비교 탭</th>
              <th className="px-3 py-2 font-medium">이 탭 (모델링 예측)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <tr>
              <td className="px-3 py-2.5 font-medium text-slate-700">부실률</td>
              <td className="px-3 py-2.5 text-slate-600">
                같은 조건 집단의 <strong>과거 실측 평균</strong>
              </td>
              <td className="px-3 py-2.5 text-slate-600">
                <strong>내 조건의 예측 부실률</strong> (수치)
              </td>
            </tr>
            <tr>
              <td className="px-3 py-2.5 font-medium text-slate-700">보완점</td>
              <td className="px-3 py-2.5 text-slate-600">
                평균 대비 <strong>대략적인 격차</strong>
              </td>
              <td className="px-3 py-2.5 text-slate-600">
                결과가 갈린 사례와 비교한 <strong>구체적 차이</strong>
              </td>
            </tr>
            <tr>
              <td className="px-3 py-2.5 font-medium text-slate-700">기준</td>
              <td className="px-3 py-2.5 text-slate-600">실행된 대출만 모은 집계</td>
              <td className="px-3 py-2.5 text-slate-600">내가 제출한 13개 항목</td>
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
            지금 다시 확인
          </button>
        )}
        <button
          onClick={onSeeStats}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700"
        >
          통계 비교 보기 →
        </button>
      </div>
    </section>
  );
}
