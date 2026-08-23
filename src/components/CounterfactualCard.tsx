/**
 * Counterfactual 보완점 카드(`opendata_CF` 기반) — "반대 판정(양호)을 받은 비슷한 회원과
 * 비교했을 때 무엇이 달랐는가"를 보여준다.
 *
 * `interpretationKo`는 서버가 이미 "바꿀 수 있는 정보인지"를 판정해서 준다(예: 상환방법처럼
 * 쉽게 못 바꾸는 정보는 "참고 요인"). `variant`로 신청자/담당자를 가른다:
 *  - `applicant` — "보완점"만 카드로 보여준다. 전부 "참고 요인"이거나 비교 자체가 없으면
 *    섹션을 숨긴다 — 바꿀 수 없는 조언을 주는 것보다 안 보여주는 게 낫다.
 *  - `staff`     — 3건 전부 보여주되 "참고 요인"은 톤을 낮추고, 비교 방법론
 *    (`comparisonScopeKo` 등)과 `fallbackUsed` 여부까지 캡션으로 덧붙여 상세 심사에 참고하게 한다.
 *
 * 방향 색은 트랙 배지(`REVIEW_TRACK_STYLE`)와 무관한 별개 표시다 — emerald(위험 감소)/
 * rose(위험 증가) 텍스트 색만 재사용하고 새 배지 색은 만들지 않는다.
 */
import type { CounterfactualInfo } from "../domain/types";

function directionTone(directionKo: string): "up" | "down" {
  return directionKo.includes("낮") ? "down" : "up";
}

export default function CounterfactualCard({
  counterfactual,
  variant = "applicant",
}: {
  counterfactual: CounterfactualInfo | undefined;
  variant?: "applicant" | "staff";
}) {
  if (!counterfactual) return null;
  const isStaff = variant === "staff";

  const factors = isStaff
    ? counterfactual.factors
    : counterfactual.factors.filter((f) => f.interpretationKo === "보완점");

  if (factors.length === 0) return null;

  return (
    <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
      <h2
        className={
          isStaff
            ? "mb-1 text-sm font-semibold text-slate-800"
            : "mb-1 text-xl font-bold text-brand-700"
        }
      >
        {isStaff ? "Counterfactual 비교 (보완점 · 참고 요인)" : "이렇게 하면 나아질 수 있어요"}
      </h2>
      {isStaff ? (
        <p className="mb-3 text-xs leading-relaxed text-slate-500">
          {counterfactual.tableExplanationKo || counterfactual.comparisonScopeKo}
          {counterfactual.fallbackUsed && (
            <span className="ml-1 text-slate-400">
              (동일 업종·지역 비교군이 없어 전체로 확대)
            </span>
          )}
        </p>
      ) : (
        /*
          ⚠ `fallbackUsed`를 신청자에게도 밝힌다. 이 값이 1이면 서버가 **동일 업종·지역
          비교군을 못 찾아 전체 회원으로 범위를 넓힌** 것이라, 그대로 "같은 조건"이라고
          쓰면 사실과 다른 말을 하게 된다. 담당자 화면에만 한계를 적고 신청자에게는
          단언하면 같은 데이터로 두 화면이 다른 사실을 말하는 셈이다 — 표본 한계는
          접지도 빼지도 않는다는 이 저장소 규칙(§1.1-4, ModelPerformance의 제외 개월 수 고지)에
          어긋난다.
        */
        <p className="mb-3 text-xs leading-relaxed text-slate-500">
          {counterfactual.fallbackUsed ? (
            <>
              양호 판정을 받은 회원과 비교했을 때 바꿀 수 있는 항목 중 영향이 큰 순서입니다.{" "}
              <span className="text-slate-400">
                다만 <strong>같은 업종·지역에서는 비교할 회원을 찾지 못해 전체 회원으로 범위를
                넓혀</strong> 비교했습니다 — 업종·지역 사정이 다를 수 있으니 참고로만 봐 주세요.
              </span>
            </>
          ) : (
            <>
              같은 업종·지역에서 양호 판정을 받은 회원과 비교했을 때, 바꿀 수 있는 항목 중
              영향이 큰 순서입니다.
            </>
          )}
        </p>
      )}

      <ul className="space-y-3">
        {factors.map((f) => {
          const tone = directionTone(f.directionKo);
          const isTip = f.interpretationKo === "보완점";
          return (
            <li
              key={f.key}
              className={`rounded-lg border px-3 py-2.5 ${
                isTip ? "border-slate-200 bg-slate-50" : "border-slate-100 bg-white opacity-70"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-800">{f.nameKo}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    isTip ? "bg-brand-100 text-brand-700" : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {f.interpretationKo}
                </span>
                <span
                  className={`text-xs font-medium ${
                    tone === "down" ? "text-emerald-600" : "text-rose-600"
                  }`}
                >
                  {f.directionKo} · {Math.abs(f.effectScore).toFixed(1)}점
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{f.explanationKo}</p>
            </li>
          );
        })}
      </ul>

      {isStaff && counterfactual.comparisonLabelKo && (
        <p className="mt-3 text-xs text-slate-400">
          비교 대상: {counterfactual.comparisonLabelKo}
        </p>
      )}
    </section>
  );
}
