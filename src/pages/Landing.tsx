/**
 * 체험 시작 화면 (설계 §7.1-1).
 * 경로 A: 대표 사례 카드 6개. 경로 B: 조건 입력 폼 → 제출 버튼 1개.
 *
 * 업종·자금유형 목록은 코드에 없다 — `adapters/taxonomy.ts`가 detail-stats.json에서 읽는다
 * (손으로 적은 25개가 전체의 39.2%만 덮은 사고 이후, 설계 §9.2 ②).
 *
 * 제출 순서가 중요하다: **비교 결과를 먼저 계산**하고 접수를 시도한다. 접수(Supabase)나
 * 모델 서버가 실패해도 비교 화면은 그대로 보여야 하므로(설계 §7.1 마지막 항목).
 */
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { staticLookupAdapter } from "../adapters/lookup";
import { getDetailMatch } from "../adapters/detailStats";
import { getFundTypes, getIndustries, getIndustryGroups } from "../adapters/taxonomy";
import { submitApplication } from "../adapters/applications";
import type {
  CuratedCase,
  IndustryGroupOption,
  IndustryOption,
  MatchQuery,
  ScoringRequest,
} from "../domain/types";
import {
  AMOUNT_BANDS,
  BIZ_AGE_BANDS,
  REGIONS,
  SALES_BANDS,
  VERDICT_STYLE,
} from "../domain/constants";
import { bandMismatch, bandOfAge, bandOfAmount, bandOfSales } from "../domain/bands";
import ModeToggle from "../components/ModeToggle";

/** 빈 문자열·공백·음수는 "미입력"으로 본다 (밴드 대표값으로 폴백된다) */
function parseNumber(raw: string): number | null {
  const t = raw.trim();
  if (t === "") return null;
  const v = Number(t);
  return Number.isFinite(v) && v > 0 ? v : null;
}

