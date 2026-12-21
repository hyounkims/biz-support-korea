/**
 * 신규 신청 건 상세 — 체험 화면에서 접수된 건(new_applications, L2).
 *
 * **핵심 원칙: 모델 결과 유무와 입력값 표시를 분리한다.**
 * 예전에는 status가 pending이면 스피너만 띄우고 early return 했는데, 그러면 사용자가
 * 실제로 제출한 조건(업종·업력·연매출·희망금액)을 담당자가 전혀 볼 수 없었다.
 * 모델 서버가 미연결이면 모든 건이 pending이라 사실상 입력값이 항상 가려졌다.
 * 모델 결과는 부가 정보이므로, 그게 없다는 이유로 사용자 제출 정보까지 가리지 않는다.
 */
import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  DECISION_LABEL,
  getApplicationRow,
  getQueuePosition,
  saveDecision,
  type ApplicationRow,
  type StaffDecision,
} from "../adapters/applications";
import { DECISION_STYLE, REVIEW_TRACK_STYLE } from "../domain/constants";
import { composeTrackNotice, trackNoticeText } from "../domain/notice";
import { contributionsAsReasons, defaultedFactors } from "../domain/pipeline";
import type { RiskBandShare } from "../domain/stats";
import { staticStatsAdapter } from "../adapters/stats";
import { ageBandLabel, amountBandLabel, salesBandLabel } from "../domain/bands";
import { formatManwon, formatYears } from "../lib/format";
import ReasonBars from "../components/ReasonBars";
import RiskSpectrum from "../components/RiskSpectrum";
import RiskThresholdBar from "../components/RiskThresholdBar";
import CounterfactualCard from "../components/CounterfactualCard";
import TrackBadge from "../components/TrackBadge";
import ModelModeBadge from "../components/ModelModeBadge";
import BaselineComparison from "../components/BaselineComparison";
import { getLang, pick } from "../i18n/lang";
import { tr } from "../i18n/glossary";
import { staffDetailDict } from "../i18n/dict/staffDetail";
import { surnameOnly } from "../lib/mask";
import { matchQueryOf, matchQueryWithOverrides } from "../domain/query";
import { bizAgeYearsFromOpenedYm, wonToManwon } from "../domain/applyForm";
import { getDetailMatch } from "../adapters/detailStats";
import type { DetailMatchResult } from "../domain/types";

/**
 * 입력 조건 표시 — 신청자가 실제 수치를 넣었으면 그 값을, 구간만 골랐으면 구간 라벨을 보여준다.
 * 담당자가 "이 사람이 정확한 수치를 제출했는지"를 구분할 수 있어야 하므로 둘을 섞지 않는다.
 */
function inputValueLabel(
  exact: number | undefined,
  band: string | undefined,
  bandLabelOf: (k: string) => string,
  format: (v: number) => string,
): string {
  if (exact != null) return format(exact);
  return band ? pick(staffDetailDict).bandOnly(bandLabelOf(band)) : "-";
}

