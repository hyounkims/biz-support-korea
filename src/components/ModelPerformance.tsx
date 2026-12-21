/**
 * 모형 성능 — 담당자 모니터링 통계와 신청자 결과 화면의 "모형 성능" 탭이 **공유한다**.
 *
 * `StaffStats.tsx`에서 추출했다. 신청자에게도 보여주는 이유: 모형이 과거에 얼마나 맞았는지를
 * 직접 확인할 수 있어야 "참고 자료"라는 말이 검증 가능해진다(설계 §1의 설명가능성 축).
 * 두 화면이 같은 컴포넌트를 쓰므로 수치가 갈라질 수 없다.
 *
 * 대상은 `client_results` 42,655건이고 **전부 승인·실행된 과거 이력**이다.
 * 따라서 "판정 분포"라는 것이 존재하지 않는다 — 말할 수 있는 것은 실행 후 결말(부실률)이고,
 * 트랙 라벨에는 **"지금 기준" 시제 단서**를 붙인다(설계 §9.3 ⑨).
 *
 * 성능 근거는 두 가지: ① 트랙별 실제 부실률 격차(판별력) ② 등급별 예측·실측 일치도.
 * 70% 목표는 신속심사 비중으로 읽고, policyCutRate는 참고로만 병기한다(§9.3 ⑩).
 */
import type { Stats } from "../domain/stats";
import type { Verdict } from "../domain/types";
import { InfoTip } from "./ui/Tooltip";
import { pick } from "../i18n/lang";
import { staffDict } from "../i18n/dict/staff";
import {
  GRADE_COLOR,
  pastTrackQualifier,
  REVIEW_TRACK_STYLE,
} from "../domain/constants";

/** 트랙 비중은 riskBands에서 읽는다 — 역산·하드코딩하지 않는다(설계 §9.3 ⑥) */
function trackPct(s: Stats, verdict: Verdict): string {
  const b = s.riskBands.find((x) => x.verdict === verdict);
  return b ? `${b.pct}%` : "–";
}

