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
 */
import type {
  DetailMatchResult,
  DimensionCompare,
  DimensionKey,
  StatLevel,
} from "../domain/types";
import { formatManwon, formatYears } from "../lib/format";

const LEVEL_LABEL: Record<StatLevel, string> = {
  detailFund: "세부업종 × 자금유형",
  detail: "세부업종",
  groupFund: "업종그룹 × 자금유형",
  group: "업종그룹",
};

/** 세부업종×자금유형보다 거친 단위로 폴백된 이유 안내 */
const LEVEL_FALLBACK_NOTE: Partial<Record<StatLevel, string>> = {
  detail: "선택한 자금유형은 이 업종에서 표본이 적어 세부업종 전체로 비교했습니다.",
  groupFund: "선택한 세부업종의 표본이 적어 업종그룹 단위로 비교했습니다.",
  group: "선택한 세부업종·자금유형 조합의 표본이 적어 업종그룹 전체로 비교했습니다.",
};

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

const TONE_WORD: Record<"good" | "neutral" | "bad", string> = {
  good: "평균보다 유리",
  neutral: "평균과 비슷",
  bad: "평균보다 불리",
};

export default function BaselineComparison({ match }: { match: DetailMatchResult }) {
  const { baseline, dimensions, recommendations, fundMix, query } = match;
  const fallbackNote = LEVEL_FALLBACK_NOTE[baseline.level];

  return (
    <>
      {/* 비교 섹션 */}
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-800">
            같은 조건으로 대출받은 분들의 평균 대비 내 조건
          </h2>
          <span className="text-xs text-slate-500">
            {LEVEL_LABEL[baseline.level]} 기준 · 표본 {baseline.n.toLocaleString()}건
          </span>
        </div>
        <p className="mb-4 text-xs text-slate-400">
          {query.industryName} · {query.fundType}
        </p>

        {fallbackNote && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
            {fallbackNote}
          </div>
        )}

        <div className="space-y-5">
          {dimensions.map((d) => (
            <CompareRow key={d.dimension} d={d} />
          ))}
        </div>

        <p className="mt-4 text-xs leading-relaxed text-slate-400">
          평균은 규모가 큰 일부 사업체 때문에 실제 중간값보다 높게 나옵니다 — 그래서 중위값을
          함께 표시합니다. 중위값은 "딱 중간에 있는 분"의 값이라 체감에 더 가깝습니다.
        </p>
      </section>

      {/* 개선 추천 — 최대 2건. 모든 조건이 평균 이상이면 렌더되지 않는다 */}
      {recommendations.length > 0 && (
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-1 text-sm font-semibold text-slate-800">
            보완하면 좋을 점 {recommendations.length}가지
          </h2>
          <p className="mb-3 text-xs text-slate-400">
            평균과 차이가 큰 순서입니다. 차이가 10% 안쪽인 항목은 표시하지 않습니다.
          </p>
          <ol className="space-y-3">
            {recommendations.map((r, i) => (
              <li
                key={r.kind}
                className="flex items-start gap-3 rounded-lg border border-slate-100 bg-slate-50 p-3"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                  {i + 1}
                </span>
                <div>
                  <p className="text-sm font-medium text-slate-800">{r.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{r.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* 자금유형 현황 — 정보 제공만. 자격 요건이 있는 자금이 있어 변경을 권하지 않는다 */}
      {fundMix.length > 0 && (
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-800">
              내 업종의 자금유형별 신청 현황
            </h2>
            <span className="text-xs text-slate-500">업종그룹 기준</span>
          </div>
          <p className="mb-3 text-xs text-slate-400">
            참고 정보입니다. 자금유형마다 신청 자격 요건이 다르므로, 변경을 검토하실 때는
            공고문의 지원 대상을 반드시 먼저 확인해 주세요.
          </p>
          <div className="-mx-5 overflow-x-auto px-5">
            <table className="w-full min-w-[28rem] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="pb-2 font-medium">자금유형</th>
                  <th className="pb-2 text-right font-medium">건수</th>
                  <th className="pb-2 text-right font-medium">평균 업력</th>
                  <th className="pb-2 text-right font-medium">평균 연매출</th>
                  <th className="pb-2 text-right font-medium">평균 신청금액</th>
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
                        {f.fundType}
                        {isMine && (
                          <span className="ml-1.5 rounded bg-slate-900 px-1.5 py-0.5 text-xs text-white">
                            선택
                          </span>
                        )}
                      </td>
                      <td className="py-2 text-right tabular-nums">{f.n.toLocaleString()}</td>
                      <td className="py-2 text-right tabular-nums">{formatYears(f.bizAgeMean)}</td>
                      <td className="py-2 text-right tabular-nums">{formatManwon(f.salesMean)}</td>
                      <td className="py-2 text-right tabular-nums">{formatManwon(f.amountMean)}</td>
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
function CompareRow({ d }: { d: DimensionCompare }) {
  const tone = toneOf(d);
  const style = TONE_STYLE[tone];
  const axisMax = Math.max(d.myValue, d.stat.mean, d.stat.p75, 1) * 1.1;
  const myPct = (d.myValue / axisMax) * 100;
  const meanPct = (d.stat.mean / axisMax) * 100;
  const medianPct = (d.stat.median / axisMax) * 100;

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <span className="text-sm text-slate-700">
          {d.label}
          {d.isFallback && (
            <span className="ml-1.5 text-xs text-slate-400">(구간 대표값으로 비교)</span>
          )}
        </span>
        <span className="flex items-baseline gap-2">
          <span className={`text-sm font-semibold tabular-nums ${style.text}`}>
            {formatValue(d.dimension, d.myValue)}
          </span>
          <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${style.chip}`}>
            {TONE_WORD[tone]}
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
      </div>

      <p className="mt-1 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-0.5 bg-slate-800" aria-hidden />
          평균 {formatValue(d.dimension, d.stat.mean)}
        </span>
        <span className="mx-2 text-slate-300">|</span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-0.5 bg-slate-400" aria-hidden />
          중위값 {formatValue(d.dimension, d.stat.median)}
        </span>
        {/* 차원마다 유효 표본이 다르다 — 연매출은 원천 결측이 17.9% */}
        <span className="ml-2 text-slate-400">(표본 {d.stat.n.toLocaleString()}건)</span>
      </p>
    </div>
  );
}
