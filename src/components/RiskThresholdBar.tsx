/**
 * 실제 모델 서버 결과용 위험도 막대 — `cautionThresholdPct`/`riskThresholdPct` 경계값 위에
 * `pdPct` 위치를 마커로 찍는다. `RiskSpectrum`(과거 사례의 A~E 등급 스펙트럼)과는 데이터
 * 모양이 완전히 달라(연속값 vs 이산 등급) 별도 컴포넌트로 분리했다.
 *
 * 구간 색은 심사 트랙 배지(`REVIEW_TRACK_STYLE`)와 같은 emerald(양호)/amber(주의)/rose(위험)를
 * 재사용한다 — 이미 `risk_band`가 트랙 색을 정하는 데 쓰이므로 같은 개념에 같은 색을 쓰는 것이
 * 일관적이다.
 */
import { pick } from "../i18n/lang";
import { resultPartsDict } from "../i18n/dict/resultParts";

export default function RiskThresholdBar({
  pdPct,
  cautionThresholdPct,
  riskThresholdPct,
}: {
  pdPct: number;
  cautionThresholdPct: number;
  riskThresholdPct: number;
}) {
  const t = pick(resultPartsDict).thresholdBar;
  const clampPct = (v: number) => Math.min(100, Math.max(0, v));
  const marker = clampPct(pdPct);
  const cautionPos = clampPct(cautionThresholdPct);
  const riskPos = clampPct(riskThresholdPct);

  const overRisk = pdPct >= riskThresholdPct;
  const overCaution = pdPct >= cautionThresholdPct;

  return (
    <div className="space-y-2">
      {/*
        마커를 바깥 래퍼에 둔다 — 안쪽 막대는 모서리를 둥글리려고 `overflow-hidden`이라
        그 안에 넣으면 막대(h-3)보다 큰 마커(h-4)의 위아래가 잘린다.
      */}
      <div className="relative py-1">
        <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="absolute inset-y-0 left-0 bg-emerald-300"
            style={{ width: `${cautionPos}%` }}
          />
          <div
            className="absolute inset-y-0 bg-amber-300"
            style={{ left: `${cautionPos}%`, width: `${Math.max(0, riskPos - cautionPos)}%` }}
          />
          <div
            className="absolute inset-y-0 bg-rose-300"
            style={{ left: `${riskPos}%`, width: `${Math.max(0, 100 - riskPos)}%` }}
          />
        </div>
        <div
          className="absolute top-1/2 h-4 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-900 ring-2 ring-white"
          style={{ left: `${marker}%` }}
        />
      </div>
      {/*
        단위를 섞지 않는다. 서버는 이 값을 "위험 점수 57.7점"이라고 부르지만 그 점수는
        `probability × 100`이라 우리 `pdPct`(%)와 **같은 축의 같은 수**다. 한 화면에서
        같은 축을 "%"와 "점"으로 번갈아 쓰면 서로 다른 척도로 읽힌다 — 전부 %로 통일한다.
      */}
      <div className="flex justify-between text-[11px] text-slate-400">
        <span>{t.good}</span>
        <span>{t.caution(cautionThresholdPct.toFixed(1))}</span>
        <span>{t.risk(riskThresholdPct.toFixed(1))}</span>
      </div>
      <p className="text-xs leading-relaxed text-slate-500">
        {t.lead}{" "}
        <span className="font-semibold text-slate-700">{pdPct.toFixed(2)}%</span>
        {t.mid(riskThresholdPct.toFixed(1))}{" "}
        <strong className={overRisk ? "text-rose-600" : "text-emerald-600"}>
          {overRisk ? t.higher : t.lower}
        </strong>
        {!overRisk && overCaution && (
          <>
            {" "}
            {t.overCaution(cautionThresholdPct.toFixed(1))}
          </>
        )}
      </p>
    </div>
  );
}
