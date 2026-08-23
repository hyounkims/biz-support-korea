/**
 * 심사 신청 추가 정보 (`/apply`) — 실제 심사를 받기 직전 단계.
 *
 * 모형은 8개 요인을 보는데 조건 입력 폼은 4개만 채운다. 통계 비교(가상 결과)는 그 4개로
 * 충분하므로 앞단을 가볍게 두고, **심사를 받는 시점에 나머지를 전부 받는다.**
 * 그래야 사유 Top3가 개인의 것이 된다(설계 §9.3 ⑭).
 *
 * 모달이 아니라 별도 페이지인 이유: 13개 항목은 모달에 들어가지 않는다.
 * 취소 불가 확인 팝업(`ConfirmScoringModal`)은 이 페이지의 제출 지점으로 옮겼다.
 *
 * 새로고침하면 nav state가 사라진다(localStorage 금지, 설계 §11) — 그때는 조건 입력으로
 * 돌려보낸다. `Preview.tsx`가 쓰는 패턴과 같다.
 */
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { submitApplication } from "../adapters/applications";
import {
  getFieldRanges,
  getIndustryCodes,
  getOwnershipTypes,
  loadDetailStats,
  searchIndustryCodes,
} from "../adapters/taxonomy";
import { matchQueryWithOverrides, scoringRequestOf, type ScoringExtras } from "../domain/query";
import { getDetailMatch } from "../adapters/detailStats";
import {
  APPLY_LABEL,
  bizAgeYearsFromOpenedYm,
  buildPrefill,
  extrasFromApplyForm,
  OPTIONAL_FIELDS,
  parseNumberAllowZero,
  validateApplyForm,
  wonToManwon,
  type ApplyErrors,
  type ApplyField,
  type ApplyForm,
} from "../domain/applyForm";
import type {
  DetailMatchResult,
  FieldRange,
  FieldRangeKey,
  IndustryCode,
  OwnershipType,
} from "../domain/types";
import { REGIONS } from "../domain/constants";
import { SIGUNGU_BY_PROVINCE, combineRegion, hasDistricts } from "../domain/sigunguRegions";
import { eunNeun } from "../lib/josa";
import ConfirmScoringModal from "../components/ConfirmScoringModal";
import {
  useGoToLandingHandler,
  useGoToPreviewHandler,
  useProgressStep,
} from "../components/AppShell";
import UiInput from "../components/ui/Input";
import NumericInput from "../components/ui/NumericInput";
import UiSelect from "../components/ui/Select";
import UiButton from "../components/ui/Button";

const EMPTY_FORM: ApplyForm = {
  creditScore: "",
  sohoScore: "",
  industryCode: "",
  fundType: "",
  principalWon: "",
  salesY1Won: "",
  salesY2Won: "",
  salesY3Won: "",
  openedYm: "",
  region: "",
  ownershipType: "",
  employeeCount: "",
  priorFundHistory: "",
};

