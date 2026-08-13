/**
 * 체험 시작 화면 (PROJECT_DESIGN §7.1-1).
 * 경로 A: 대표 사례 카드 6개. 경로 B: 조건 입력 폼 → 유사 사례 조회.
 * 데이터는 조회 어댑터를 통해서만 접근한다 (컴포넌트 직접 fetch 금지).
 */
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { staticLookupAdapter } from "../adapters/lookup";
import { getDetailMatch } from "../adapters/detailStats";
import { submitApplication } from "../adapters/applications";
import type { CuratedCase, MatchQuery } from "../domain/types";
import {
  AMOUNT_BANDS,
  BIZ_AGE_BANDS,
  FUND_TYPES,
  INDUSTRY_GROUPS,
  INDUSTRY_NAMES_BY_GROUP,
  REGIONS,
  SALES_BANDS,
  VERDICT_STYLE,
} from "../domain/constants";
import ModeToggle from "../components/ModeToggle";

export default function Landing() {
  const navigate = useNavigate();
  const [cases, setCases] = useState<CuratedCase[]>([]);
  const [loading, setLoading] = useState(true);

  // industryName/fundType은 별도 state(아래)로 관리 — MatchQuery는 호출 시점에 합쳐서 만든다.
  const [query, setQuery] = useState<
    Pick<MatchQuery, "industryGroup" | "bizAgeBand" | "salesBand" | "amountBand">
  >({
    industryGroup: INDUSTRY_GROUPS[0].key,
    bizAgeBand: BIZ_AGE_BANDS[0].key,
    salesBand: SALES_BANDS[0].key,
    amountBand: AMOUNT_BANDS[0].key,
  });
  const [matchError, setMatchError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // 표시용 입력 필드 (스코어링 피처 아님 — 결과 화면·저장에 그대로 반영)
  const [industryName, setIndustryName] = useState(
    INDUSTRY_NAMES_BY_GROUP[INDUSTRY_GROUPS[0].key][0],
  );
  const [region, setRegion] = useState(REGIONS[0]);
  const [fundType, setFundType] = useState(FUND_TYPES[0]);

  useEffect(() => {
    staticLookupAdapter.getCuratedCases().then((c) => {
      setCases(c);
      setLoading(false);
    });
  }, []);

  async function handleMatch(e: React.FormEvent) {
    e.preventDefault();
    setMatchError(null);
    const fullQuery: MatchQuery = { ...query, industryName, fundType };
    const result = await getDetailMatch(fullQuery);
    if (!result) {
      setMatchError(
        "입력하신 조건(세부업종·자금유형·업력·매출·금액)에 해당하는 통계를 찾지 못했습니다. 다른 조건으로 시도해 주세요.",
      );
      return;
    }
    navigate("/match", { state: { result } });
  }

  async function handleApply() {
    setMatchError(null);
    setSubmitting(true);
    try {
      const result = await submitApplication({
        ...query,
        industryName,
        region,
        fundType,
      });
      navigate(`/result/${result.lookupId}`, { state: { applied: true } });
    } catch (err) {
      setMatchError(err instanceof Error ? err.message : "신청 접수에 실패했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
      <div className="mb-6 flex justify-end">
        <ModeToggle />
      </div>
      <header className="mb-10 text-center">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
          AI 소상공인 금융지원 의사결정 체험
        </h1>
        <p className="mt-3 text-slate-500 text-sm sm:text-base">
          신용점수만으로는 보이지 않던 성실 상환 가능성과 매출 위험을 함께 반영한
          <br className="hidden sm:block" />
          지원 판정 과정을 가상 사례로 체험해 보세요.
        </p>
      </header>

      {/* 경로 A: 대표 사례 카드 */}
      <section className="mb-12">
        <h2 className="mb-4 text-lg font-semibold text-slate-800">
          대표 사례로 살펴보기
        </h2>
        {loading ? (
          <p className="text-slate-400">불러오는 중…</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cases.map((c) => {
              const v = VERDICT_STYLE[c.result.verdict];
              return (
                <button
                  key={c.result.lookupId}
                  onClick={() => navigate(`/result/${c.result.lookupId}`)}
                  className="flex flex-col items-start gap-3 rounded-xl border border-slate-200 bg-white p-5 text-left transition hover:border-slate-300 hover:shadow-md"
                >
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${v.badge}`}
                  >
                    {v.label}
                  </span>
                  <p className="text-sm leading-relaxed text-slate-700">
                    {c.storyLine}
                  </p>
                  <span className="mt-auto text-xs text-slate-400">
                    {c.result.industryName} · {c.result.amountManwon.toLocaleString()}
                    만원
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 경로 B: 조건 입력 폼 */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="mb-1 text-lg font-semibold text-slate-800">
          내 조건으로 체험하기
        </h2>
        <p className="mb-5 text-sm text-slate-500">
          조건을 선택해 유사 사례 통계(세부업종·자금유형·업력·매출·금액 5개 기준)를 조회하거나,
          신규 신청으로 즉석 심사 결과를 받아볼 수 있습니다.
        </p>
        <form onSubmit={handleMatch} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="업종"
              value={query.industryGroup}
              options={INDUSTRY_GROUPS}
              onChange={(v) => {
                setQuery((q) => ({ ...q, industryGroup: v }));
                setIndustryName(INDUSTRY_NAMES_BY_GROUP[v][0]);
              }}
            />
            <Select
              label="세부 업종"
              value={industryName}
              options={INDUSTRY_NAMES_BY_GROUP[query.industryGroup].map((n) => ({
                key: n,
                label: n,
              }))}
              onChange={setIndustryName}
            />
            <Select
              label="업력"
              value={query.bizAgeBand}
              options={BIZ_AGE_BANDS}
              onChange={(v) => setQuery((q) => ({ ...q, bizAgeBand: v }))}
            />
            <Select
              label="연매출 규모"
              value={query.salesBand}
              options={SALES_BANDS}
              onChange={(v) => setQuery((q) => ({ ...q, salesBand: v }))}
            />
            <Select
              label="희망 금액"
              value={query.amountBand}
              options={AMOUNT_BANDS}
              onChange={(v) => setQuery((q) => ({ ...q, amountBand: v }))}
            />
            <Select
              label="사업장 소재지"
              value={region}
              options={REGIONS.map((r) => ({ key: r, label: r }))}
              onChange={setRegion}
            />
            <Select
              label="정책자금 유형"
              value={fundType}
              options={FUND_TYPES.map((f) => ({ key: f, label: f }))}
              onChange={setFundType}
            />
          </div>

          {matchError && (
            <p className="text-sm text-rose-600">{matchError}</p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg border border-slate-900 bg-white px-4 py-3 font-semibold text-slate-900 transition hover:bg-slate-100 disabled:opacity-50"
              >
                유사 사례로 결과 보기
              </button>
              <p className="mt-1.5 text-center text-xs text-slate-400">
                입력하신 정보는 저장되지 않습니다.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={handleApply}
                disabled={submitting}
                className="w-full rounded-lg bg-slate-900 px-4 py-3 font-semibold text-white transition hover:bg-slate-700 disabled:opacity-50"
              >
                {submitting ? "심사 중…" : "이 조건으로 신규 신청"}
              </button>
              <p className="mt-1.5 text-center text-xs text-slate-400">
                체험용으로 조건과 결과가 저장되며, 조회번호로 재조회할 수 있습니다.
              </p>
            </div>
          </div>
        </form>
      </section>

    </div>
  );
}

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { key: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-600">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-slate-500 focus:outline-none"
      >
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