export default function ModelPerformance({
  s,
  onExportCsv,
}: {
  s: Stats;
  /** CSV 내보내기 — 담당자 화면에만 준다(신청자에게는 필요 없다) */
  onExportCsv?: () => void;
}) {
  const t = pick(staffDict);
  return (
        <div className="space-y-4">
          {/* KPI — 성능 자리에는 판별력을 둔다 */}
          <div className={`grid grid-cols-2 gap-3 ${onExportCsv ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
            <Kpi label={t.kpiTotal} value={s.total.toLocaleString()} />
            <Kpi
              label={t.kpiDefault}
              value={`${s.actualDefault.pct}%`}
              sub={t.kpiCases(s.actualDefault.count.toLocaleString())}
              tone="bad"
            />
            <Kpi
              label={t.kpiCapture}
              value={`${s.riskCapture.defaultSharePct}%`}
              sub={t.kpiCaptureSub(s.riskCapture.topBandPct)}
              tone="good"
            />
            {onExportCsv && (
              <div className="col-span-2 flex items-center justify-end sm:col-span-1">
                <button
                  onClick={onExportCsv}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  {t.exportStatsCsv}
                </button>
              </div>
            )}
          </div>

          {/* 월별 실측 부실률 추이 */}
          <Card title={t.trendTitle}>
            <TrendChart trend={s.trend} />
            <p className="mt-3 text-xs leading-relaxed text-slate-400">
              {t.trendNote1}
              <br />
              {t.trendNote2(
                TREND_MIN_COUNT,
                s.trend.length - s.trend.filter((x) => x.count >= TREND_MIN_COUNT).length,
              )}
            </p>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            {/*
              판정 분포가 아니라 트랙별 실제 부실률.
              42,655건은 전부 실행된 건이라 판정이 나뉜 적이 없고, 트랙은 사후 환산이다
              (설계 §9.3 ⑨).
            */}
            <Card title={t.trackCardTitle(pastTrackQualifier())}>
              <div className="space-y-3">
                {s.riskBands.map((b) => (
                  <div key={b.verdict} className="space-y-1">
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-700">
                        {REVIEW_TRACK_STYLE[b.verdict].track}
                        <span className="ml-1 text-xs text-slate-400">
                          {t.trackBarCount(b.count.toLocaleString(), b.pct)}
                        </span>
                      </span>
                      <span
                        className={`font-semibold tabular-nums ${REVIEW_TRACK_STYLE[b.verdict].text}`}
                      >
                        {t.trackBarDefault(b.defaultPct)}
                      </span>
                    </div>
                    {/* 막대는 부실률 기준 — 구간 비중이 아니라 위험도를 보여주는 게 목적이다 */}
                    <div className="h-2.5 w-full overflow-hidden rounded bg-slate-100">
                      <div
                        className={`h-full rounded ${REVIEW_TRACK_STYLE[b.verdict].badge.split(" ")[0]}`}
                        style={{ width: `${b.defaultPct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs leading-relaxed text-slate-400">
                {t.trackCardNote1} <strong>{t.trackCardNoteStrong1}</strong>
                {t.trackCardNote2} <strong>{t.trackCardNoteStrong2}</strong>
                {t.trackCardNote3}
              </p>
            </Card>

            {/* 등급 분포 */}
            <Card title={t.gradeTitle}>
              <GradeBars gradeDist={s.gradeDist} />
            </Card>
          </div>

          {/* calibration */}
          <Card title={t.calTitle}>
            <Calibration points={s.calibration} />
            {/* 차트 "읽는 법" 안내 — 고지가 아니라 조작·해석 설명이라 호버로 접는다.
                아래 제외 개월 수·정책 변수 문구는 고지라 접지 않는다(설계 §1.1-4) */}
            <p className="mt-3 text-xs text-slate-400">
              {t.calHelpLead}
              <InfoTip
                label={t.calHelpLabel}
                content={t.calHelpBody}
              />
            </p>
          </Card>

          {/* 정책 변수 — 성능 지표가 아니므로 KPI에서 내려 별도로 표기한다 */}
          <Card title={t.policyTitle}>
            <p className="text-sm tabular-nums text-slate-700">
              {t.fastShareLabel} <strong>{trackPct(s, "자동승인")}</strong>
              <span className="ml-1 text-xs font-normal text-slate-400">{t.fastTarget}</span>
              <span className="ml-2 text-xs font-normal text-slate-500">
                {t.fastFocus(trackPct(s, "자동거절"))}
              </span>
            </p>
            <p className="mt-1 text-xs tabular-nums text-slate-400">
              {t.policyRef(s.policyCutRate)}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              {t.policyNote1} <strong>{t.policyNoteStrong1}</strong>
              {t.policyNote2} <strong>{t.policyNoteStrong2}</strong>
              {t.policyNoteAnd}
              <strong>{t.policyNoteStrong3}</strong>
              {t.policyNoteEnd}
            </p>
          </Card>
        </div>
  );
}

/** 통계 CSV — 담당자 화면에서만 호출한다 */
export function buildStatsCsv(s: Stats): string {
  const t = pick(staffDict);
  const lines: string[] = [t.csvStatsHeader];
  lines.push(`${t.csvSummary},${t.csvTotal},${s.total}`);
    lines.push(`${t.csvSummary},${t.csvActualDefault},${s.actualDefault.count}(${s.actualDefault.pct}%)`);
    lines.push(`${t.csvSummary},${t.csvClosed},${s.closedBusiness.count}(${s.closedBusiness.pct}%)`);
    lines.push(
      `${t.csvSummary},${t.csvCapture},${s.riskCapture.defaultSharePct} ${t.csvCaptureTop(s.riskCapture.topBandPct)}`,
    );
    const fast = s.riskBands.find((b) => b.verdict === "자동승인");
    if (fast) lines.push(`${t.csvSummary},${t.csvFastShare},${fast.pct}`);
    lines.push(`${t.csvSummary},${t.csvOutsideShare},${s.policyCutRate}`);
    s.riskBands.forEach((b) =>
      lines.push(
        // CSV 헤더·행에도 "지금 기준"을 넣는다 — 발표 자료에 옮겨 갈 문자열이다
        `${t.csvTrackHeader(pastTrackQualifier())},${REVIEW_TRACK_STYLE[b.verdict].track},${t.csvTrackRow(b.count, b.pct, b.defaultPct)}`,
      ),
    );
    s.gradeDist.forEach((g) => lines.push(`${t.csvGradeDist},${g.grade},${g.count}`));
    s.calibration.forEach((c) =>
      lines.push(`calibration,${c.grade},${t.csvCalPred(c.predPd, c.actualPd)}`),
    );
    s.trend.forEach((x) => lines.push(`${t.csvTrend},${x.month},${x.defaultPct}%`));
    return lines.join("\r\n");
}

/* ---------- 차트 (경량 SVG/CSS, 외부 라이브러리 없음) ---------- */

/**
 * 월별 부실률 추이에는 **최소 표본 기준을 적용한다.**
 * 실행 건이 1건인 달이 여럿 있어 그대로 그리면 부실률이 0%/100%로 튀고,
 * "최근 부실률 100%"처럼 읽혀 오해를 부른다(실제로 1건 기준이다).
 * 데이터(stats.json)는 온전히 두고 화면에서만 걸러내며, **몇 개월을 제외했는지 밝힌다**
 * — 조용히 잘라내면 "전 기간을 보여준다"로 읽힌다.
 */
const TREND_MIN_COUNT = 50;

function TrendChart({ trend: allTrend }: { trend: Stats["trend"] }) {
  const tt = pick(staffDict);
  const trend = allTrend.filter((t) => t.count >= TREND_MIN_COUNT);
  const W = 720;
  const H = 200;
  const P = 28; // padding
  const n = trend.length;
  const xs = (i: number) => P + (i / Math.max(n - 1, 1)) * (W - 2 * P);
  // 부실률은 대부분 0~35% 구간이라 y축을 0~100으로 고정하면 변화가 눌려 보이지 않는다.
  const yMax = Math.max(10, Math.ceil(Math.max(...trend.map((t) => t.defaultPct), 0) / 10) * 10);
  const ys = (v: number) => H - P - (v / yMax) * (H - 2 * P);
  const points = trend.map((t, i) => `${xs(i)},${ys(t.defaultPct)}`).join(" ");
  // 전체 평균 부실률을 기준선으로 — "목표 70%"는 부실률과 무관한 지표였다.
  const avg = trend.length
    ? trend.reduce((a, t) => a + t.defaultPct * t.count, 0) /
      Math.max(trend.reduce((a, t) => a + t.count, 0), 1)
    : 0;
  const avgY = ys(avg);

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[560px]">
        {/* y축 격자 — yMax에 맞춰 4등분 */}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(yMax * f)).map((v) => (
          <g key={v}>
            <line x1={P} y1={ys(v)} x2={W - P} y2={ys(v)} stroke="#e2e8f0" />
            <text x={4} y={ys(v) + 4} fontSize="10" fill="#94a3b8">
              {v}
            </text>
          </g>
        ))}
        {/* 전체 평균 부실률 기준선 */}
        <line
          x1={P}
          y1={avgY}
          x2={W - P}
          y2={avgY}
          stroke="#0f172a"
          strokeDasharray="4 3"
        />
        <text x={W - P - 76} y={avgY - 4} fontSize="10" fill="#0f172a">
          {tt.trendAvg(avg.toFixed(1))}
        </text>
        {/* 추이선 — 부실률이므로 위로 갈수록 나쁘다 */}
        <polyline points={points} fill="none" stroke="#e11d48" strokeWidth="2" />
        {/*
          월별 포인트 — 지금까지 34개월을 polyline 하나로만 그려서 **어느 점이 몇 %인지
          알 방법이 없었다**(hover 대상 자체가 없었다). 점을 찍고 네이티브 `<title>`을 단다.

          **표본 수(count)를 반드시 함께 보여준다** — 없으면 hover한 한 점이 큰 표본처럼
          읽힌다. 표본 {TREND_MIN_COUNT}건 미만 달은 위에서 이미 걸러졌고, hover로도
          되살리지 않는다(설계 §9.3 ⑪ — 1건인 달이 부실률 100%로 그려진 사고).

          투명한 큰 원을 히트 영역으로 따로 깐다 — 보이는 점(r=2.5)만으로는 조준이 어렵다.
        */}
        {trend.map((t, i) => (
          <g key={t.month}>
            <circle cx={xs(i)} cy={ys(t.defaultPct)} r={2.5} fill="#e11d48" />
            <circle cx={xs(i)} cy={ys(t.defaultPct)} r={9} fill="transparent">
              <title>
                {tt.trendPointTitle(t.month, t.defaultPct, t.count.toLocaleString())}
              </title>
            </circle>
          </g>
        ))}
        {/* 시작/끝 라벨 */}
        <text x={P} y={H - 6} fontSize="10" fill="#94a3b8">
          {trend[0]?.month}
        </text>
        <text x={W - P} y={H - 6} fontSize="10" fill="#94a3b8" textAnchor="end">
          {trend[n - 1]?.month}
        </text>
      </svg>
    </div>
  );
}

