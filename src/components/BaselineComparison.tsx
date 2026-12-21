/**
 * 업종 평균 대비 내 조건 비교 + 개선 추천 + 자금유형 현황 (설계 §7.1-2).
 *
 * 이 컴포넌트는 `detail-stats.json`과 사용자 입력만으로 그려진다 — Supabase나 모델 서버가
 * 죽어 있어도 렌더된다. 신청자용 화면의 핵심 가치가 외부 가용성에 묶이면 안 되기 때문이다.
 *
 * 표시 규칙:
 *  - **평균을 주 지표로 쓰되 중위값을 반드시 병기**한다. 연매출은 평균 5.9억 / 중위값 3.07억으로
 *    상위 대형 사업체 때문에 평균이 크게 부풀어 있다 — 평균만 보여주면 대부분이 "평균 미달"이
 *    되어 사실상 잘못된 인상을 준다.
 *  - **기준 집단의 레벨과 표본 수(n)를 항상 표기**한다. 3개 값 비교는 세부업종 단위,
 *    자금유형 현황은 업종그룹 단위라 근거가 다르다 — 표기가 없으면 같은 근거로 읽힌다.
 *
 * `variant`로 신청자용/담당자용을 가른다(`ReasonBars`의 `bidirectional` prop과 같은 방식):
 *  - `applicant` — 평균 대비 위치 + 개선 추천
 *  - `staff`     — 평균 + **전례 한계**(과거 실행 사례에서 가장 불리했던 수준) 대비 판정.
 *                  추천은 신청자에게 하는 조언이라 숨긴다.
 */
import type {
  DetailMatchResult,
  DimensionCompare,
  DimensionKey,
  StatLevel,
} from "../domain/types";
import { formatManwon, formatYears } from "../lib/format";
import { dimensionLabel, recommendationText } from "../adapters/detailStats";
import { pick } from "../i18n/lang";
import { tr } from "../i18n/glossary";
import { resultPartsDict } from "../i18n/dict/resultParts";

/** 세부업종×자금유형보다 거친 단위로 폴백된 이유 안내는 dict.baseline.fallbackNotes (detailFund는 없음) */
const FALLBACK_LEVELS: readonly StatLevel[] = ["detail", "groupFund", "group"];

function formatValue(dimension: DimensionKey, v: number): string {
  return dimension === "bizAge" ? formatYears(v) : formatManwon(v);
}

/** near → 중립, 불리 → 빨강, 유리 → 초록. 방향 판단은 어댑터가 이미 했다 */
function toneOf(d: DimensionCompare): "good" | "neutral" | "bad" {
  if (d.verdict === "near") return "neutral";
  return d.shortfallPct > 0 ? "bad" : "good";
}

const TONE_STYLE = {
  good: { bar: "bg-emerald-400", text: "text-emerald-600", chip: "bg-emerald-100 text-emerald-700" },
  neutral: { bar: "bg-slate-400", text: "text-slate-600", chip: "bg-slate-100 text-slate-600" },
  bad: { bar: "bg-rose-400", text: "text-rose-600", chip: "bg-rose-100 text-rose-700" },
} as const;

