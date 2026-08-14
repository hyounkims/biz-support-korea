/**
 * 체험 시작 화면 (설계 §7.1-1).
 * 경로 A: 대표 사례 카드 6개. 경로 B: 조건 입력 폼 → 제출 버튼 1개.
 *
 * 업종·자금유형 목록은 코드에 없다 — `adapters/taxonomy.ts`가 detail-stats.json에서 읽는다
 * (손으로 적은 25개가 전체의 39.2%만 덮은 사고 이후, 설계 §9.2 ②).
 *
 * 이 화면은 **심사를 걸지 않는다.** 제출하면 통계 비교(가상 결과)만 계산해 `/preview`로
 * 넘긴다 — 심사는 거기서 사용자가 명시적으로 시작한다(건당 1분·취소 불가라서).
 *
 * `/preview`에서 "조건 수정"으로 돌아오면 `location.state.prefill`에 이전 입력이 실려 와
 * 폼이 그 값으로 복원된다(일부만 바꿔 다시 비교해 볼 수 있게).
 */
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { staticLookupAdapter } from "../adapters/lookup";
import { getDetailMatch } from "../adapters/detailStats";
import { getFundTypes, getIndustries, getIndustryGroups } from "../adapters/taxonomy";
import type {
  CuratedCase,
  IndustryGroupOption,
  IndustryOption,
  MatchQuery,
} from "../domain/types";
import {
  AMOUNT_BANDS,
  BIZ_AGE_BANDS,
  REGIONS,
  SALES_BANDS,
} from "../domain/constants";
import { OUTCOME_STYLE, RISK_BAND_STYLE } from "../domain/constants";
import {
  bandMismatch,
  bandOfAge,
  bandOfAmount,
  bandOfSales,
  placeholderAge,
  placeholderAmount,
  placeholderSales,
} from "../domain/bands";
import { useProgressStep } from "../components/AppShell";

/** 빈 문자열·공백·음수는 "미입력"으로 본다 (밴드 대표값으로 폴백된다) */
function parseNumber(raw: string): number | null {
  const t = raw.trim();
  if (t === "") return null;
  const v = Number(t);
  return Number.isFinite(v) && v > 0 ? v : null;
}

