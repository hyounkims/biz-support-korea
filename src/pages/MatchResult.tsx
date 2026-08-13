/**
 * 유사 사례 조회 결과 — 개별 사례가 아니라 조건 버킷의 집계 통계를 보여준다.
 * 원천 데이터가 전부 승인·실행된 대출이라(생존자 편향), 대표 1건을 보여주면
 * "이 조건은 항상 좋게 나온다"는 착시가 생긴다. 그래서 표본수·실제부실률을
 * 그대로 보여주고, 등급/판정은 그 실제부실률로부터 사후에 매긴 것임을 명시한다.
 */
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { DistributionStat, GroupMatchResult } from "../domain/types";
import {
  AMOUNT_BANDS,
  BIZ_AGE_BANDS,
  INDUSTRY_GROUPS,
  SALES_BANDS,
  VERDICT_STYLE,
} from "../domain/constants";
import RiskSpectrum from "../components/RiskSpectrum";
import ReasonBars from "../components/ReasonBars";
import DistributionChart from "../components/DistributionChart";
import { getIndustryStat } from "../adapters/industryStats";
import { comparePosition } from "../lib/comparePosition";

function bandLabel(options: { key: string; label: string }[], key: string) {
  return options.find((o) => o.key === key)?.label ?? key;
}

export default function MatchResult() {
  const location = useLocation();
  const navigate = useNavigate();
  const result = (location.state as { result?: GroupMatchResult } | null)?.result ?? null;

  const [industryStat, setIndustryStat] = useState<DistributionStat | null>(null);

  useEffect(() => {
    if (!result) return;
    getIndustryStat(result.query.industryGroup).then(setIndustryStat);
  }, [result]);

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

  const v = VERDICT_STYLE[result.verdict];
  const diffPp = result.actualDefaultRatePct - result.thresholdPct;
  const lowSample = result.sampleSize < 10;

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <button
        onClick={() => navigate("/")}
        className="mb-4 text-sm text-slate-400 hover:text-slate-600"
      >
        ← 처음으로
      </button>

      <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-700">
        귀하의 실제 결과가 아닌 <strong>유사 조건 승인자 집단의 통계</strong>입니다. 이
        조건에 신청하면 반드시 승인된다는 뜻이 아니라, 실제로 승인된 사람들 중 비슷한
        조건인 이들의 사후 실적을 보여드립니다.
      </div>

      {lowSample && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          이 조건과 일치하는 표본이 {result.sampleSize}건으로 매우 적습니다. 참고용으로만
          봐주세요.
        </div>
      )}

      {/* 입력 조건 요약 */}
      <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white p-5 text-sm sm:grid-cols-4">
        <Field label="업종" value={bandLabel(INDUSTRY_GROUPS, result.query.industryGroup)} />
        <Field label="업력" value={bandLabel(BIZ_AGE_BANDS, result.query.bizAgeBand)} />
        <Field label="연매출" value={bandLabel(SALES_BANDS, result.query.salesBand)} />
        <Field label="희망금액" value={bandLabel(AMOUNT_BANDS, result.query.amountBand)} />
      </dl>

      {/* 판정 배너 */}
      <section className={`rounded-xl border p-5 ${v.banner}`}>
        <div className="flex items-center gap-2">
          <span className={`rounded-full px-3 py-1 text-sm font-bold ${v.badge}`}>
            {v.label}
          </span>
          <span className="text-xs text-slate-500">유사 사례 {result.sampleSize}건</span>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-700">{result.noticeText}</p>
      </section>

      {/* 표본수·실제부실률 카드 */}
      <section className="mt-4 grid grid-cols-2 gap-3">
        <Stat label="유사 사례 표본수" value={`${result.sampleSize.toLocaleString()}건`} />
        <Stat
          label="실제 부실률"
          value={`${result.actualDefaultRatePct.toFixed(1)}%`}
          tone={diffPp > 0 ? "bad" : "good"}
        />
      </section>

      {/* 위험등급 스펙트럼 */}
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-800">
          위험등급 (실제부실률 기준)
        </h2>
        <RiskSpectrum
          grade={result.grade}
          pdPct={result.actualDefaultRatePct}
          thresholdPct={result.thresholdPct}
        />
        <p className="mt-2 text-xs text-slate-400">
          참고: 이 조건의 평균 예측부도확률은 {result.predPdPct.toFixed(2)}% 입니다.
        </p>
      </section>

      {/* 업종 분포 대비 위치 (업종그룹 단위 — 유사사례 폼엔 자금유형 조건이 없음) */}
      {industryStat && (
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-800">
            같은 업종군과 비교한 이 조건의 위치
          </h2>
          <DistributionChart compare={comparePosition(industryStat, result.predPdPct)} />
          <p className="mt-2 text-xs text-slate-400">
            업종그룹 전체 분포 기준입니다(자금유형은 반영되지 않음).
          </p>
        </section>
      )}

      {/* 사유 Top3 (버킷 평균 기여도) */}
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-800">
          이 조건군의 주요 위험 요인 (평균 기여도)
        </h2>
        <ReasonBars reasons={result.reasons} />
        <p className="mt-3 text-xs text-slate-400">
          빨강 = 위험 증가 요인, 파랑 = 위험 감소(긍정) 요인 — 이 조건에 속한 승인자들의 평균값
        </p>
      </section>

      {/* 하단 고지 */}
      <footer className="mt-8 rounded-lg bg-slate-100 px-4 py-4 text-xs leading-relaxed text-slate-500">
        본 화면의 데이터는 실제로 승인·실행된 대출만 모은 것입니다(거절된 신청은 포함되지
        않음). 표시된 등급·판정은 이 조건 승인자 집단의 사후 실적을 재분류한 것이며, 실제
        심사 결과를 예측·보장하지 않습니다.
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

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad";
}) {
  const color =
    tone === "bad" ? "text-rose-600" : tone === "good" ? "text-emerald-600" : "text-slate-900";
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${color}`}>{value}</p>
    </div>
  );
}
