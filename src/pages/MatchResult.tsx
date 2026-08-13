/**
 * 유사 사례 조회 결과 — 세부업종×자금유형 평균(Level 1, 기준선) 대비
 * 신청자의 업력·매출·금액 각각을 마진 평균으로 비교해서 보여준다.
 * 원천 데이터가 전부 승인·실행된 대출이라(생존자 편향) 대표 1건 방식은 항상 좋게 보이는
 * 착시가 있었다 — 그래서 "기준선 대비 내 위치"로 대체했다.
 */
import { useLocation, useNavigate } from "react-router-dom";
import type { DetailMatchResult } from "../domain/types";
import {
  AMOUNT_BANDS,
  AMOUNT_REPRESENTATIVE_MANWON,
  BIZ_AGE_BANDS,
  INDUSTRY_GROUPS,
  SALES_BANDS,
} from "../domain/constants";

function bandLabel(options: { key: string; label: string }[], key: string) {
  return options.find((o) => o.key === key)?.label ?? key;
}

/** 만원 단위 숫자를 보기 좋게 — 1억(10,000만원) 이상이면 억 단위로 */
function formatManwon(v: number): string {
  return v >= 10000 ? `${(v / 10000).toFixed(1)}억` : `${Math.round(v).toLocaleString()}만원`;
}

