/**
 * 건 상세 (PROJECT_DESIGN §7.2-4).
 * 신청정보 요약 / PD·등급·판정근거 / 변수기여도 양방향 막대 /
 * 자동생성 안내문 미리보기+수정 / 승인확정·거절확정·보류 버튼.
 * 시연용 — 확정 동작은 상태 어댑터(L2)로 배선, L1은 안내만.
 */
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { staticStaffAdapter } from "../adapters/staff";
import type { CaseResult } from "../domain/types";
import { VERDICT_STYLE } from "../domain/constants";
import ReasonBars from "../components/ReasonBars";

export default function StaffDetail() {
  const { lookupId } = useParams<{ lookupId: string }>();
  const navigate = useNavigate();
  const [c, setC] = useState<CaseResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [action, setAction] = useState<string | null>(null);

  useEffect(() => {
    if (!lookupId) return;
    staticStaffAdapter.getByLookupId(lookupId).then((r) => {
      setC(r);
      setNotice(r?.noticeText ?? "");
      setLoading(false);
    });
  }, [lookupId]);

  if (loading) return <Center>불러오는 중…</Center>;
  if (!c)
    return (
      <Center>
        건을 찾을 수 없습니다.{" "}
        <button onClick={() => navigate("/staff")} className="underline">
          큐로 돌아가기
        </button>
      </Center>
    );

  const v = VERDICT_STYLE[c.verdict];

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <button
        onClick={() => navigate("/staff")}
        className="mb-4 text-sm text-slate-400 hover:text-slate-600"
      >
        ← 검토 큐로
      </button>

      <div className="flex items-center gap-2">
        <h1 className="text-xl font-bold text-slate-900">건 상세</h1>
        <span className={`rounded-full px-3 py-1 text-sm font-bold ${v.badge}`}>
          {v.label}
        </span>
        <span className="font-mono text-xs text-slate-400">{c.lookupId}</span>
      </div>

      {/* 신청정보 요약 */}
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white p-5 text-sm sm:grid-cols-3">
        <Field label="신청자" value={c.maskedName} />
        <Field label="업종" value={c.industryName} />
        <Field label="소재지" value={c.region} />
        <Field label="자금유형" value={c.fundType} />
        <Field label="신청일" value={c.appliedDate} />
        <Field label="신청금액" value={`${c.amountManwon.toLocaleString()}만원`} />
      </dl>

      {/* PD·등급·판정근거 */}
      <section className="mt-4 grid grid-cols-3 gap-3">
        <Stat label="예측 위험도(PD)" value={`${c.pdPct.toFixed(2)}%`} />
        <Stat label="위험등급" value={c.grade} />
        <Stat label="허용 기준선" value={`${c.thresholdPct.toFixed(1)}%`} />
      </section>

      {/* 변수 기여도 */}
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-800">변수 기여도</h2>
        <ReasonBars reasons={c.reasons} />
        <p className="mt-3 text-xs text-slate-400">
          빨강 = 위험 증가, 파랑 = 위험 감소(긍정)
        </p>
      </section>

      {/* 자동생성 안내문 미리보기 + 수정 */}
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
      </section>

      {/* 확정 버튼 */}
      <section className="mt-4 flex flex-wrap gap-3">
        <ActionBtn
          className="bg-emerald-600 hover:bg-emerald-700"
          onClick={() => setAction("승인 확정")}
        >
          승인 확정
        </ActionBtn>
        <ActionBtn
          className="bg-rose-600 hover:bg-rose-700"
          onClick={() => setAction("거절 확정")}
        >
          거절 확정
        </ActionBtn>
        <ActionBtn
          className="bg-slate-500 hover:bg-slate-600"
          onClick={() => setAction("보류")}
        >
          보류
        </ActionBtn>
      </section>

      {action && (
        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          [체험판] "{action}" 처리는 실서비스(L2)에서 상태 어댑터를 통해 저장됩니다.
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

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs text-slate-400">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{value}</p>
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

function Center({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[50vh] items-center justify-center text-slate-500">
      {children}
    </div>
  );
}
