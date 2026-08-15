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
import {
  creditBandLabel,
  getCreditBands,
  getFundTypes,
  getIndustries,
  getIndustryGroups,
} from "../adapters/taxonomy";
import type {
  CreditBand,
  CuratedCase,
  IndustryGroupOption,
  IndustryOption,
  MatchQuery,
  Verdict,
} from "../domain/types";
import type { ScoringExtras } from "../domain/query";
import {
  AMOUNT_BANDS,
  BIZ_AGE_BANDS,
  REGIONS,
  SALES_BANDS,
} from "../domain/constants";
import { OUTCOME_STYLE, REVIEW_TRACK_STYLE } from "../domain/constants";
import type { RiskBandShare } from "../domain/stats";
import { staticStatsAdapter } from "../adapters/stats";
// TrackBadge를 쓰지 않는다 — 카드가 트랙별로 묶여 있어 그룹 머리가 트랙을 말한다.
// 카드마다 배지를 또 붙이면 같은 말이 두 번 나온다.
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

/** 신용점수 셀렉트의 "모름" 키 — 밴드 키와 겹치지 않는 값이어야 한다 */
const UNKNOWN_CREDIT = "unknown";

/** 과거 정책자금 이력 — "unknown"은 **보내지 않는다**(고르지 않았다는 뜻) */
type PriorHistory = "unknown" | "none" | "onTime" | "delinquent";

/** 대표 사례 그룹 순서 — 신속 → 일반 → 정밀 (위험도 순) */
const TRACK_ORDER: Verdict[] = ["자동승인", "담당자검토", "자동거절"];

/**
 * 그룹별 한 줄 설명. 6건의 실제 결말에서 나온 사실만 쓴다.
 * 정밀 그룹이 이 섹션의 핵심 메시지다 — 같은 구간인데 결말이 갈렸다.
 */
