/**
 * 신규 신청 건 상세 — StaffDetail(정적 검토 큐)과 레이아웃은 동일하되,
 * 데이터 출처가 new_applications(L2)라는 점과 입력 조건(input_query) 표시가 다르다.
 */
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getApplicationRow, type ApplicationRow } from "../adapters/applications";
import { VERDICT_STYLE } from "../domain/constants";
import { ageBandLabel, amountBandLabel, salesBandLabel } from "../domain/bands";
import { formatManwon, formatYears } from "../lib/format";
import ReasonBars from "../components/ReasonBars";
import RiskSpectrum from "../components/RiskSpectrum";
import VerdictBadge from "../components/VerdictBadge";
import { surnameOnly } from "../lib/mask";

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
  return band ? `${bandLabelOf(band)} (구간만 선택)` : "-";
}

export default function StaffNewApplicationDetail() {
  const { lookupId } = useParams<{ lookupId: string }>();
  const navigate = useNavigate();
  const [row, setRow] = useState<ApplicationRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [action, setAction] = useState<string | null>(null);

  useEffect(() => {
    if (!lookupId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      const r = await getApplicationRow(lookupId!);
      if (cancelled) return;
      setRow(r);
      setNotice(r?.result?.noticeText ?? "");
      setLoading(false);
      if (r?.status === "pending") {
        timer = setTimeout(poll, 3000);
      }
    }
    poll();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [lookupId]);

  if (loading) return <Center>불러오는 중…</Center>;
  if (!row)
    return (
      <Center>
        건을 찾을 수 없습니다.{" "}
        <button onClick={() => navigate("/staff/new")} className="underline">
          큐로 돌아가기
        </button>
      </Center>
    );
  if (row.status === "pending") {
    return (
      <Center>
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" />
          <p>모델 계산 대기 중입니다…</p>
          <p className="font-mono text-xs text-slate-400">{row.lookupId}</p>
        </div>
      </Center>
    );
  }
  if (row.status === "error" || !row.result) {
    return (
      <Center>
        <div className="flex flex-col items-center gap-2 text-rose-600">
          <p>{row.errorMessage ?? "심사 중 오류가 발생했습니다."}</p>
          <button onClick={() => navigate("/staff/new")} className="text-sm underline">
            큐로 돌아가기
          </button>
        </div>
      </Center>
    );
  }

  const c = row.result;
  const input = row.inputQuery;
  const createdAt = row.createdAt;

  const v = VERDICT_STYLE[c.verdict];
  const diffPp = c.pdPct - c.thresholdPct;
  const overLine = diffPp > 0;

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      {/* 상단바 */}
      <header className="mb-4 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-4">
        <button
          onClick={() => navigate("/staff/new")}
          className="text-sm text-slate-400 hover:text-slate-600"
        >
          ← 신규 신청 큐
        </button>
        <h1 className="ml-1 text-lg font-bold text-slate-900">신규 신청 상세</h1>
        <span className="font-mono text-xs text-slate-400">{c.lookupId}</span>
        <span className="ml-auto">
          <VerdictBadge verdict={c.verdict} showHint />
        </span>
      </header>

      <p className="mb-3 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
        이 건은 체험 화면에서 사용자가 직접 접수한 신규 신청입니다. 접수일시는{" "}
        {createdAt ? new Date(createdAt).toLocaleString("ko-KR") : "-"} 입니다.
      </p>

      {/* 신청정보 요약 */}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white p-5 text-sm sm:grid-cols-3">
        <Field label="신청자" value={surnameOnly(c.maskedName)} />
        <Field label="업종" value={c.industryName} />
        <Field label="소재지" value={c.region} />
        <Field label="자금유형" value={c.fundType} />
        <Field label="신청일" value={c.appliedDate} />
        <Field label="신청금액" value={`${c.amountManwon.toLocaleString()}만원`} />
      </dl>

      {/* 입력 조건 (input_query) — 신청자가 제출한 원본 값 */}
      {input && (
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-800">신청자 입력 조건</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
            <Field label="세부업종" value={input.industryName ?? input.industryKey ?? "-"} />
            <Field
              label="업력"
              value={inputValueLabel(
                input.bizAgeYears,
                input.bizAgeBand,
                ageBandLabel,
                formatYears,
              )}
            />
            <Field
              label="연매출"
              value={inputValueLabel(
                input.salesManwon,
                input.salesBand,
                salesBandLabel,
                formatManwon,
              )}
            />
            <Field
              label="희망금액"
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

      {/* 2열: PD 카드 | 사유 카드 */}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-2 text-sm font-semibold text-slate-800">
            예측 위험도 · 등급
          </h2>
          <div className="flex items-baseline gap-2">
            <span className={`text-3xl font-bold tabular-nums ${v.text}`}>
              {c.pdPct.toFixed(2)}%
            </span>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-sm font-semibold text-slate-600">
              {c.grade}등급
            </span>
          </div>
          <div className="mt-4">
            <RiskSpectrum grade={c.grade} pdPct={c.pdPct} thresholdPct={c.thresholdPct} />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            허용 기준선({c.thresholdPct.toFixed(1)}%) 대비{" "}
            <strong className={overLine ? "text-rose-600" : "text-emerald-600"}>
              {Math.abs(diffPp).toFixed(2)}%p {overLine ? "초과" : "이내"}
            </strong>
            로 <strong>{v.label}</strong>으로 분류되었습니다 (최종 결정은 담당자 확인 후).
          </p>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-800">
            변수 기여도 (양방향)
          </h2>
          <ReasonBars reasons={c.reasons} bidirectional />
        </section>
      </div>

      {/* 안내문 카드 */}
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-2 text-sm font-semibold text-slate-800">
          신청자 안내문 (자동생성 · 수정 가능)
        </h2>
        <textarea
          value={notice}
          onChange={(e) => setNotice(e.target.value)}
          rows={4}
          className="w-full resize-y rounded-lg border border-slate-300 p-3 text-sm focus:border-slate-500 focus:outline-none"
        />
        <p className="mt-1 text-xs text-slate-400">
          수정 내용은 이 화면에서만 반영되며 저장되지 않습니다.
        </p>
      </section>

      {/* 하단 액션 버튼줄 */}
      <section className="mt-4 flex flex-wrap items-center gap-2">
        <GhostBtn onClick={() => setAction("원자료 조회")}>원자료 조회</GhostBtn>
        <GhostBtn onClick={() => window.print()}>결과 설명서</GhostBtn>
        <div className="ml-auto flex flex-wrap gap-2">
          <ActionBtn className="bg-slate-500 hover:bg-slate-600" onClick={() => setAction("보류")}>
            보류
          </ActionBtn>
          <ActionBtn
            className="bg-rose-600 hover:bg-rose-700"
            onClick={() => setAction("거절 확정")}
          >
            거절 확정
          </ActionBtn>
          <ActionBtn
            className="bg-emerald-600 hover:bg-emerald-700"
            onClick={() => setAction("승인 확정")}
          >
            승인 확정
          </ActionBtn>
        </div>
      </section>

      {action && (
        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          [체험판] "{action}" 처리는 아직 상태 테이블(decisions)에 반영되지 않습니다.
          현재 화면에서는 동작 흐름만 시연합니다.
        </div>
      )}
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

function ActionBtn({
  children,
  className,
  onClick,
}: {
  children: React.ReactNode;
  className: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-lg px-5 py-2.5 font-semibold text-white transition ${className}`}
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