export default function Landing() {
  useProgressStep(1); // 우측 패널: 조건 입력 단계
  const navigate = useNavigate();
  const location = useLocation();
  // "조건 수정"으로 돌아온 경우의 이전 입력값. 최초 렌더에서만 의미가 있다.
  const navState = (location.state as { prefill?: MatchQuery; region?: string } | null) ?? {};
  const prefill = navState.prefill;

  const [cases, setCases] = useState<CuratedCase[]>([]);
  const [loadingCases, setLoadingCases] = useState(true);

  // 업종 taxonomy (데이터에서)
  const [groups, setGroups] = useState<IndustryGroupOption[]>([]);
  const [industries, setIndustries] = useState<IndustryOption[]>([]);
  const [fundTypes, setFundTypes] = useState<string[]>([]);

  const [industryGroup, setIndustryGroup] = useState(prefill?.industryGroup ?? "");
  const [industryKey, setIndustryKey] = useState(prefill?.industryKey ?? "");
  const [fundType, setFundType] = useState(prefill?.fundType ?? "");
  const [region, setRegion] = useState(navState.region ?? REGIONS[0]);

  // 구간(밴드) + 실제 수치. 비교·추천은 수치 기준, 밴드는 표시·폴백용 (설계 §5.4-(2))
  const [bizAgeBand, setBizAgeBand] = useState(prefill?.bizAgeBand ?? BIZ_AGE_BANDS[0].key);
  const [salesBand, setSalesBand] = useState(prefill?.salesBand ?? SALES_BANDS[0].key);
  const [amountBand, setAmountBand] = useState(prefill?.amountBand ?? AMOUNT_BANDS[0].key);
  const [bizAgeInput, setBizAgeInput] = useState(prefill?.bizAgeYears?.toString() ?? "");
  const [salesInput, setSalesInput] = useState(prefill?.salesManwon?.toString() ?? "");
  const [amountInput, setAmountInput] = useState(prefill?.amountManwon?.toString() ?? "");

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  /**
   * 복원해야 할 세부업종 키. 업종 목록은 비동기로 오므로 목록이 도착할 때까지 들고 있다가,
   * 그 안에 있으면 첫 항목 대신 이 값을 고른다.
   *
   * **effect 안에서 소비(null 대입)하지 않는다.** StrictMode는 개발 중 effect를 두 번
   * 실행하므로, 첫 실행에서 비우면 두 번째 실행이 null을 보고 첫 항목으로 되돌려
   * 복원이 dev에서만 깨진다(프로덕션은 정상 → 재현되지 않는 버그로 오해하게 된다).
   * 대신 사용자가 업종그룹을 실제로 바꿀 때만 비운다.
   */
  const pendingIndustryKey = useRef<string | null>(prefill?.industryKey ?? null);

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
        // prefill이 있으면 그 값을 유지한다(비어 있을 때만 기본값으로 채움).
        setIndustryGroup((cur) => cur || g[0]?.key || "");
        setFundType((cur) => cur || f[0] || "");
      })
      .catch(() => setError("업종 정보를 불러오지 못했습니다. 페이지를 새로고침해 주세요."));
  }, []);

  // 업종그룹이 바뀌면 세부업종 목록을 다시 받는다.
  useEffect(() => {
    if (!industryGroup) return;
    let cancelled = false;
    getIndustries(industryGroup).then((list) => {
      if (cancelled) return;
      setIndustries(list);
      const wanted = pendingIndustryKey.current;
      const restore = wanted && list.some((i) => i.key === wanted) ? wanted : null;
      setIndustryKey(restore ?? list[0]?.key ?? "");
    });
    return () => {
      cancelled = true;
    };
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
      // 통계 비교만 계산한다 — 정적 JSON만 쓰므로 외부 의존이 없고 즉시 끝난다.
      // 심사(모델 서버 제출·DB 저장)는 여기서 하지 않는다: /preview에서 사용자가 시작한다.
      const match = await getDetailMatch(query);
      if (!match) {
        setError(
          "입력하신 조건에 해당하는 통계를 찾지 못했습니다. 업종이나 자금유형을 바꿔 다시 시도해 주세요.",
        );
        return;
      }
      navigate("/preview", { state: { match, region } });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
      <header className="mb-10 text-center">
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
          AI 소상공인 금융지원 의사결정 체험
        </h1>
        <p className="mt-3 text-sm text-slate-500 sm:text-base">
          신용점수만으로는 보이지 않던 성실 상환 가능성과 매출 위험을 함께 반영한{" "}
          <br className="hidden sm:block" />
          지원 판정 과정을 직접 체험해 보세요.
        </p>
      </header>

      {/* 경로 A: 대표 사례 카드 */}
      <section className="mb-12">
        <h2 className="mb-1 text-lg font-semibold text-slate-800">
          과거 사례로 살펴보기
        </h2>
        {/*
          6건 모두 **과거에 승인·실행된 대출**이다. "거절된 사례"라고 쓰면 안 된다 —
          모형이 사후에 어떻게 평가했는지와 실행 후 실제로 어떻게 됐는지를 함께 보여준다
          (설계 §9.3 ⑨).
        */}
        <p className="mb-4 text-sm text-slate-500">
          모두 <strong>실제로 승인·실행된 대출</strong>입니다. 모형이 사후에 위험도를 어떻게
          평가했고, 실행 후 실제로 어떻게 됐는지를 함께 보여드립니다.
        </p>
        {loadingCases ? (
          <p className="text-slate-400">불러오는 중…</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cases.map((c) => (
              <div
                key={c.result.lookupId}
                className="flex flex-col items-start gap-3 rounded-xl border border-slate-200 bg-white p-5 text-left transition hover:border-slate-300 hover:shadow-md focus-within:border-slate-400"
              >
                {/*
                  과거 건이므로 판정 배지("거절 유력")를 쓰지 않는다.
                  모형이 본 위험도 + 실행 후 실제 결말 두 개를 나란히 보여준다.
                */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${RISK_BAND_STYLE[c.result.verdict].badge}`}
                  >
                    모형: {RISK_BAND_STYLE[c.result.verdict].label}
                  </span>
                  {c.outcome && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        c.outcome.defaulted
                          ? OUTCOME_STYLE.defaulted.badge
                          : OUTCOME_STYLE.normal.badge
                      }`}
                    >
                      실제: {c.outcome.label}
                    </span>
                  )}
                </div>
                <Link
                  to={`/result/${c.result.lookupId}`}
                  className="flex w-full flex-1 flex-col gap-3 focus:outline-none"
                >
                  <p className="text-sm leading-relaxed text-slate-700">{c.storyLine}</p>
                  <span className="mt-auto flex w-full items-center justify-between gap-2 text-xs text-slate-400">
                    {/* 업종명이 길어 두 줄로 흘러 '자세히'와 어긋나 보이므로 한 줄로 자른다 */}
                    <span className="min-w-0 truncate">
                      {c.result.industryName} · {c.result.amountManwon.toLocaleString()}만원
                    </span>
                    <span className="shrink-0 font-semibold text-slate-600">자세히 →</span>
                  </span>
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 경로 B: 조건 입력 폼 */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="mb-1 text-lg font-semibold text-slate-800">내 조건으로 체험하기</h2>
        <p className="mb-5 text-sm text-slate-500">
          조건을 입력하면 <strong>같은 업종·자금유형으로 대출받은 분들의 평균과 비교</strong>한
          <strong> 가상 결과</strong>를 보여드립니다. 심사는 걸리지 않으니 조건을 바꿔가며 얼마든지
          확인해 보세요. 실제 심사는 가상 결과 화면에서 따로 신청할 수 있습니다.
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
              onChange={(v) => {
                // 사용자가 업종을 직접 바꾼 시점 = 복원 대상이 더 이상 유효하지 않은 시점
                pendingIndustryKey.current = null;
                setIndustryGroup(v);
              }}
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
              <strong> 수치를 넣으면 그 값을 기준으로 비교</strong>하고, 비워두면 회색으로 보이는
              구간 기본값이 그대로 쓰입니다.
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
              placeholder={placeholderAge(bizAgeBand)}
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
              placeholder={placeholderSales(salesBand)}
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
              placeholder={placeholderAmount(amountBand)}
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
              {submitting ? "조회 중…" : "내 조건으로 가상 결과 보기"}
            </button>
            {/*
              이 버튼은 저장·심사를 하지 않으므로 무보존이 사실이다. 저장 고지는 실제 심사를
              시작하는 지점(/preview의 확인 팝업)에서 한다 — 설계 §1.1-1.
            */}
            <p className="mt-2 text-center text-xs text-slate-400">
              가상 결과는 저장되지 않고 심사도 접수되지 않습니다. 이름·연락처 등 개인정보는
              받지 않습니다.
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
  /** 선택한 구간의 실제 기본값 — 비워두면 이 값이 쓰인다는 걸 그대로 보여준다 */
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