const TRACK_GROUP_NOTE: Record<Verdict, string> = {
  자동승인:
    "모형이 위험 신호를 적게 본 구간입니다. 아래 3건은 모두 정상 상환했지만, 이 구간에서도 부실이 나오기 때문에 서류 확인은 그대로 진행합니다.",
  담당자검토:
    "위험도가 경계에 있어 판단이 갈리는 구간입니다. 아래 사례는 연체 이력이 많았지만 끝까지 정상 상환했습니다.",
  자동거절:
    "모형이 위험 신호를 많이 본 구간입니다. 아래 2건은 같은 구간인데 결말이 갈렸습니다 — 하나는 실제로 부실이 됐고 하나는 끝까지 정상 상환했습니다. 그래서 이 구간은 거절이 아니라 담당자가 가장 꼼꼼히 보는 트랙입니다.",
};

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
  const navState =
    (location.state as {
      prefill?: MatchQuery;
      region?: string;
      extras?: ScoringExtras;
    } | null) ?? {};
  const prefill = navState.prefill;
  // "조건 수정"으로 돌아온 경우의 선택 입력. prefill과 같은 지위다 — 최초 렌더에서만 쓴다.
  const pre = navState.extras;

  const [cases, setCases] = useState<CuratedCase[]>([]);
  const [loadingCases, setLoadingCases] = useState(true);
  // 트랙별 과거 실제 부실률. 못 읽으면 그룹 머리의 수치만 빠진다(만들어내지 않는다).
  const [bands, setBands] = useState<RiskBandShare[] | null>(null);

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

  /*
    ---- 선택 입력 (모형 8요인 중 폼이 받지 못하던 것들) ----
    **MatchQuery에 넣지 않는다.** 통계 비교(업종×자금유형 집단의 업력·매출·금액 평균)에는
    쓰이지 않고 모델 스코어링에만 들어가기 때문이다 — 통계 타입에 통계와 무관한 필드를
    섞으면 "이것도 비교 기준인가" 하는 오해가 생긴다(region을 MatchQuery 밖에 둔 것과 같은 이유).
    /preview로 nav state를 통해 따라가고 거기서 ScoringRequest에 실린다.
  */
  const [creditBands, setCreditBands] = useState<CreditBand[]>([]);
  const [creditBand, setCreditBand] = useState(pre?.creditBand ?? UNKNOWN_CREDIT);
  const [creditInput, setCreditInput] = useState(pre?.creditScore?.toString() ?? "");
  const [salesY1, setSalesY1] = useState(pre?.salesY1Manwon?.toString() ?? "");
  const [salesY2, setSalesY2] = useState(pre?.salesY2Manwon?.toString() ?? "");
  const [salesY3, setSalesY3] = useState(pre?.salesY3Manwon?.toString() ?? "");
  const [priorHistory, setPriorHistory] = useState<PriorHistory>(
    pre?.priorFundHistory ?? "unknown",
  );

  /*
    조회번호 재조회. 결과 화면이 "조회번호로 언제든 다시 확인할 수 있습니다"라고 안내하는데
    **입력할 곳이 없었다** — 지킬 수 없는 약속이었다.
    없는 번호 처리는 결과 화면의 기존 notFound 경로가 맡는다(여기서 검증하지 않는다).
  */
  const [lookupInput, setLookupInput] = useState("");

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
    staticStatsAdapter
      .getStats()
      .then((s) => setBands(s.riskBands))
      .catch(() => setBands(null));
    getCreditBands().then(setCreditBands);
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

  /**
   * 모형 8개 요인 중 지금 입력으로 실제 채워지는 개수.
   *
   * 기본 4개는 항상 채워진다 — 업력 / 업종 / 자금유형 / 상환부담(희망금액÷연매출).
   * 나머지 4개(신용점수 / 매출변동성 / 기존이력 / 씬파일러)는 선택 입력에 달렸다.
   * 씬파일러는 **신용점수를 답하면** 서버가 판정할 수 있으므로 신용점수와 함께 움직인다
   * — 우리가 따로 파생하지 않는다(설계 §9.3 ⑬).
   */
  const hasOptionalInput =
    creditBand !== UNKNOWN_CREDIT ||
    priorHistory !== "unknown" ||
    [salesY1, salesY2, salesY3].some((v) => v.trim() !== "");
  const has3YearSales =
    parseNumber(salesY1) != null && parseNumber(salesY2) != null && parseNumber(salesY3) != null;
  const reflectedCount =
    4 +
    (creditBand !== UNKNOWN_CREDIT ? 2 : 0) + // 신용점수 + 씬파일러 판정
    (has3YearSales ? 1 : 0) +
    (priorHistory !== "unknown" ? 1 : 0);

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

    /*
      선택 입력 → 스코어링 전용 필드.

      **"모름"이면 creditScore를 null로 보낸다.** 구간 대표값을 대신 넣으면 모르는 사람에게
      중앙값 신용점수를 부여하는 셈이고, 씬파일러 판정(CB 결측 여부)도 우리가 가로채게 된다
      — 그 판정은 서버가 한다(설계 §9.3 ⑬).
    */
    const chosenCredit = creditBands.find((b) => b.key === creditBand);
    const creditNumber = parseNumber(creditInput);
    const extras: ScoringExtras = {
      region,
      ...(creditBand !== UNKNOWN_CREDIT
        ? {
            creditBand,
            creditScore: creditNumber ?? chosenCredit?.median ?? null,
          }
        : { creditBand: UNKNOWN_CREDIT, creditScore: null }),
      ...(parseNumber(salesY1) != null ? { salesY1Manwon: parseNumber(salesY1)! } : {}),
      ...(parseNumber(salesY2) != null ? { salesY2Manwon: parseNumber(salesY2)! } : {}),
      ...(parseNumber(salesY3) != null ? { salesY3Manwon: parseNumber(salesY3)! } : {}),
      ...(priorHistory !== "unknown" ? { priorFundHistory: priorHistory } : {}),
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
      navigate("/preview", { state: { match, region, extras } });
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
          지원 심사 과정을 직접 체험해 보세요.
        </p>
      </header>

      {/* 이미 접수한 사람의 재방문 경로 */}
      <div
        id="lookup"
        className="mb-8 flex flex-wrap items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3"
      >
        <span className="text-sm text-slate-600">이미 접수하셨나요?</span>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const id = lookupInput.trim().toUpperCase();
            if (id) navigate(`/result/${id}`);
          }}
          className="flex gap-2"
        >
          <input
            value={lookupInput}
            onChange={(e) => setLookupInput(e.target.value)}
            placeholder="조회번호 입력"
            aria-label="조회번호"
            className="w-44 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm uppercase focus:border-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={lookupInput.trim() === ""}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
          >
            결과 보기
          </button>
        </form>
      </div>

      {/* 경로 A: 대표 사례 카드 — 심사 트랙별로 묶는다 */}
      <section className="mb-12">
        <h2 className="mb-1 text-lg font-semibold text-slate-800">
          과거 사례로 살펴보기
        </h2>
        {/*
          6건 모두 **과거에 승인·실행된 대출**이다. "거절된 사례"라고 쓰면 안 된다(설계 §9.3 ⑨).

          카드를 **트랙별로 묶는 이유**: 개별 사례를 나열하면 "이 사람은 되고 저 사람은
          안 됐다"로 읽힌다. 트랙별로 묶고 그 트랙의 과거 실제 부실률을 머리에 붙이면
          모형이 무엇을 나누는지가 드러나고, 특히 정밀심사 구간 2건의 결말이 갈린다는 사실이
          "정밀심사는 거절이 아니다"를 스스로 증명한다.
        */}
        <p className="mb-5 text-sm leading-relaxed text-slate-500">
          모두 <strong>실제로 승인·실행된 대출</strong>입니다. 지금 기준으로는 어느 심사 트랙에
          해당하는지, 그리고 실행 후 실제로 어떻게 됐는지를 함께 보여드립니다.
        </p>
        {loadingCases ? (
          <p className="text-slate-400">불러오는 중…</p>
        ) : (
          <div className="space-y-6">
            {TRACK_ORDER.map((verdict) => {
              const group = cases.filter((c) => c.result.verdict === verdict);
              if (group.length === 0) return null;
              const t = REVIEW_TRACK_STYLE[verdict];
              const band = bands?.find((b) => b.verdict === verdict) ?? null;
              return (
                <div key={verdict}>
                  <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <h3 className={`text-sm font-bold ${t.text}`}>
                      {t.pastLabel} <span className="font-normal text-slate-400">(지금 기준)</span>
                    </h3>
                    {/* 부실률은 stats.json 실측 — 없으면 표시하지 않는다 */}
                    {band && (
                      <span className="text-xs text-slate-500">
                        과거 이 구간의 실제 부실률{" "}
                        <strong className="tabular-nums">{band.defaultPct}%</strong>
                      </span>
                    )}
                  </div>
                  <p className="mb-3 text-xs leading-relaxed text-slate-500">
                    {TRACK_GROUP_NOTE[verdict]}
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {group.map((c) => (
                      <div
                        key={c.result.lookupId}
                        className="flex flex-col items-start gap-3 rounded-xl border border-slate-200 bg-white p-5 text-left transition hover:border-slate-300 hover:shadow-md focus-within:border-slate-400"
                      >
                        {/* 그룹 머리가 트랙을 말하므로 카드에는 실제 결말과 위험도 수치만 */}
                        <div className="flex flex-wrap items-center gap-1.5">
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
                          <span className="text-xs tabular-nums text-slate-400">
                            예측 위험도 {c.result.pdPct}%
                          </span>
                        </div>
                        <Link
                          to={`/result/${c.result.lookupId}`}
                          className="flex w-full flex-1 flex-col gap-3 focus:outline-none"
                        >
                          <p className="text-sm leading-relaxed text-slate-700">{c.storyLine}</p>
                          <span className="mt-auto flex w-full items-center justify-between gap-2 text-xs text-slate-400">
                            {/* 업종명이 길어 두 줄로 흘러 '자세히'와 어긋나 보이므로 한 줄로 자른다 */}
                            <span className="min-w-0 truncate">
                              {c.result.industryName} ·{" "}
                              {c.result.amountManwon.toLocaleString()}만원
                            </span>
                            <span className="shrink-0 font-semibold text-slate-600">자세히 →</span>
                          </span>
                        </Link>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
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

          {/*
            선택 입력 — 모형이 보는 8요인 중 위 항목들로 채워지지 않는 것들.
            **기본 폼을 길게 만들지 않으려고 접어 둔다.** 비워도 심사는 진행되며,
            무엇이 빠졌는지는 결과 화면이 밝힌다(설계 §9.3 ⑭).
          */}
          {/* 값이 하나라도 있으면 펼친 채로 연다 — 접혀 있으면 되돌아온 사용자가 자기 입력을 못 본다 */}
          <details open={hasOptionalInput} className="rounded-lg border border-slate-200 bg-white">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              더 정확하게 보기{" "}
              <span className="font-normal text-slate-400">
                (선택 · 지금은 모형 8개 요인 중 {reflectedCount}개가 반영됩니다)
              </span>
            </summary>
            <div className="space-y-4 border-t border-slate-100 p-4">
              <p className="text-xs leading-relaxed text-slate-500">
                아래를 입력하면 모형이 보는 8개 요인이 모두 반영됩니다. 비워두면 그 요인은
                <strong> 전체 신청자의 중앙값</strong>으로 계산되고, 결과 화면에 그 사실이
                표시됩니다.
              </p>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    신용점수 (CB·SOHO)
                  </label>
                  <div className="flex gap-2">
                    {/*
                      밴드가 도착하기 전에는 고를 수 없게 한다. 로드 전에 선택하면
                      대표값을 못 찾아 creditScore가 null로 나가고, 요약("8개 반영")과
                      결과 화면("신용점수는 기본값")이 서로 모순된다.
                    */}
                    <select
                      value={creditBand}
                      disabled={creditBands.length === 0}
                      onChange={(e) => setCreditBand(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
                    >
                      <option value={UNKNOWN_CREDIT}>
                        {creditBands.length === 0 ? "불러오는 중…" : "모름"}
                      </option>
                      {creditBands.map((b) => (
                        <option key={b.key} value={b.key}>
                          {creditBandLabel(b)}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={creditInput}
                      onChange={(e) => setCreditInput(e.target.value)}
                      placeholder={
                        creditBands.find((b) => b.key === creditBand)?.median.toString() ?? ""
                      }
                      className="w-24 rounded-lg border border-slate-300 px-3 py-2 text-right text-sm focus:border-slate-500 focus:outline-none"
                    />
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    1,000점 척도입니다. 모르면 그대로 두세요.
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    과거 정책자금 이력
                  </label>
                  <select
                    value={priorHistory}
                    onChange={(e) => setPriorHistory(e.target.value as PriorHistory)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                  >
                    <option value="unknown">선택 안 함</option>
                    <option value="none">받은 적 없음</option>
                    <option value="onTime">성실히 상환함</option>
                    <option value="delinquent">연체한 적 있음</option>
                  </select>
                  <p className="mt-1 text-xs text-slate-400">
                    성실상환 이력은 <strong>위험을 낮추는</strong> 요인으로 반영됩니다.
                  </p>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  직전 3개년 매출 <span className="font-normal text-slate-400">(만원)</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    ["작년", salesY1, setSalesY1],
                    ["재작년", salesY2, setSalesY2],
                    ["3년 전", salesY3, setSalesY3],
                  ].map(([label, value, setter]) => (
                    <div key={label as string}>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={value as string}
                        onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                        placeholder={placeholderSales(salesBand)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-right text-sm focus:border-slate-500 focus:outline-none"
                      />
                      <p className="mt-0.5 text-center text-xs text-slate-400">{label as string}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  3년치를 넣어야 <strong>매출 흔들림(변동성)</strong>을 계산할 수 있습니다.
                  일부만 넣으면 이 요인은 반영되지 않습니다.
                </p>
              </div>
            </div>
          </details>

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