export default function Landing() {
  const navigate = useNavigate();
  const [cases, setCases] = useState<CuratedCase[]>([]);
  const [loadingCases, setLoadingCases] = useState(true);

  // 업종 taxonomy (데이터에서)
  const [groups, setGroups] = useState<IndustryGroupOption[]>([]);
  const [industries, setIndustries] = useState<IndustryOption[]>([]);
  const [fundTypes, setFundTypes] = useState<string[]>([]);

  const [industryGroup, setIndustryGroup] = useState("");
  const [industryKey, setIndustryKey] = useState("");
  const [fundType, setFundType] = useState("");
  const [region, setRegion] = useState(REGIONS[0]);

  // 구간(밴드) + 실제 수치. 비교·추천은 수치 기준, 밴드는 표시·폴백용 (설계 §5.4-(2))
  const [bizAgeBand, setBizAgeBand] = useState(BIZ_AGE_BANDS[0].key);
  const [salesBand, setSalesBand] = useState(SALES_BANDS[0].key);
  const [amountBand, setAmountBand] = useState(AMOUNT_BANDS[0].key);
  const [bizAgeInput, setBizAgeInput] = useState("");
  const [salesInput, setSalesInput] = useState("");
  const [amountInput, setAmountInput] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    staticLookupAdapter.getCuratedCases().then((c) => {
      setCases(c);
      setLoadingCases(false);
    });
  }, []);

  useEffect(() => {
    Promise.all([getIndustryGroups(), getFundTypes()])
      .then(([g, f]) => {
        setGroups(g);
        setFundTypes(f);
        if (g.length > 0) setIndustryGroup(g[0].key);
        if (f.length > 0) setFundType(f[0]);
      })
      .catch(() => setError("업종 정보를 불러오지 못했습니다. 페이지를 새로고침해 주세요."));
  }, []);

  // 업종그룹이 바뀌면 세부업종 목록을 다시 받고 첫 항목을 선택한다.
  useEffect(() => {
    if (!industryGroup) return;
    getIndustries(industryGroup).then((list) => {
      setIndustries(list);
      setIndustryKey(list[0]?.key ?? "");
    });
  }, [industryGroup]);

  const bizAgeYears = parseNumber(bizAgeInput);
  const salesManwon = parseNumber(salesInput);
  const amountManwon = parseNumber(amountInput);

  const ready = industryGroup !== "" && industryKey !== "" && fundType !== "";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setError(null);
    setSubmitting(true);

    const industryName = industries.find((i) => i.key === industryKey)?.name ?? industryKey;
    const query: MatchQuery = {
      industryGroup,
      industryKey,
      industryName,
      fundType,
      bizAgeBand,
      salesBand,
      amountBand,
      bizAgeYears,
      salesManwon,
      amountManwon,
    };

    try {
      // ① 비교를 먼저 계산한다 — 이건 정적 JSON만 쓰므로 외부 의존이 없다.
      const match = await getDetailMatch(query);
      if (!match) {
        setError(
          "입력하신 조건에 해당하는 통계를 찾지 못했습니다. 업종이나 자금유형을 바꿔 다시 시도해 주세요.",
        );
        setSubmitting(false);
        return;
      }

      // ② 접수를 시도한다. 실패해도 비교는 보여준다 (설계 §7.1).
      const scoringRequest: ScoringRequest = {
        industryGroup,
        industryKey,
        industryName,
        region,
        fundType,
        bizAgeBand,
        salesBand,
        amountBand,
        ...(bizAgeYears != null ? { bizAgeYears } : {}),
        ...(salesManwon != null ? { salesManwon } : {}),
        ...(amountManwon != null ? { amountManwon } : {}),
      };

      let lookupId: string | null = null;
      let submitError: string | null = null;
      try {
        ({ lookupId } = await submitApplication(scoringRequest));
      } catch (err) {
        submitError = err instanceof Error ? err.message : "접수에 실패했습니다.";
      }

      navigate(lookupId ? `/result/${lookupId}` : "/result", {
        state: { match, applied: lookupId != null, submitError },
      });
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
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
          AI 소상공인 금융지원 의사결정 체험
        </h1>
        <p className="mt-3 text-sm text-slate-500 sm:text-base">
          신용점수만으로는 보이지 않던 성실 상환 가능성과 매출 위험을 함께 반영한
          <br className="hidden sm:block" />
          지원 판정 과정을 직접 체험해 보세요.
        </p>
      </header>

      {/* 경로 A: 대표 사례 카드 */}
      <section className="mb-12">
        <h2 className="mb-4 text-lg font-semibold text-slate-800">대표 사례로 살펴보기</h2>
        {loadingCases ? (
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
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${v.badge}`}>
                    {v.label}
                  </span>
                  <p className="text-sm leading-relaxed text-slate-700">{c.storyLine}</p>
                  <span className="mt-auto text-xs text-slate-400">
                    {c.result.industryName} · {c.result.amountManwon.toLocaleString()}만원
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 경로 B: 조건 입력 폼 */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="mb-1 text-lg font-semibold text-slate-800">내 조건으로 체험하기</h2>
        <p className="mb-5 text-sm text-slate-500">
          조건을 입력하면 <strong>같은 업종·자금유형으로 대출받은 분들의 평균과 비교</strong>해
          드리고, 이어서 심사 결과를 보여드립니다. 업력·연매출·희망금액은 실제 수치를 넣으면
          훨씬 정확하게 비교됩니다.
        </p>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="업종"
              value={industryGroup}
              options={groups.map((g) => ({
                key: g.key,
                label: `${g.label} (${g.n.toLocaleString()}건)`,
              }))}
              onChange={setIndustryGroup}
            />
            <Select
              label="세부 업종"
              value={industryKey}
              options={industries.map((i) => ({
                key: i.key,
                label: `${i.name} (${i.n.toLocaleString()}건)`,
              }))}
              onChange={setIndustryKey}
            />
            <Select
              label="정책자금 유형"
              value={fundType}
              options={fundTypes.map((f) => ({ key: f, label: f }))}
              onChange={setFundType}
            />
            <Select
              label="사업장 소재지"
              value={region}
              options={REGIONS.map((r) => ({ key: r, label: r }))}
              onChange={setRegion}
            />
          </div>

          <div className="space-y-4 rounded-lg border border-slate-100 bg-slate-50 p-4">
            <p className="text-xs text-slate-500">
              아래 3개 항목은 구간을 고르거나 실제 수치를 입력할 수 있습니다.
              <strong> 수치를 넣으면 그 값을 기준으로 비교</strong>합니다.
            </p>
            <BandWithNumber
              label="업력"
              bandValue={bizAgeBand}
              bandOptions={BIZ_AGE_BANDS}
              onBandChange={setBizAgeBand}
              numberValue={bizAgeInput}
              onNumberChange={setBizAgeInput}
              unit="년"
              step="0.1"
              placeholder="예: 3.5"
              mismatch={bandMismatch(bizAgeYears, bizAgeBand, bandOfAge)}
            />
            <BandWithNumber
              label="연매출 규모"
              bandValue={salesBand}
              bandOptions={SALES_BANDS}
              onBandChange={setSalesBand}
              numberValue={salesInput}
              onNumberChange={setSalesInput}
              unit="만원"
              step="100"
              placeholder="예: 28000 (2.8억)"
              mismatch={bandMismatch(salesManwon, salesBand, bandOfSales)}
            />
            <BandWithNumber
              label="희망 금액"
              bandValue={amountBand}
              bandOptions={AMOUNT_BANDS}
              onBandChange={setAmountBand}
              numberValue={amountInput}
              onNumberChange={setAmountInput}
              unit="만원"
              step="100"
              placeholder="예: 4000"
              mismatch={bandMismatch(amountManwon, amountBand, bandOfAmount)}
            />
          </div>

          {error && <p className="text-sm text-rose-600">{error}</p>}

          <div>
            <button
              type="submit"
              disabled={submitting || !ready}
              className="w-full rounded-lg bg-slate-900 px-4 py-3 font-semibold text-white transition hover:bg-slate-700 disabled:opacity-50"
            >
              {submitting ? "조회 중…" : "내 조건으로 결과 보기"}
            </button>
            {/* 접수 건이 서버에 저장되므로 "저장되지 않습니다"라고 쓸 수 없다 (설계 §1.1-1) */}
            <p className="mt-2 text-center text-xs text-slate-400">
              입력한 조건과 결과는 체험 기록으로 저장되며, 조회번호로 다시 확인할 수 있습니다.
              이름·연락처 등 개인정보는 받지 않습니다.
            </p>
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
        disabled={options.length === 0}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
      >
        {options.length === 0 && <option value="">불러오는 중…</option>}
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * 구간 셀렉트 + 실제 수치 입력 한 쌍.
 * 수치에서 파생된 구간이 고른 구간과 다르면 ⚠로 알리되 막지는 않는다 —
 * 비교는 수치 기준이므로 사용자가 굳이 맞출 필요가 없다.
 */
function BandWithNumber({
  label,
  bandValue,
  bandOptions,
  onBandChange,
  numberValue,
  onNumberChange,
  unit,
  step,
  placeholder,
  mismatch,
}: {
  label: string;
  bandValue: string;
  bandOptions: { key: string; label: string }[];
  onBandChange: (v: string) => void;
  numberValue: string;
  onNumberChange: (v: string) => void;
  unit: string;
  step: string;
  placeholder: string;
  mismatch: boolean;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center gap-2">
        <span className="text-sm font-medium text-slate-600">{label}</span>
        {mismatch && (
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-700">
            ⚠ 선택한 구간과 다름 — 입력한 수치로 비교합니다
          </span>
        )}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <select
          value={bandValue}
          onChange={(e) => onBandChange(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-slate-500 focus:outline-none sm:w-1/2"
        >
          {bandOptions.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
        <div className="relative w-full sm:w-1/2">
          <input
            type="number"
            min="0"
            step={step}
            inputMode="decimal"
            value={numberValue}
            onChange={(e) => onNumberChange(e.target.value)}
            placeholder={placeholder}
            className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-3 pr-14 text-sm focus:border-slate-500 focus:outline-none"
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
            {unit}
          </span>
        </div>
      </div>
    </div>
  );
}