export default function ApplyDetails() {
  useProgressStep(3); // 심사 접수 단계
  const location = useLocation();
  const navigate = useNavigate();
  const navState =
    (location.state as {
      match?: DetailMatchResult;
      region?: string;
      extras?: ScoringExtras;
    } | null) ?? {};
  const match = navState.match ?? null;

  const [form, setForm] = useState<ApplyForm>(EMPTY_FORM);
  /*
    사업장소재지를 광역 + 시·군·구 두 단계로 받는다. `form.region`은 여전히 서버에 보낼
    최종 문자열("서울특별시 강남구")을 들고 있고, 이 둘은 그걸 조립하기 위한 화면 상태다.
    `ApplyForm`에 필드를 추가하지 않은 이유: `region` 하나로 검증(`validateApplyForm`의
    "비어 있으면 오류") · 프리필 · 제출이 이미 다 맞물려 있어, 조립 전 단계를 그 타입에
    끼워 넣으면 다른 화면(Landing 등)까지 흔든다.
  */
  const [regionProvince, setRegionProvince] = useState("");
  const [regionDistrict, setRegionDistrict] = useState("");
  const [approxFields, setApproxFields] = useState<ApplyField[]>([]);
  const [needsIndustryCode, setNeedsIndustryCode] = useState(false);
  const [errors, setErrors] = useState<ApplyErrors>({});
  const [submitted, setSubmitted] = useState(false);

  const [ranges, setRanges] = useState<Record<FieldRangeKey, FieldRange> | null>(null);
  const [ownershipTypes, setOwnershipTypes] = useState<OwnershipType[]>([]);
  const [industryCodes, setIndustryCodes] = useState<IndustryCode[]>([]);
  const [codeKeyword, setCodeKeyword] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // 선택지·유효 범위·프리필을 한 번에 준비한다. rollupSuffix는 meta에 있다.
  useEffect(() => {
    if (!match) return;
    let cancelled = false;
    Promise.all([
      getFieldRanges(),
      getOwnershipTypes(),
      getIndustryCodes(),
      loadDetailStats(),
    ]).then(([r, o, codes, data]) => {
      if (cancelled) return;
      setRanges(r);
      setOwnershipTypes(o);
      setIndustryCodes(codes);
      const pre = buildPrefill(
        match.query,
        { region: navState.region, ...(navState.extras ?? {}) },
        data.meta.rollupSuffix,
      );
      /*
        region은 두 형태로 들어온다:
          ① Landing에서 온 경우 — 광역 17개 중 하나뿐이고 시·군·구는 아직 없다.
             "미완성"으로 두고 폼에서 마저 고르게 한다.
          ② **재심사로 되돌아온 경우** — 지난번에 완성한 "서울특별시 강남구" 전체 문자열이다.
             광역 목록에 없는 문자열이라 예전에는 통째로 버려져, 17개 광역 중 16개에서
             소재지 두 칸이 빈 채로 열렸다("입력값이 그대로 채워진다"는 약속이 깨졌다).
        광역명끼리 접두사가 겹치지 않고 공백으로 끊기므로 앞부분만 떼면 모호함 없이 갈린다.
        세종은 시·군·구가 없는 광역이라 그 자체로 완성이다.
      */
      const saved = pre.form.region;
      const province = REGIONS.find((p) => saved === p || saved.startsWith(`${p} `)) ?? "";
      const district = province && saved !== province ? saved.slice(province.length + 1) : "";
      setRegionProvince(province);
      setRegionDistrict(district);
      setForm({
        ...pre.form,
        // 시·군·구가 있는 광역인데 아직 안 골랐으면 미완성으로 둔다(검증이 잡아 준다).
        region: hasDistricts(province) ? (district ? saved : "") : province,
      });
      setApproxFields(pre.approxFields);
      setNeedsIndustryCode(pre.needsIndustryCode);
    });
    return () => {
      cancelled = true;
    };
    // 최초 마운트 시점의 nav state만 의미가 있다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match]);

  const codeResults = useMemo(
    () => searchIndustryCodes(industryCodes, codeKeyword),
    [industryCodes, codeKeyword],
  );

  /** 제출 후에는 입력할 때마다 검증을 다시 돌려 오류가 즉시 사라지게 한다 */
  function set(field: ApplyField, value: string) {
    const next = { ...form, [field]: value };
    setForm(next);
    if (submitted && ranges) setErrors(validateApplyForm(next, ranges, ownershipTypes));
  }

  /*
    업력이 짧으면 그 연도의 매출 자체가 없다 — 재작년 매출은 개업 후 1년(만 1년치 데이터)이
    지나야, 3년 전 매출은 2년이 지나야 생긴다. 개업일자를 바꿀 때마다 다시 계산해야 하므로
    렌더마다 구한다(무거운 계산이 아니다).
  */
  const bizAgeYears = bizAgeYearsFromOpenedYm(form.openedYm);
  const salesY2Enabled = bizAgeYears == null || bizAgeYears >= 1;
  const salesY3Enabled = bizAgeYears == null || bizAgeYears >= 2;

  /*
    개업일자를 나중에 더 최근으로 고쳐 비활성화 대상이 되면, 이미 입력해 둔 값이 검증도
    없이 그대로 제출되는 것을 막는다 — 존재할 수 없는 연도의 매출을 서버에 보내면 안 된다.
  */
  useEffect(() => {
    if (salesY2Enabled && salesY3Enabled) return;
    setForm((f) => ({
      ...f,
      ...(!salesY2Enabled && f.salesY2Won !== "" ? { salesY2Won: "" } : {}),
      ...(!salesY3Enabled && f.salesY3Won !== "" ? { salesY3Won: "" } : {}),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salesY2Enabled, salesY3Enabled]);

  /*
    매출액 변동성(재작년·3년 전)은 모형 12개 입력 중 예측에 큰 영향을 주는 항목이다
    (`pipeline.ts`의 `defaultedFactors`와 같은 필드). 선택 입력이라 그냥 넘어가면
    "비워도 된다"는 안내만 보고 지나치기 쉬워서, 제출 확인 팝업에서 한 번 더 짚어 준다.
    작년 매출(salesY1Won)은 필수 입력이라 여기 도달했으면 항상 채워져 있다.

    업력이 짧아 재작년·3년 전 매출칸이 비활성화된 경우는 뺀다 — 사용자가 놓친 게 아니라
    아예 입력할 수 없는 값이라 "그래도 진행하시겠습니까"로 되물을 대상이 아니다.

    CB·SOHO 신용평점은 여기 넣지 않는다 — `validateApplyForm`이 둘 다 빈 채로는 이
    화면에 도달하지 못하게 막으므로, 여기 도달했으면 둘 중 하나는 이미 채워져 있고
    나머지도 그 값으로 자동 처리된다(`extrasFromApplyForm`). "입력하지 않으셨습니다"라고
    되물으면 사실과 다르다.
  */
  const missingFactors = (["salesY2Won", "salesY3Won"] as const)
    .filter((f) => form[f].trim() === "")
    .filter((f) => (f === "salesY2Won" ? salesY2Enabled : true))
    .filter((f) => (f === "salesY3Won" ? salesY3Enabled : true))
    .map((f) => APPLY_LABEL[f]);

  function handleReview() {
    if (!ranges) return;
    setSubmitted(true);
    const e = validateApplyForm(form, ranges, ownershipTypes);
    setErrors(e);
    if (Object.keys(e).length > 0) {
      // 첫 오류 칸으로 스크롤 — 13개 중 어디가 문제인지 찾게 만들지 않는다
      document
        .querySelector(`[data-field="${Object.keys(e)[0]}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setModalOpen(true);
  }

  async function handleConfirm() {
    if (!match) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const extras = extrasFromApplyForm(form);
      const { lookupId } = await submitApplication(scoringRequestOf(match.query, extras));
      /*
        `extras`를 함께 실어 보낸다 — 결과 화면의 "다시 심사받기"가 지난 입력을 되살릴 때
        DB 왕복 없이 바로 쓴다(새로고침하면 사라지므로 서버 `input_query`가 정본이고
        이건 첫 렌더용 지름길이다).
      */
      navigate(`/result/${lookupId}`, { state: { match, applied: true, extras } });
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "접수에 실패했습니다. 잠시 후 다시 시도해 주세요.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  /*
    좌측 내비의 "1. 조건 입력" 핸들러 — 원래 입력이 아니라 **지금까지 이 폼에서 고친 값**을
    되돌린다(`extrasFromApplyForm`). 훅은 조건 없이 매 렌더 호출해야 하므로(rules-of-hooks)
    아래 `!match` 이른 반환보다 먼저 둔다.
  */
  function goToLandingFromApply() {
    if (!match) return;
    navigate("/start", {
      state: {
        prefill: match.query,
        region: navState.region,
        extras: extrasFromApplyForm(form),
      },
    });
  }
  useGoToLandingHandler(match ? goToLandingFromApply : null);

  /**
   * 좌측 내비의 "2. 유사 집단 비교" — 지금까지 이 폼에서 고친 값으로 통계 비교를
   * 다시 만든다. 그냥 `match`를 그대로 넘기면 1단계의 옛 근사값(예: 희망금액 1천만원)이
   * 그대로 남아, 방금 이 폼에서 고친 원금·매출·개업일자가 반영되지 않는 오류가 난다.
   */
  async function goToPreviewFromApply() {
    if (!match) return;
    const query = matchQueryWithOverrides(match.query, {
      bizAgeYears: bizAgeYearsFromOpenedYm(form.openedYm),
      salesManwon: wonToManwon(parseNumberAllowZero(form.salesY1Won)),
      amountManwon: wonToManwon(parseNumberAllowZero(form.principalWon)),
    });
    // 재계산이 실패해도 이동 자체는 막지 않는다 — 옛 값으로라도 화면을 보여준다.
    const updated = await getDetailMatch(query).catch(() => null);
    navigate("/preview", {
      state: { match: updated ?? match, region: navState.region, extras: extrasFromApplyForm(form) },
    });
  }
  useGoToPreviewHandler(match ? goToPreviewFromApply : null);

  if (!match) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2 text-center text-slate-500">
        <p>신청할 조건이 없습니다. 조건을 먼저 입력해 주세요.</p>
        <button onClick={() => navigate("/start")} className="text-sm underline">
          조건 입력으로 →
        </button>
      </div>
    );
  }

  const isApprox = (f: ApplyField) => approxFields.includes(f);

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <button
        onClick={() => navigate(-1)}
        className="mb-4 text-sm text-slate-400 hover:text-slate-600"
      >
        ← 가상 결과로
      </button>

      <header className="rounded-2xl border border-slate-200 bg-white p-5">
        <h1 className="text-lg font-bold text-slate-900">심사에 필요한 정보</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          모형은 <strong>8개 요인</strong>을 함께 봅니다. 앞에서 받은 조건으로는 절반만
          채워지기 때문에, 정확한 예측을 위해 나머지를 여기서 받습니다.{" "}
          <strong>별표(*) 항목은 필수</strong>이고, 표시가 없는 항목은 비워 두셔도 됩니다.
        </p>
        {approxFields.length > 0 && (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
            {/* 조사를 받침에 맞춰 고른다 — "개업일자은(는)"이 읽기에 걸린다 */}
            <strong>{approxFields.map((f) => APPLY_LABEL[f]).join(" · ")}</strong>
            {eunNeun(APPLY_LABEL[approxFields[approxFields.length - 1]]).slice(-1)} 앞에서
            입력하신 값으로 <strong>계산한 근사값</strong>입니다 — 정확한 값으로 고쳐 주시면
            예측이 더 정확해집니다.
          </p>
        )}
      </header>

      <div className="mt-4 space-y-4">
        {/*
          CB·SOHO 신용평점 — 개별로는 선택이지만 **둘 다 비우면 안 된다**(모형 서버가
          치명적 오류를 낸다, 요청 확인). 하나만 알면 그 칸만 채우면 되고, 제출 시
          나머지 칸도 같은 값으로 자동 처리된다(`extrasFromApplyForm` 참조).
        */}
        <Card title="신용평점" required>
          {/*
            항상 마운트해 둔다(조건부로 넣지 않는다) — `handleReview`의 스크롤은 setErrors
            직후 같은 틱에 querySelector로 이 data-field를 찾는데, 오류일 때만 마운트하면
            첫 제출 시엔 아직 DOM에 없어 스크롤이 조용히 안 먹는다(두 번째 제출부터만
            동작하는 버그가 된다).
          */}
          <div data-field="creditScorePair">
            <p className="mb-3 text-xs leading-relaxed text-slate-500">
              두 점수는 나이스평가정보·한국기업데이터 등 신용조회 서비스나 거래 은행에서 무료로
              확인하실 수 있습니다. <strong>CB·SOHO 중 하나는 반드시 입력해야 합니다</strong> —
              둘 다 모르시면 심사를 진행할 수 없습니다.
            </p>
            {errors.creditScorePair && (
              <p className="mb-3 text-xs font-medium text-rose-600">{errors.creditScorePair}</p>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <NumField
              field="creditScore"
              value={form.creditScore}
              onChange={set}
              error={errors.creditScore}
              unit="점"
              hint="1,000점 척도입니다. 둘 중 하나만 입력하면 나머지도 같은 값으로 처리됩니다."
            />
            <NumField
              field="sohoScore"
              value={form.sohoScore}
              onChange={set}
              error={errors.sohoScore}
              unit="점"
              hint="소상공인 전용 평점으로 1,000점 척도입니다. 둘 중 하나만 입력하면 나머지도 같은 값으로 처리됩니다."
            />
          </div>
        </Card>

        {/* 사업 정보 */}
        <Card title="사업 정보">
          <div className="space-y-4">
            {/*
              rollup 업종을 고른 사용자(전체 16%)는 표준산업분류 코드가 없다.
              그룹 대표 코드를 대신 넣으면 남의 업종을 지어내 보내는 셈이라 검색으로 고르게 한다.
            */}
            {needsIndustryCode ? (
              <div data-field="industryCode">
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  {APPLY_LABEL.industryCode} <span className="text-rose-500">*</span>
                </label>
                <p className="mb-2 text-xs leading-relaxed text-slate-500">
                  고르신 업종(<strong>{match.query.industryName}</strong>)은 여러 업종을 묶은
                  항목이라 코드가 없습니다. <strong>정확한 업종을 검색해 골라 주세요.</strong>
                </p>
                {form.industryCode ? (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm">
                    <span className="font-mono text-xs text-emerald-700">
                      {form.industryCode}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-slate-700">
                      {industryCodes.find((c) => c.code === form.industryCode)?.name}
                    </span>
                    <button
                      onClick={() => set("industryCode", "")}
                      className="shrink-0 text-xs text-slate-500 underline"
                    >
                      다시 고르기
                    </button>
                  </div>
                ) : (
                  <>
                    <UiInput
                      value={codeKeyword}
                      onChange={(e) => setCodeKeyword(e.target.value)}
                      placeholder="업종명 또는 코드로 검색 (예: 김밥, 56194)"
                    />
                    {codeResults.length > 0 && (
                      <ul className="mt-1 max-h-56 overflow-y-auto rounded-lg border border-slate-200">
                        {codeResults.map((c) => (
                          <li key={c.code}>
                            <button
                              onClick={() => {
                                set("industryCode", c.code);
                                setCodeKeyword("");
                              }}
                              className="flex w-full gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50"
                            >
                              <span className="shrink-0 font-mono text-xs text-slate-400">
                                {c.code}
                              </span>
                              <span className="min-w-0 truncate text-slate-700">{c.name}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {codeKeyword.trim() !== "" && codeResults.length === 0 && (
                      <p className="mt-1 text-xs text-slate-400">검색 결과가 없습니다.</p>
                    )}
                  </>
                )}
                {errors.industryCode && <ErrorText>{errors.industryCode}</ErrorText>}
              </div>
            ) : (
              <ReadonlyField
                field="industryCode"
                value={`${form.industryCode} · ${match.query.industryName}`}
                note="앞에서 고르신 업종의 코드입니다."
              />
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <ReadonlyField
                field="fundType"
                value={form.fundType}
                note="앞에서 고르신 자금유형입니다."
              />
              <div data-field="region">
                <Label field="region" />
                {/*
                  ⚠ 시·군·구까지 골라야 한다. 모델 서버는 소재지를 정규화하지 않아서
                  광역만 보내면(예: "서울특별시") 약 50초 뒤 추론이 실패한다 — 그래서 광역
                  선택만으로 끝나는 Landing 화면과 달리 여기서는 시·군·구가 필수다
                  (`src/domain/sigunguRegions.ts` 참조).
                */}
                <div className="grid grid-cols-2 gap-2">
                  <UiSelect
                    value={regionProvince}
                    onChange={(e) => {
                      const province = e.target.value;
                      setRegionProvince(province);
                      setRegionDistrict("");
                      set("region", hasDistricts(province) ? "" : province);
                    }}
                  >
                    <option value="">광역 선택</option>
                    {REGIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </UiSelect>
                  <UiSelect
                    value={regionDistrict}
                    disabled={!regionProvince || !hasDistricts(regionProvince)}
                    onChange={(e) => {
                      const district = e.target.value;
                      setRegionDistrict(district);
                      set("region", combineRegion(regionProvince, district));
                    }}
                  >
                    <option value="">
                      {regionProvince
                        ? hasDistricts(regionProvince)
                          ? "시·군·구 선택"
                          : "(선택 불필요)"
                        : "광역을 먼저 선택"}
                    </option>
                    {(SIGUNGU_BY_PROVINCE[regionProvince] ?? []).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </UiSelect>
                </div>
                {errors.region && <ErrorText>{errors.region}</ErrorText>}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div data-field="openedYm">
                <Label field="openedYm" approx={isApprox("openedYm")} />
                <UiInput
                  value={form.openedYm}
                  onChange={(e) => set("openedYm", e.target.value)}
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="202006"
                />
                <p className="mt-1 text-xs text-slate-400">
                  {isApprox("openedYm")
                    ? `입력하신 업력에서 계산한 값입니다 — 정확한 개업 연월로 고쳐 주세요.`
                    : "YYYYMM 6자리"}
                </p>
                {errors.openedYm && <ErrorText>{errors.openedYm}</ErrorText>}
              </div>
              <div data-field="ownershipType">
                <Label field="ownershipType" />
                <UiSelect
                  value={form.ownershipType}
                  onChange={(e) => set("ownershipType", e.target.value)}
                >
                  <option value="">선택해 주세요</option>
                  {ownershipTypes.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.value}
                    </option>
                  ))}
                </UiSelect>
                {errors.ownershipType && <ErrorText>{errors.ownershipType}</ErrorText>}
              </div>
            </div>

            <NumField
              field="employeeCount"
              value={form.employeeCount}
              onChange={set}
              error={errors.employeeCount}
              unit="명"
              hint="대표자 본인만 운영하시면 0명으로 입력해 주세요."
            />
          </div>
        </Card>

        {/* 금액 — 원 단위. 원천 컬럼이 원 단위라 사용자가 서류 숫자를 그대로 옮기기 쉽다 */}
        <Card title="금액 (원)">
          <div className="space-y-4">
            <NumField
              field="principalWon"
              value={form.principalWon}
              onChange={set}
              error={errors.principalWon}
              unit="원"
              grouped
              approx={isApprox("principalWon")}
              hint={
                isApprox("principalWon")
                  ? "앞에서 입력하신 희망금액으로 채웠습니다 — 실제 상환 예정 원금으로 고쳐 주세요."
                  : undefined
              }
            />
            <div>
              <p className="mb-2 text-sm font-medium text-slate-700">
                최근 3개년 매출액
              </p>
              {/* 작년만 필수다. 재작년·3년 전은 선택 입력이고, 입력하면 그대로 서버에 실려 간다 */}
              <p className="mb-3 text-xs leading-relaxed text-slate-500">
                <strong>작년 매출만 필수</strong>입니다. 재작년·3년 전은 매출 흔들림(변동성)
                분석에 쓰이는 <strong>선택 입력</strong>입니다 — 비워 두셔도 심사는 진행됩니다.
                개업일자 기준으로 <strong>그 연도에 사업을 하지 않았으면 입력칸이 비활성화</strong>됩니다
                (개업 1년 미만이면 재작년, 2년 미만이면 3년 전 칸이 비활성화).
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                {(
                  [
                    ["salesY1Won", "작년", true],
                    ["salesY2Won", "재작년", salesY2Enabled],
                    ["salesY3Won", "3년 전", salesY3Enabled],
                  ] as [ApplyField, string, boolean][]
                ).map(([field, label, enabled]) => (
                  <div key={field} data-field={field}>
                    <p className="mb-1 text-xs text-slate-500">
                      {label}
                      {!OPTIONAL_FIELDS.includes(field) && (
                        <span className="ml-0.5 text-rose-500">*</span>
                      )}
                      {OPTIONAL_FIELDS.includes(field) && enabled && (
                        <span className="ml-1 text-slate-400">선택</span>
                      )}
                      {!enabled && (
                        <span className="ml-1 text-slate-400">개업 후 데이터 없음</span>
                      )}
                      {isApprox(field) && <span className="ml-1 text-amber-600">계산된 값</span>}
                    </p>
                    {/* NumField와 같은 규칙: 숫자만 받고 천 단위로 끊어 보여준다.
                        (라벨 구조가 달라 NumField를 그대로 쓰지 못하는 자리다) */}
                    <NumericInput
                      value={form[field]}
                      onValueChange={(v) => set(field, v)}
                      grouped
                      disabled={!enabled}
                    />
                    {errors[field] && <ErrorText>{errors[field]}</ErrorText>}
                  </div>
                ))}
              </div>
              {isApprox("salesY1Won") && (
                <p className="mt-2 text-xs text-amber-700">
                  작년 매출은 앞에서 입력하신 연매출로 채웠습니다 — 정확한 값으로 고쳐 주세요.
                  재작년·3년 전을 넣으실 때는{" "}
                  <strong>같은 값을 세 칸에 복사하지 마세요.</strong> 변동성이 0으로 계산되어
                  실제보다 안정적으로 보입니다.
                </p>
              )}
            </div>
          </div>
        </Card>

        {/* 과거 이력 */}
        <Card title="과거 정책자금 이력">
          {/* 현재 모델 서버 입력 스키마에 없다 — 수집만 하고 보내지 않는다 */}
          <p className="mb-3 text-xs leading-relaxed text-slate-500">
            <strong>현재 모형은 이 항목을 사용하지 않습니다</strong> — 나중에 반영될 수 있어
            미리 받아 둡니다. 비워 두셔도 심사는 진행됩니다.
          </p>
          <div data-field="priorFundHistory">
            <UiSelect
              value={form.priorFundHistory}
              onChange={(e) => set("priorFundHistory", e.target.value)}
              className="sm:w-1/2"
            >
              <option value="">선택 안 함</option>
              <option value="none">받은 적 없음</option>
              <option value="onTime">성실히 상환함</option>
              <option value="delinquent">연체한 적 있음</option>
            </UiSelect>
            <p className="mt-1 text-xs text-slate-400">
              성실상환 이력은 <strong>위험을 낮추는</strong> 요인으로 반영됩니다.
            </p>
            {errors.priorFundHistory && <ErrorText>{errors.priorFundHistory}</ErrorText>}
          </div>
        </Card>
      </div>

      {submitted && Object.keys(errors).length > 0 && (
        <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {Object.keys(errors).length}개 항목을 확인해 주세요.
        </p>
      )}
      {submitError && !modalOpen && (
        <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {submitError}
        </p>
      )}

      <UiButton onClick={handleReview} disabled={!ranges} fullWidth size="lg" className="mt-6">
        입력 확인하고 심사 받기
      </UiButton>
      <p className="mt-2 text-center text-xs text-slate-400">
        접수한 조건은 서버에 저장됩니다. 이름·연락처 등 개인정보는 받지 않습니다.
      </p>

      <ConfirmScoringModal
        open={modalOpen}
        submitting={submitting}
        error={submitError}
        missingFactors={missingFactors}
        onConfirm={handleConfirm}
        onCancel={() => setModalOpen(false)}
      />
    </div>
  );
}

function Card({
  title,
  required = false,
  children,
}: {
  title: string;
  /** 카드 안의 개별 항목이 아니라 **카드 전체**가 하나의 필수 조건일 때(예: CB·SOHO 중 하나) */
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="mb-4 text-xl font-bold text-brand-700">
        {title} {required && <span className="text-rose-500">*</span>}
      </h2>
      {children}
    </section>
  );
}

function Label({ field, approx = false }: { field: ApplyField; approx?: boolean }) {
  const optional = OPTIONAL_FIELDS.includes(field);
  return (
    <label className="mb-1 block text-sm font-medium text-slate-700">
      {APPLY_LABEL[field]}{" "}
      {optional ? (
        <span className="text-xs font-normal text-slate-400">선택</span>
      ) : (
        <span className="text-rose-500">*</span>
      )}
      {approx && <span className="ml-1 text-xs font-normal text-amber-600">계산된 값</span>}
    </label>
  );
}

/**
 * 숫자 입력 칸(신용평점·근로자수·금액·매출). 7개 칸이 전부 여기를 지난다.
 *
 * 두 가지를 `NumericInput`이 보장한다:
 *  1. **숫자만 들어간다.** `inputMode="numeric"`은 모바일 키패드 힌트일 뿐이라 PC에서는
 *     한글도 그대로 들어갔다. 입력 시점에 숫자가 아닌 문자를 걷어낸다 —
 *     "자유 텍스트 입력란은 두지 않는다"(설계 §1.1-1)를 실제로 지키게 된다.
 *  2. **금액은 천 단위로 끊어 보여준다**(`grouped`). 상태에는 콤마 없는 숫자만 담으므로
 *     기존 검증·전송 경로는 그대로다(파서도 콤마를 걷어내도록 함께 고쳤다).
 *     캐럿 보존은 `NumericInput`이 처리한다 — 그게 없으면 중간 편집 때 커서가 끝으로 튄다.
 *
 * 신용평점(3~4자리)·근로자수에는 `grouped`를 주지 않는다 — 콤마 실익이 없다.
 */
function NumField({
  field,
  value,
  onChange,
  error,
  unit,
  hint,
  approx = false,
  grouped = false,
}: {
  field: ApplyField;
  value: string;
  onChange: (f: ApplyField, v: string) => void;
  error?: string;
  unit: string;
  hint?: string;
  approx?: boolean;
  /** 천 단위 콤마 표시 — 금액·매출처럼 자릿수가 큰 칸에만 */
  grouped?: boolean;
}) {
  return (
    <div data-field={field}>
      <Label field={field} approx={approx} />
      <div className="flex items-center gap-2">
        <NumericInput
          value={value}
          onValueChange={(v) => onChange(field, v)}
          grouped={grouped}
          className="min-w-0 flex-1"
        />
        <span className="shrink-0 text-sm text-slate-500">{unit}</span>
      </div>
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
      {error && <ErrorText>{error}</ErrorText>}
    </div>
  );
}

/** 앞에서 고른 값이라 여기서 바꾸지 않는다 — 바꾸려면 조건 입력으로 돌아가야 한다 */
function ReadonlyField({
  field,
  value,
  note,
}: {
  field: ApplyField;
  value: string;
  note: string;
}) {
  return (
    <div data-field={field}>
      <Label field={field} />
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
        {value || "-"}
      </div>
      <p className="mt-1 text-xs text-slate-400">{note}</p>
    </div>
  );
}

function ErrorText({ children }: { children: React.ReactNode }) {
  return <p className="mt-1 text-xs font-medium text-rose-600">{children}</p>;
}