export default function MatchResult() {
  const location = useLocation();
  const navigate = useNavigate();
  const result = (location.state as { result?: DetailMatchResult } | null)?.result ?? null;

  if (!result) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-slate-500">
        결과 정보가 없습니다.{" "}
        <button onClick={() => navigate("/")} className="ml-1 underline">
          처음으로
        </button>
      </div>
    );
  }

  const { query, baseline, currentAgeMean, currentSalesMean, currentAmountMean } = result;
  const maxMean = Math.max(
    baseline.mean,
    currentAgeMean.mean,
    currentSalesMean.mean,
    currentAmountMean.mean,
    1,
  );

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <button
        onClick={() => navigate("/")}
        className="mb-4 text-sm text-slate-400 hover:text-slate-600"
      >
        ← 처음으로
      </button>

      <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-700">
        귀하의 실제 결과가 아닌 <strong>유사 조건 승인자 집단의 통계</strong>입니다. 실제로
        승인된 사람들 중 같은 세부업종·자금유형인 이들의 평균과, 그중 업력·매출·금액이 신청
        조건과 같은 사람들의 평균을 비교해 드립니다.
      </div>

      {baseline.fellBackToIndustryOnly && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          이 자금유형은 표본이 적어 세부업종 전체 평균으로 대체했습니다.
        </div>
      )}

      {/* 입력 조건 요약 */}
      <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white p-5 text-sm sm:grid-cols-3">
        <Field label="업종" value={bandLabel(INDUSTRY_GROUPS, query.industryGroup)} />
        <Field label="세부업종" value={query.industryName} />
        <Field label="자금유형" value={query.fundType} />
        <Field label="업력" value={bandLabel(BIZ_AGE_BANDS, query.bizAgeBand)} />
        <Field label="연매출" value={bandLabel(SALES_BANDS, query.salesBand)} />
        <Field label="희망금액" value={bandLabel(AMOUNT_BANDS, query.amountBand)} />
      </dl>

      {/* 판정 배너 */}
      <section
        className={`rounded-xl border p-5 ${
          result.worseThanBaseline
            ? "border-amber-200 bg-amber-50"
            : "border-emerald-200 bg-emerald-50"
        }`}
      >
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full px-3 py-1 text-sm font-bold ${
              result.worseThanBaseline
                ? "bg-amber-100 text-amber-700"
                : "bg-emerald-100 text-emerald-700"
            }`}
          >
            {result.worseThanBaseline ? "평균보다 열악한 조건" : "평균 이상"}
          </span>
          <span className="text-xs text-slate-500">기준 표본 {baseline.n.toLocaleString()}건</span>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-700">
          같은 세부업종·자금유형 승인자 평균 위험도는 <strong>{baseline.mean.toFixed(1)}%</strong>
          입니다. 신청 조건(업력·매출·금액)의 평균은{" "}
          <strong>{result.currentAverage.toFixed(1)}%</strong>로,{" "}
          {result.worseThanBaseline
            ? "평균보다 위험도가 높은 편입니다 — 서류·상환계획을 한 번 더 검토해 보세요."
            : "평균과 비슷하거나 더 안정적인 편입니다."}
        </p>
      </section>

      {/* 3개 차원 비교 */}
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-800">
          기준선(세부업종×자금유형 평균) 대비 각 조건 비교
        </h2>
        <div className="space-y-3">
          <LeverBar
            label={`업력 (${bandLabel(BIZ_AGE_BANDS, query.bizAgeBand)})`}
            mean={currentAgeMean.mean}
            n={currentAgeMean.n}
            baseline={baseline.mean}
            maxMean={maxMean}
            hoverText={`평균 업력 ${baseline.bizAgeYears.mean.toFixed(1)}년 (중위값 ${baseline.bizAgeYears.median.toFixed(1)}년) · 위험도 평균 ${baseline.mean.toFixed(1)}%`}
          />
          <LeverBar
            label={`연매출 (${bandLabel(SALES_BANDS, query.salesBand)})`}
            mean={currentSalesMean.mean}
            n={currentSalesMean.n}
            baseline={baseline.mean}
            maxMean={maxMean}
            hoverText={`평균 연매출 ${formatManwon(baseline.salesManwon.mean)} (중위값 ${formatManwon(baseline.salesManwon.median)}) · 위험도 평균 ${baseline.mean.toFixed(1)}%`}
          />
          <LeverBar
            label={`희망금액 (${bandLabel(AMOUNT_BANDS, query.amountBand)})`}
            mean={currentAmountMean.mean}
            n={currentAmountMean.n}
            baseline={baseline.mean}
            maxMean={maxMean}
            favorable={
              AMOUNT_REPRESENTATIVE_MANWON[query.amountBand] <= baseline.amountManwon.mean
            }
            hoverText={`평균 신청금액 ${formatManwon(baseline.amountManwon.mean)} (중위값 ${formatManwon(baseline.amountManwon.median)})`}
          />
        </div>
        <p className="mt-3 text-xs text-slate-400">
          업력·연매출은 점선(세부업종×자금유형 평균 위험도 {baseline.mean.toFixed(1)}%) 대비
          위험도로 비교합니다. 희망금액은 위험도만으로 보면 매출 규모와 섞여 방향이 반대로
          나오므로, 대신 <strong>이 그룹의 평균 실제 신청금액</strong>보다 적게 신청했는지로
          비교합니다(적을수록 초록색). 각 막대에 마우스를 올리면 평균·중위값을 볼 수 있습니다.
        </p>
      </section>

      {/* 추천 */}
      {result.worseThanBaseline && result.recommendations.length > 0 && (
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-800">
            개선 여지가 큰 순서로 추천
          </h2>
          <ol className="space-y-2">
            {result.recommendations.map((r, i) => (
              <li
                key={r.dimension}
                className="flex items-start gap-3 rounded-lg border border-slate-100 bg-slate-50 p-3"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                  {i + 1}
                </span>
                <div>
                  <p className="text-sm font-medium text-slate-800">{r.label}</p>
                  <p className="text-xs text-slate-500">
                    {r.currentMean.toFixed(1)}% → {r.recommendedMean.toFixed(1)}% (약{" "}
                    {r.improvementPp.toFixed(1)}%p 개선 여지)
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* 하단 고지 */}
      <footer className="mt-8 rounded-lg bg-slate-100 px-4 py-4 text-xs leading-relaxed text-slate-500">
        본 화면의 데이터는 실제로 승인·실행된 대출만 모은 것입니다(거절된 신청은 포함되지
        않음). 표시된 비교·추천은 통계적 경향을 보여주는 것이며, 실제 심사 결과를 예측·보장하지
        않습니다.
      </footer>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-slate-400">{label}</dt>
      <dd className="font-medium text-slate-700">{value}</dd>
    </div>
  );
}

function LeverBar({
  label,
  mean,
  n,
  baseline,
  maxMean,
  favorable,
  hoverText,
}: {
  label: string;
  mean: number;
  n: number;
  baseline: number;
  maxMean: number;
  /** 색상 판정을 위험도(mean vs baseline) 대신 직접 지정할 때 사용 (예: 희망금액) */
  favorable?: boolean;
  /** 막대에 마우스 올렸을 때 보여줄 기준값 설명 */
  hoverText?: string;
}) {
  const widthPct = (mean / maxMean) * 100;
  const baselinePct = (baseline / maxMean) * 100;
  const worse = favorable === undefined ? mean > baseline : !favorable;
  return (
    <div className={hoverText ? "group relative" : undefined}>
      {hoverText && (
        <div className="pointer-events-none absolute -top-8 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg group-hover:opacity-100">
          {hoverText}
          <div className="absolute left-1/2 top-full h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-slate-900" />
        </div>
      )}
      <div className={`mb-1 flex items-center justify-between text-sm ${hoverText ? "cursor-help" : ""}`}>
        <span className="text-slate-700">{label}</span>
        <span className={`font-semibold tabular-nums ${worse ? "text-rose-600" : "text-emerald-600"}`}>
          {mean.toFixed(1)}%{n < 10 && <span className="ml-1 text-xs text-slate-400">(표본 {n}건)</span>}
        </span>
      </div>
      <div className={`relative h-3 w-full rounded bg-slate-100 ${hoverText ? "cursor-help" : ""}`}>
        <div
          className={`h-full rounded ${worse ? "bg-rose-400" : "bg-emerald-400"}`}
          style={{ width: `${Math.min(widthPct, 100)}%` }}
        />
        <div
          className="absolute top-0 h-full w-0.5 bg-slate-500"
          style={{ left: `${Math.min(baselinePct, 100)}%` }}
        />
      </div>
    </div>
  );
}