export default function StaffNewApplicationDetail() {
  const t = pick(staffDetailDict);
  const { lookupId } = useParams<{ lookupId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [row, setRow] = useState<ApplicationRow | null>(null);
  const [loading, setLoading] = useState(true);
  /**
   * 담당자가 **직접 고친** 안내문만 담는다. `null`이면 아직 편집하지 않은 상태이고
   * 화면은 조립 문장(`composedNotice`)을 보여준다.
   *
   * 처음부터 문자열로 채우지 않는 이유: 조립 문장은 `stats.json`의 부실률을 쓰는데 그
   * 통계가 결과보다 늦게 도착할 수 있다. 상태에 한 번 굳혀 두면 늦게 온 수치가 반영되지
   * 않고, 편집 여부도 구분할 수 없다.
   */
  const [notice, setNotice] = useState<string | null>(null);
  const [match, setMatch] = useState<DetailMatchResult | null>(null);
  const [saving, setSaving] = useState<StaffDecision | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [bands, setBands] = useState<RiskBandShare[] | null>(null);

  useEffect(() => {
    staticStatsAdapter
      .getStats()
      .then((st) => setBands(st.riskBands))
      .catch(() => setBands(null));
  }, []);

  useEffect(() => {
    if (!lookupId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let translationDeadline: number | null = null;

    async function poll() {
      const r = await getApplicationRow(lookupId!);
      if (cancelled) return;
      setRow(r);
      setLoading(false);
      /*
        신청자 입력값으로 과거 사례 대비 위치를 계산한다 — 심사 결과가 없어도 가능하다.
        수치를 안 넣고 구간만 골랐으면 구간 대표값으로 비교한다 — **신청자 본인이 고른 구간**이라
        대표값을 쓰는 것이 정당하다(화면에 "구간 대표값으로 비교"로 표기된다).

        다만 `/apply`에서 확정한 실제 원금·매출·개업일자가 있으면 그 값을 우선한다 —
        `matchQueryOf`가 그대로 옮기는 1단계 근사값(amountManwon 등)은 `/apply` 흐름에서는
        아예 비어 있는 경우가 대부분이라(Result.tsx의 같은 보정 참조), 그대로 두면 "희망금액
        구간만 선택"이었던 1단계 대표값(예: 1,000만원)이 실제 접수 원금(예: 1억원)인 것처럼
        비교 막대에 뜬다.
      */
      if (r?.inputQuery) {
        const q = matchQueryOf(r.inputQuery);
        if (q) {
          const overridden = matchQueryWithOverrides(q, {
            bizAgeYears: r.inputQuery.openedYm
              ? bizAgeYearsFromOpenedYm(r.inputQuery.openedYm)
              : null,
            salesManwon: r.inputQuery.salesY1Manwon ?? null,
            amountManwon: wonToManwon(r.inputQuery.principalWon ?? null),
          });
          getDetailMatch(overridden).then(setMatch);
        }
      }
      if (r?.status === "pending") {
        timer = setTimeout(poll, 3000);
      } else if (r?.translationPending && getLang() === "en") {
        // 번역 대기 중에는 3초마다, 최대 2분까지만 다시 읽는다
        translationDeadline ??= Date.now() + 120_000;
        if (Date.now() < translationDeadline) timer = setTimeout(poll, 3000);
      }
    }
    poll();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [lookupId]);

  /**
   * 검토 리스트로 복귀 — **뒤로가기**를 쓴다.
   *
   * `navigate("/staff")`(PUSH)로 새로 밀면 리스트가 맨 위에서 열려, 긴 표의 아래쪽 건을
   * 처리하고 돌아온 담당자가 다음 건을 찾으러 매번 다시 내려가야 한다. 뒤로가기는
   * 브라우저가 보던 행 위치를 복원해 주고, `AppShell`의 스크롤 리셋도 POP은 건너뛴다.
   *
   * 조회번호 링크 등으로 상세에 곧장 들어와 되돌아갈 이력이 없으면(`location.key`가
   * `"default"`) 리스트로 새로 이동한다.
   */
  function backToList() {
    if (location.key === "default") navigate("/staff");
    else navigate(-1);
  }

  /**
   * 담당자 결정 저장. 저장이 성공하면 로컬 행도 즉시 갱신해 화면이 바로 바뀌게 한다
   * (다시 조회하지 않아도 되고, 실패 시에는 아무것도 바꾸지 않아 상태가 어긋나지 않는다).
   */
  async function handleDecide(decision: StaffDecision) {
    if (!row) return;
    setSaving(decision);
    setSaveError(null);
    const res = await saveDecision(row.lookupId, decision);
    setSaving(null);
    if (res.ok) {
      setRow({ ...row, decision });
      /*
        편집본을 조립 문장으로 되돌린다. 안 되돌리면 배지가 "승인 확정"으로 바뀐 뒤에도
        담당자가 고친 텍스트가 그대로 남아 "결정과 함께 저장됐다"고 읽힌다 — 실제로는
        안내문을 담을 컬럼 자체가 없다(saveDecision은 decision 하나만 쓴다).
      */
      setNotice(null);
    } else setSaveError(res.message ?? t.saveFailed);
  }

  if (loading) return <Center>{t.loading}</Center>;
  if (!row)
    return (
      <Center>
        {t.notFound}{" "}
        <button onClick={() => navigate("/staff")} className="underline">
          {t.backToListLink}
        </button>
      </Center>
    );
  // pending·error에서도 화면 골격을 그린다 (위 주석의 원칙).
  const c = row.result;
  const input = row.inputQuery;
  const createdAt = row.createdAt;
  const v = c ? REVIEW_TRACK_STYLE[c.verdict] : null;
  // 결과 영역 안에서만 쓰이는 값 — 결과가 없으면 렌더되지 않으므로 0으로 둔다.
  // 기준선은 과거 사례에만 있다 — 모델 서버 결과에는 없으므로 그 카드를 숨긴다.
  const hasThreshold = c?.thresholdPct != null;
  const diffPp = c && c.thresholdPct != null ? c.pdPct - c.thresholdPct : 0;
  const overLine = diffPp > 0;
  // 편집 전 안내문. 매 렌더 재계산이라 통계가 늦게 와도 값이 반영된다.
  const composedNotice = c ? trackNoticeText(composeTrackNotice(c, bands)) : "";
  /*
    입력되지 않아 기본값으로 계산된 요인. 담당자에게는 두 가지 의미가 있다:
      ① 이 예측이 얕다는 경고 — 온전한 예측으로 오인하면 안 된다
      ② **무엇을 서류로 확인해야 하는지**의 목록
  */
  const defaulted = defaultedFactors(input);
  /*
    기여도 막대 데이터. 8요인 전체(과거 사례)가 있으면 그걸, 없으면 모형이 준 상위 요인
    (실서버의 shap_top3)을 쓴다. 빈 배열일 수 있으므로 렌더 전에 길이를 본다 —
    호출부에서 가드하는 이유는 ReasonBars가 신청자·담당자 양쪽에서 쓰여
    컴포넌트 안에서 처리하면 화면별 문구를 못 바꾸기 때문이다.
  */
  const bars = c ? (c.contributions ? contributionsAsReasons(c.contributions) : c.reasons) : [];

  return (
    <div className="mx-auto max-w-3xl px-4 pb-6">
      {/*
        상단바를 고정한다 — 상세가 길어서 아래에서 리스트로 돌아갈 방법이 안 보였다.
        `top-10`은 ExperienceBadge(2.5rem) 아래, `z-10`은 그보다 낮게 — 공공성 고지를
        덮지 않는다(설계 §1.1-4). 인쇄물에서는 흐름에 되돌린다.
      */}
      <header className="sticky top-10 z-10 -mx-4 mb-4 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/95 px-4 py-3 backdrop-blur print:static print:bg-transparent">
        <button
          onClick={backToList}
          className="text-sm text-slate-400 hover:text-slate-600"
        >
          {t.backBtn}
        </button>
        <h1 className="ml-1 text-lg font-bold text-slate-900">{t.title}</h1>
        <span className="font-mono text-xs text-slate-400">{row.lookupId}</span>
        <span className="ml-auto">
          {row.decision ? (
            /* 결정 배지 색은 공유 상수로 — 예전엔 화면마다 팔레트가 갈라져 있었고,
               여기 있던 -100/-700 톤은 REVIEW_TRACK_STYLE.badge와 토큰이 겹쳐
               "결정은 트랙이 아니다"가 색으로 흐려졌다 */
            <span
              className={`rounded-full px-3 py-1 text-sm font-bold ${DECISION_STYLE[row.decision].badge}`}
            >
              {DECISION_LABEL[row.decision]}
            </span>
          ) : c ? (
            <TrackBadge verdict={c.verdict} mode="new" showHint />
          ) : (
            <span
              className={`rounded-full px-3 py-1 text-sm font-bold ${
                row.status === "error"
                  ? "bg-rose-100 text-rose-700"
                  : "bg-amber-100 text-amber-700"
              }`}
            >
              {row.status === "error" ? t.statusError : t.statusPending}
            </span>
          )}
        </span>
      </header>

      <div className="mb-3">
        <ModelModeBadge variant="staff" />
      </div>

      <p className="mb-3 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
        {t.intro(createdAt ? new Date(createdAt).toLocaleString(t.locale) : "-")}
      </p>

      {/*
        서버가 준 위험 구간을 심사 트랙으로 확정하지 못한 경우.
        임의로 신속/정밀에 배정하지 않고 경계 구간(일반심사)에 두었다는 사실을 밝힌다 —
        틀린 트랙을 배정하는 것보다 "확정하지 못했다"가 정직하다.
      */}
      {row.unknownBand && (
        <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
          <strong>{t.unknownBandStrong}</strong>
          {t.unknownBandPre}
          <span className="font-mono">{tr(row.unknownBand)}</span>
          {t.unknownBandPost}
        </p>
      )}

      {/*
        소재지 폴백 재제출 — 신청자 화면에는 "범위를 전체로 넓혔다"고만 안내하지만,
        담당자는 실제로 어떤 소재지로 재조회했는지 알아야 결과를 해석할 수 있다.
      */}
      {row.regionFallbackApplied && (
        <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
          <strong>{t.fbStrong(tr(input?.region ?? "-"))}</strong>
          {t.fbBody(
            tr(row.fallbackRegion ?? t.fallbackRegionDefault),
            tr(input?.region ?? "-"),
          )}
        </p>
      )}

      {/*
        신청자 입력 조건 — 심사 상태와 무관하게 항상 보여준다.
        모델 결과가 없어도 담당자가 건을 식별하고 판단을 시작할 수 있어야 한다.
      */}
      {input && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-800">
            {t.inputTitle}{" "}
            <span className="font-normal text-slate-400">{t.inputSubtitle}</span>
          </h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
            <Field label={t.fIndustryDetail} value={tr(input.industryName ?? input.industryKey ?? "-")} />
            <Field label={t.fRegion} value={tr(input.region ?? "-")} />
            <Field label={t.fFund} value={tr(input.fundType ?? "-")} />
            <Field
              label={t.fAge}
              value={inputValueLabel(
                input.bizAgeYears,
                input.bizAgeBand,
                ageBandLabel,
                formatYears,
              )}
            />
            <Field
              label={t.fSales}
              value={inputValueLabel(
                input.salesManwon,
                input.salesBand,
                salesBandLabel,
                formatManwon,
              )}
            />
            <Field
              label={t.fWish}
              value={inputValueLabel(
                input.amountManwon,
                input.amountBand,
                amountBandLabel,
                formatManwon,
              )}
            />
          </dl>
        </section>
      )}

      {/* 과거 실행 사례 대비 이 건 — 심사 결과 유무와 무관하게 입력값만으로 계산된다 */}
      {match && <BaselineComparison match={match} variant="staff" />}

      {/* 결과 영역 — 모델 계산이 끝나야 채워진다 */}
      {!c || !v ? (
        <ScoringStatusCard row={row} />
      ) : (
      <>
      {row.translationPending && getLang() === "en" && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {t.translationPending}
        </p>
      )}
      {/* 신청정보 요약 (모델 결과 기준) */}
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded-2xl border border-slate-200 bg-white p-5 text-sm sm:grid-cols-3">
        <Field label={t.fApplicant} value={surnameOnly(c.maskedName)} />
        <Field label={t.fIndustry} value={tr(c.industryName)} />
        <Field label={t.fRegion} value={tr(c.region)} />
        <Field label={t.fFund} value={tr(c.fundType)} />
        <Field label={t.fAppliedDate} value={c.appliedDate} />
        <Field label={t.fAmount} value={t.amountManwon(c.amountManwon.toLocaleString())} />
      </dl>

      {/* 2열: PD 카드 | 사유 카드 */}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="mb-2 text-sm font-semibold text-slate-800">
            {t.riskTitle}
          </h2>
          <div className="flex items-baseline gap-2">
            <span className={`text-3xl font-bold tabular-nums ${v.text}`}>
              {c.pdPct.toFixed(2)}%
            </span>
            {/* 등급은 과거 사례에만 있다 — 모델 서버는 대신 백분위를 준다 */}
            {c.grade ? (
              <span className="rounded bg-slate-100 px-2 py-0.5 text-sm font-semibold text-slate-600">
                {t.grade(c.grade)}
              </span>
            ) : (
              c.riskPercentile != null && (
                <span className="rounded bg-slate-100 px-2 py-0.5 text-sm font-semibold text-slate-600">
                  {t.topPercent(c.riskPercentile.toFixed(1))}
                </span>
              )
            )}
          </div>
          {/*
            등급 스펙트럼은 등급·기준선이 둘 다 있을 때만 그린다. 없는 값을 파생해 그리면
            근거 없는 등급이 된다 — 등급 경계는 `client_results`의 PD 분위수로 정해진 것이라
            다른 모형의 출력에 갖다 붙일 수 없다.
          */}
          {c.grade && c.thresholdPct != null && (
            <div className="mt-4">
              <RiskSpectrum grade={c.grade} pdPct={c.pdPct} thresholdPct={c.thresholdPct} />
            </div>
          )}
          {!c.grade && c.cautionThresholdPct != null && c.riskThresholdPct != null && (
            <div className="mt-4">
              <RiskThresholdBar
                pdPct={c.pdPct}
                cautionThresholdPct={c.cautionThresholdPct}
                riskThresholdPct={c.riskThresholdPct}
              />
            </div>
          )}
          {/*
            **기준선을 트랙 배정의 원인으로 쓰지 않는다.** 허용 기준선(17.7%)은 트랙 경계가
            아니라 두 컷의 평균이라(serving_table2.py:129-132), 일반심사 4,479건 중
            1,388건(31.0%)은 기준선을 넘는데도 그 트랙이다. 예전 문구
            "기준선 대비 N%p 초과/이내**로** 〈라벨〉으로 분류되었습니다"는 거짓 인과였다
            (설계 §9.3 ⑬). 두 사실을 나란히 놓고 인과로 잇지 않는다.
          */}
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            {hasThreshold && c.thresholdPct != null && (
              <>
                {t.thresholdPre(c.thresholdPct.toFixed(1))}
                <strong className={overLine ? "text-rose-600" : "text-emerald-600"}>
                  {Math.abs(diffPp).toFixed(2)}%p {overLine ? t.over : t.within}
                </strong>
                {t.thresholdPost}
              </>
            )}
            {t.trackPre}<strong>{v.track}</strong>{t.trackPost}
          </p>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-800">
            {t.contribTitle}
            {/*
              무엇을 보고 있는지 배지로 밝힌다 — 예전에는 8요인일 때만 라벨이 붙고 Top3일
              때는 아무 표시가 없어 "설명이 있을 때와 없을 때"가 왜 갈리는지 화면에서
              읽히지 않았다. 두 경우 모두 이름을 붙인다.
            */}
            {c.contributions ? (
              <span className="ml-1 font-normal text-slate-400">{t.allFactors}</span>
            ) : (
              bars.length > 0 && (
                <span className="ml-1 font-normal text-slate-400">
                  {t.topN(bars.length)}
                </span>
              )
            )}
          </h2>
          {defaulted.length > 0 && (
            <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
              {t.defPre}<strong>{defaulted.map((f) => tr(f)).join(" · ")}</strong>{t.defMid}
              <strong>{t.defStrong}</strong>
            </p>
          )}
          {/*
            담당자에게는 Top3가 아니라 **8개 전체**를 보여준다. 상쇄 관계("연체 이력이
            있지만 성실상환도 있어 상쇄 중")를 보려면 잘린 목록으로는 부족하다.
            8요인 기여도가 없는 결과(실서버 응답 — 서버 피처 집합이 달라 채울 수 없다)는
            모형이 준 상위 요인(shap_top3)으로 폴백한다.
            둘 다 없으면 빈 막대 대신 이유를 적는다 — 예전에는 조용히 빈 카드가 됐다.
          */}
          {bars.length > 0 ? (
            <>
              <ReasonBars reasons={bars} bidirectional unit={t.unit} />
              <p className="mt-3 text-xs leading-relaxed text-slate-400">
                {c.contributions ? (
                  <>
                    {t.zeroPre}<strong>{t.zeroStrong}</strong>{t.zeroPost}
                  </>
                ) : (
                  <>
                    {t.partialPre}<strong>{t.partialStrong}</strong>.
                    <strong>{t.pointStrong}</strong>{t.pointPost}
                  </>
                )}
              </p>
            </>
          ) : (
            <p className="text-xs leading-relaxed text-slate-500">
              {t.noContrib}
            </p>
          )}
        </section>
      </div>

      <CounterfactualCard counterfactual={c.counterfactual} variant="staff" />

      {/*
        안내문 카드 — 초기값은 **웹이 조립한 트랙 안내문**이다.
        모델 원문("이번 심사에서는 지원이 어렵습니다")을 미리 채우면 담당자가 서류를 보기도
        전에 결론을 밀어 준다. 원문은 참고로 아래에 접어 둔다(설계 §9.3 ⑫).
      */}
      <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-2 text-sm font-semibold text-slate-800">
          {t.noticeTitle}{" "}
          <span className="font-normal text-slate-400">{t.noticeSub}</span>
          <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800">
            {t.notSaved}
          </span>
        </h2>
        {/*
          이 고지는 원래 textarea **아래**에 회색 xs로 있었는데 사실상 안 읽혀서
          "승인하면 저장되나요?"라는 질문이 나왔다. 입력 전에 보이도록 위로 올리고
          질문에 직접 답하는 문장으로 바꾼다. 이건 조작 설명이 아니라 오해를 막는
          고지라 툴팁으로 접지 않는다.
        */}
        <p className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
          {t.previewPre}<strong>{t.previewStrong1}</strong>{t.previewMid}
          <strong>{t.previewStrong2}</strong>{t.previewPost}
        </p>
        <textarea
          value={notice ?? composedNotice}
          onChange={(e) => setNotice(e.target.value)}
          rows={7}
          className="w-full resize-y rounded-lg border border-slate-300 p-3 text-sm focus:border-slate-500 focus:outline-none"
        />
        {/*
          모형이 만든 자연어 원문. **신청자 화면에는 내보내지 않는다**(설계 §9.3 ⑫) —
          승인·거절을 단정하는 표현이 들어 있어 트랙 라벨 교정이 무력해진다.
          옛 형식은 `noticeText` 한 덩어리였고, 실제 서버는 message·explanation·disclaimer로
          나뉘어 온다(`providerText`). 둘 다 있으면 있는 것만 보여준다.
        */}
        {(c.noticeText || row.providerText) && (
          <details className="mt-3">
            <summary className="cursor-pointer text-xs text-slate-400 hover:text-slate-600">
              {t.rawSummary}
            </summary>
            <div className="mt-2 space-y-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">
              {c.noticeText && <p>{c.noticeText}</p>}
              {row.providerText?.message && (
                <p>
                  <span className="font-medium text-slate-400">message </span>
                  {row.providerText.message}
                </p>
              )}
              {row.providerText?.explanation && (
                <p>
                  <span className="font-medium text-slate-400">explanation </span>
                  {row.providerText.explanation}
                </p>
              )}
              {row.providerText?.disclaimer && (
                <p>
                  <span className="font-medium text-slate-400">disclaimer </span>
                  {row.providerText.disclaimer}
                </p>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {t.rawNote}
            </p>
          </details>
        )}
      </section>
      </>
      )}

      {/* 담당자 결정 */}
      <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-800">{t.decisionTitle}</h2>
        {row.decision ? (
          <p className="mt-2 text-sm text-slate-700">
            {t.decPre}<strong>{DECISION_LABEL[row.decision]}</strong>{t.decPost}
          </p>
        ) : (
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            {t.decHint}
            {!c && t.decHintNoResult}
          </p>
        )}

        {saveError && (
          <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {saveError}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {/* "결과 설명서"만으로는 인쇄 버튼인 줄 모른다는 피드백. 신청자 화면(Result.tsx)은
              이미 "인쇄/저장 →"이라 이쪽만 비대칭이었다. 이름 자체는 설계상 액션명이라 유지 */}
          <GhostBtn onClick={() => window.print()}>{t.printBtn}</GhostBtn>
          <div className="ml-auto flex flex-wrap gap-2">
            {(
              [
                ["held", "bg-slate-500 hover:bg-slate-600"],
                ["rejected", "bg-rose-600 hover:bg-rose-700"],
                ["approved", "bg-emerald-600 hover:bg-emerald-700"],
              ] as [StaffDecision, string][]
            ).map(([d, cls]) => (
              <ActionBtn
                key={d}
                className={cls}
                disabled={saving != null || row.decision === d}
                onClick={() => handleDecide(d)}
              >
                {saving === d ? t.saving : DECISION_LABEL[d]}
              </ActionBtn>
            ))}
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-400">
          {t.decisionFooter}
        </p>
      </section>
    </div>
  );
}

/** 이 시간을 넘기면 대기 순번이 무의미해진다 (Result.tsx와 같은 기준) */
const SLOW_WAIT_MINUTES = 5;

/**
 * 결과가 오기 전 상태 카드. 담당자에게도 대기 순번과 경과 시간을 보여준다 —
 * "왜 아직 안 나오는지"를 담당자가 신청자에게 설명할 수 있어야 하므로
 * 신청자 화면과 같은 정보를 쓴다(getQueuePosition 재사용).
 */
function ScoringStatusCard({ row }: { row: ApplicationRow }) {
  const t = pick(staffDetailDict);
  const [queuePosition, setQueuePosition] = useState<number | null>(null);

  useEffect(() => {
    if (row.status !== "pending") return;
    let cancelled = false;
    getQueuePosition(row.createdAt).then((p) => {
      if (!cancelled) setQueuePosition(p);
    });
    return () => {
      cancelled = true;
    };
  }, [row.status, row.createdAt]);

  if (row.status === "error") {
    return (
      <section className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
        <h2 className="font-semibold">{t.errorTitle}</h2>
        <p className="mt-1 leading-relaxed">
          {row.errorMessage ?? t.errorNoReason}
        </p>
        <p className="mt-2 text-xs text-rose-600">
          {t.errorFoot}
        </p>
      </section>
    );
  }

  const elapsedMin = Math.floor((Date.now() - new Date(row.createdAt).getTime()) / 60_000);
  // 오래 걸린 건은 대기 순번이 의미를 잃는다(접수 시점 기준값이라 지금 상태를 말해주지 않음).
  // 그럴 때 "대기 1번째 · 경과 456분"을 함께 보여주면 모순처럼 읽히므로 순번을 감춘다.
  const stalled = elapsedMin >= SLOW_WAIT_MINUTES;

  return (
    <section className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" />
        <span className="text-sm font-semibold text-slate-700">{t.waiting}</span>
        {!stalled && queuePosition != null && (
          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700">
            {t.queue(queuePosition)}
          </span>
        )}
        <span className="text-xs tabular-nums text-slate-500">
          {t.elapsed(elapsedMin)}
        </span>
      </div>
      {stalled && (
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-700">
          {t.slow}
        </p>
      )}
      <p className="mt-2 text-xs leading-relaxed text-slate-500">
        {t.waitPre}<strong>{t.waitStrong}</strong>{t.waitPost}
      </p>
    </section>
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

function ActionBtn({
  children,
  className,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  className: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`rounded-lg px-5 py-2.5 font-semibold text-white transition disabled:cursor-not-allowed disabled:bg-slate-300 ${className}`}
    >
      {children}
    </button>
  );
}

function GhostBtn({
  children,
  onClick,
}: {
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
    >
      {children}
    </button>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[50vh] items-center justify-center text-slate-500">
      {children}
    </div>
  );
}