export default function BaselineComparison({
  match,
  variant = "applicant",
}: {
  match: DetailMatchResult;
  variant?: "applicant" | "staff";
}) {
  const t = pick(resultPartsDict).baseline;
  const { baseline, dimensions, recommendations, fundMix, query } = match;
  const fallbackNote = FALLBACK_LEVELS.includes(baseline.level)
    ? t.fallbackNotes[baseline.level as "detail" | "groupFund" | "group"]
    : undefined;
  const isStaff = variant === "staff";
  // 전례 범위를 벗어난 차원 수 — 담당자가 가장 먼저 볼 신호
  const outsideCount = dimensions.filter((d) => d.withinPrecedent === false).length;
  const judgedCount = dimensions.filter((d) => d.withinPrecedent !== null).length;

  return (
    <>
      {/* 비교 섹션 */}
      <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className={isStaff ? "text-sm font-semibold text-slate-800" : "text-xl font-bold text-brand-700"}>
            {isStaff ? t.staffTitle : t.appTitle}
          </h2>
          <span className="text-xs text-slate-500">
            {t.levelLine(t.levels[baseline.level], baseline.n.toLocaleString())}
          </span>
        </div>
        <p className="mb-4 text-xs text-slate-400">
          {tr(query.industryName)} · {tr(query.fundType)}
        </p>

        {fallbackNote && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
            {fallbackNote}
          </div>
        )}

        {/* 담당자용 요약 — 개별 막대를 읽기 전에 결론이 먼저 보이게 */}
        {isStaff && judgedCount > 0 && (
          <div
            className={`mb-4 rounded-lg border px-3 py-2.5 text-sm ${
              outsideCount > 0
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            <strong>
              {t.staffSummary(judgedCount, outsideCount)}
            </strong>
            {outsideCount === 0 ? t.staffAllIn : t.staffSomeOut}
          </div>
        )}

        <div className="space-y-5">
          {dimensions.map((d) => (
            <CompareRow key={d.dimension} d={d} showPrecedent={isStaff} />
          ))}
        </div>

        <p className="mt-4 text-xs leading-relaxed text-slate-400">
          {t.avgNote}
        </p>
        {isStaff && (
          <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">
            <strong>{t.precStrong1}</strong>
            {t.precText1}
            <strong>{t.precStrong2}</strong>
            {t.precText2}
            <strong>{t.precStrong3}</strong>
            {t.precText3}
          </p>
        )}
      </section>

      {/* 개선 추천 — 최대 2건. 신청자에게 하는 조언이라 담당자 화면에서는 숨긴다 */}
      {!isStaff && recommendations.length > 0 && (
        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="mb-1 text-xl font-bold text-brand-700">
            {t.recTitle(recommendations.length)}
          </h2>
          <p className="mb-3 text-xs text-slate-400">
            {t.recNote}
          </p>
          <ol className="space-y-3">
            {recommendations.map((r, i) => {
              const text = recommendationText(r, match);
              return (
              <li
                key={r.kind}
                className="flex items-start gap-3 rounded-lg border border-slate-100 bg-slate-50 p-3"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                  {i + 1}
                </span>
                <div>
                  <p className="text-sm font-medium text-slate-800">{text.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{text.detail}</p>
                </div>
              </li>
              );
            })}
          </ol>
        </section>
      )}

      {/* 자금유형 현황 — 정보 제공만. 자격 요건이 있는 자금이 있어 변경을 권하지 않는다 */}
      {fundMix.length > 0 && (
        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className={isStaff ? "text-sm font-semibold text-slate-800" : "text-xl font-bold text-brand-700"}>
              {t.fundTitle}
            </h2>
            <span className="text-xs text-slate-500">{t.fundBasis}</span>
          </div>
          <p className="mb-3 text-xs text-slate-400">
            {t.fundNotePre}
            <strong>{t.fundNoteStrong}</strong>
            {t.fundNotePost}
          </p>
          <div className="-mx-5 overflow-x-auto px-5">
            <table className="w-full min-w-[28rem] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="pb-2 font-medium">{t.thFund}</th>
                  <th className="pb-2 text-right font-medium">{t.thCount}</th>
                  <th className="pb-2 text-right font-medium">{t.thAge}</th>
                  <th className="pb-2 text-right font-medium">{t.thSales}</th>
                  <th className="pb-2 text-right font-medium">{t.thAmount}</th>
                </tr>
              </thead>
              <tbody>
                {fundMix.map((f) => {
                  const isMine = f.fundType === query.fundType;
                  return (
                    <tr
                      key={f.fundType}
                      className={`border-b border-slate-100 last:border-0 ${
                        isMine ? "bg-slate-50 font-medium text-slate-900" : "text-slate-600"
                      }`}
                    >
                      <td className="py-2 pr-2">
                        {tr(f.fundType)}
                        {isMine && (
                          <span className="ml-1.5 rounded bg-slate-900 px-1.5 py-0.5 text-xs text-white">
                            {t.selected}
                          </span>
                        )}
                      </td>
                      {f.insufficientSample ? (
                        <td className="py-2 text-right text-xs text-slate-400" colSpan={4}>
                          {t.fewSample}
                        </td>
                      ) : (
                        <>
                          <td className="py-2 text-right tabular-nums">{f.n.toLocaleString()}</td>
                          <td className="py-2 text-right tabular-nums">
                            {formatYears(f.bizAgeMean)}
                          </td>
                          <td className="py-2 text-right tabular-nums">
                            {formatManwon(f.salesMean)}
                          </td>
                          <td className="py-2 text-right tabular-nums">
                            {formatManwon(f.amountMean)}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

/**
 * 한 차원의 비교 막대 — 내 값을 막대로, 집단 평균을 점선 마커로 표시한다.
 * 축 최대값은 내 값·평균·p75 중 가장 큰 값이라 평균 마커가 항상 화면 안에 들어온다.
 */
function CompareRow({
  d,
  showPrecedent = false,
}: {
  d: DimensionCompare;
  showPrecedent?: boolean;
}) {
  const t = pick(resultPartsDict).baseline;
  const tone = toneOf(d);
  const style = TONE_STYLE[tone];

  // 값이 없으면 막대를 그리지 않는다 — 구간 대표값으로 채우면 없는 정보를 지어내는 셈이다.
  if (d.myValue == null) {
    return (
      <div>
        <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
          <span className="text-sm text-slate-700">{dimensionLabel(d.dimension)}</span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-500">
            {t.noInfo}
          </span>
        </div>
        <div className="h-3.5 w-full rounded bg-slate-100" aria-hidden />
        <p className="mt-1 text-xs text-slate-400">
          {t.missingLine(
            formatValue(d.dimension, d.stat.mean),
            formatValue(d.dimension, d.precedentLimit),
            d.stat.n.toLocaleString(),
          )}
        </p>
      </div>
    );
  }

  const axisMax =
    Math.max(d.myValue, d.stat.mean, d.stat.p75, showPrecedent ? d.precedentLimit : 0, 1) * 1.1;
  const myPct = (d.myValue / axisMax) * 100;
  const meanPct = (d.stat.mean / axisMax) * 100;
  const medianPct = (d.stat.median / axisMax) * 100;
  const precedentPct = (d.precedentLimit / axisMax) * 100;

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <span className="text-sm text-slate-700">
          {dimensionLabel(d.dimension)}
          {d.isFallback && (
            <span className="ml-1.5 text-xs text-slate-400">{t.repValue}</span>
          )}
        </span>
        <span className="flex items-baseline gap-2">
          <span className={`text-sm font-semibold tabular-nums ${style.text}`}>
            {formatValue(d.dimension, d.myValue)}
          </span>
          {showPrecedent && d.withinPrecedent != null && (
            <span
              className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                d.withinPrecedent
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-rose-100 text-rose-700"
              }`}
            >
              {d.withinPrecedent ? t.inPrecedent : t.outPrecedent}
            </span>
          )}
          <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${style.chip}`}>
            {t.toneWord[tone]}
            {d.verdict !== "near" && ` ${d.diffPct > 0 ? "+" : ""}${d.diffPct.toFixed(0)}%`}
          </span>
        </span>
      </div>

      <div className="relative h-3.5 w-full rounded bg-slate-100">
        <div
          className={`h-full rounded ${style.bar}`}
          style={{ width: `${Math.min(myPct, 100)}%` }}
        />
        {/* 평균 마커 */}
        <div
          className="absolute top-0 h-full w-0.5 bg-slate-800"
          style={{ left: `${Math.min(meanPct, 100)}%` }}
          aria-hidden
        />
        {/* 중위값 마커 (연한 색) */}
        <div
          className="absolute top-0 h-full w-0.5 bg-slate-400"
          style={{ left: `${Math.min(medianPct, 100)}%` }}
          aria-hidden
        />
        {/* 전례 한계 마커 — 담당자 화면에서만 */}
        {showPrecedent && (
          <div
            className="absolute -top-0.5 h-[calc(100%+0.25rem)] w-0.5 bg-rose-500"
            style={{ left: `${Math.min(precedentPct, 100)}%` }}
            aria-hidden
          />
        )}
      </div>

      <p className="mt-1 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-0.5 bg-slate-800" aria-hidden />
          {t.mean}{formatValue(d.dimension, d.stat.mean)}
        </span>
        <span className="mx-2 text-slate-300">|</span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-0.5 bg-slate-400" aria-hidden />
          {t.median}{formatValue(d.dimension, d.stat.median)}
        </span>
        {showPrecedent && (
          <>
            <span className="mx-2 text-slate-300">|</span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2.5 w-0.5 bg-rose-500" aria-hidden />
              {t.limit}{formatValue(d.dimension, d.precedentLimit)}
            </span>
          </>
        )}
        {/* 차원마다 유효 표본이 다르다 — 연매출은 원천 결측이 17.9% */}
        <span className="ml-2 text-slate-400">{t.sampleN(d.stat.n.toLocaleString())}</span>
      </p>
    </div>
  );
}