function GradeBars({ gradeDist }: { gradeDist: Stats["gradeDist"] }) {
  const max = Math.max(...gradeDist.map((g) => g.count), 1);
  return (
    <div>
      {/* 막대 영역 — 열마다 h-full 로 확정 높이 체인 유지 (%높이 계산용) */}
      <div className="flex h-40 items-end gap-3">
        {gradeDist.map((g) => (
          <div
            key={g.grade}
            className="flex h-full flex-1 flex-col justify-end items-center gap-1"
          >
            <span className="text-[11px] tabular-nums text-slate-500">
              {g.count.toLocaleString()}
            </span>
            <div
              className={`w-full rounded-t ${GRADE_COLOR[g.grade]}`}
              style={{ height: `${(g.count / max) * 85}%` }}
            />
          </div>
        ))}
      </div>
      {/* 축 라벨 */}
      <div className="mt-1 flex gap-3">
        {gradeDist.map((g) => (
          <div
            key={g.grade}
            className="flex-1 text-center text-xs font-medium text-slate-600"
          >
            {g.grade}
          </div>
        ))}
      </div>
    </div>
  );
}

function Calibration({ points }: { points: Stats["calibration"] }) {
  const t = pick(staffDict);
  const max = Math.max(...points.flatMap((p) => [p.predPd, p.actualPd]), 1);
  return (
    <div>
      <div className="flex h-48 items-end gap-4">
        {points.map((p) => (
          /*
            등급별 표본 수(`count`)는 지금까지 화면에도 CSV에도 안 나왔다 — calibration
            막대의 신뢰도를 판단하려면 이 값이 필요하다(A등급 19,746건 vs 소표본 등급을
            같은 눈으로 보면 안 된다). 막대 위 숫자를 더 늘리는 대신 hover로 보탠다.
            div라서 SVG `<title>`이 아니라 HTML `title` 속성이다.
          */
          <div
            key={p.grade}
            title={t.calBarTitle(p.grade, p.count.toLocaleString(), p.predPd, p.actualPd)}
            className="flex h-full flex-1 items-end justify-center gap-1"
          >
            <Bar value={p.predPd} max={max} className="bg-slate-400" />
            <Bar value={p.actualPd} max={max} className="bg-indigo-500" />
          </div>
        ))}
      </div>
      {/* 축 라벨 */}
      <div className="mt-1 flex gap-4">
        {points.map((p) => (
          <div
            key={p.grade}
            className="flex-1 text-center text-xs font-medium text-slate-600"
          >
            {p.grade}
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-400" /> {t.calLegendPred}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" /> {t.calLegendActual}
        </span>
      </div>
    </div>
  );
}

function Bar({
  value,
  max,
  className,
}: {
  value: number;
  max: number;
  className: string;
}) {
  return (
    <div className="flex h-full w-4 flex-col justify-end">
      <span className="mb-0.5 text-center text-[10px] tabular-nums text-slate-400">
        {value}
      </span>
      <div
        className={`w-full rounded-t ${className}`}
        style={{ height: `${(value / max) * 85}%` }}
      />
    </div>
  );
}

function Kpi({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "good" | "bad";
}) {
  const color =
    tone === "good" ? "text-emerald-600" : tone === "bad" ? "text-rose-600" : "text-slate-900";
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${color}`}>{value}</p>
      {sub && <p className="text-xs text-slate-400">{sub}</p>}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="mb-3 text-sm font-semibold text-slate-800">{title}</h2>
      {children}
    </section>
  );
}
