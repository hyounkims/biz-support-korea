/**
 * 업종 PD 분포 실제 히스토그램 + 현재 값 위치 마커.
 * 정규분포를 가정하지 않는다 — 실데이터 분포가 치우쳐 있어 종형 곡선은 왜곡을 준다.
 * 외부 차트 라이브러리 없이 경량 SVG로 그린다(기존 StaffStats 차트와 동일한 방식).
 */
import type { PositionCompare } from "../domain/types";
import { pick } from "../i18n/lang";
import { resultPartsDict } from "../i18n/dict/resultParts";

const LABEL_STYLE: Record<
  PositionCompare["label"],
  { color: string; badge: string }
> = {
  positive: { color: "#059669", badge: "bg-emerald-100 text-emerald-700" },
  average: { color: "#d97706", badge: "bg-amber-100 text-amber-700" },
  caution: { color: "#e11d48", badge: "bg-rose-100 text-rose-700" },
  outlierWorse: { color: "#9f1239", badge: "bg-rose-200 text-rose-800" },
};

export default function DistributionChart({ compare }: { compare: PositionCompare }) {
  const t = pick(resultPartsDict).dist;
  const { stat, currentValue, label } = compare;
  const W = 640;
  const H = 180;
  const P = 28;
  const maxCount = Math.max(...stat.histogram.map((b) => b.count), 1);
  const domainMax = 100; // PD% 0~100 고정 스케일
  const xOf = (v: number) => P + (v / domainMax) * (W - 2 * P);
  const barW = (W - 2 * P) / stat.histogram.length;

  const style = LABEL_STYLE[label];
  const clampedCurrent = Math.min(currentValue, domainMax);

  return (
    <div>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[480px]">
          {/* 히스토그램 막대 */}
          {stat.histogram.map((b, i) => {
            const h = (b.count / maxCount) * (H - 2 * P - 16);
            const x = P + i * barW;
            return (
              /*
                막대에 실제 수치를 붙인다 — 지금까지 이 히스토그램은 도형만 있고 구간·건수를
                어디에도 표시하지 않았다. SVG 네이티브 `<title>`을 쓰는 이유: 이 차트는
                `overflow-x-auto` 안이라 absolute 커스텀 툴팁을 넣으면 잘린다(담당자 리스트에서
                겪은 문제와 같다). 네이티브 툴팁은 뷰포트 기준이라 클리핑에 면역이다.
              */
              <rect
                key={i}
                x={x + 1}
                y={H - P - h}
                width={Math.max(barW - 2, 1)}
                height={h}
                fill="#cbd5e1"
                rx={2}
              >
                <title>{t.barTitle(b.binStart, b.binEnd, b.count.toLocaleString())}</title>
              </rect>
            );
          })}

          {/* x축 */}
          <line x1={P} y1={H - P} x2={W - P} y2={H - P} stroke="#e2e8f0" />
          {[0, 25, 50, 75, 100].map((v) => (
            <text key={v} x={xOf(v)} y={H - P + 14} fontSize="10" fill="#94a3b8" textAnchor="middle">
              {v}%
            </text>
          ))}

          {/* 평균선 (점선) */}
          <line
            x1={xOf(stat.mean)}
            y1={P - 6}
            x2={xOf(stat.mean)}
            y2={H - P}
            stroke="#64748b"
            strokeDasharray="4 3"
          />
          <text x={xOf(stat.mean)} y={P - 10} fontSize="10" fill="#64748b" textAnchor="middle">
            {t.meanLabel(stat.mean.toFixed(1))}
          </text>

          {/* 현재 값 마커 */}
          <line
            x1={xOf(clampedCurrent)}
            y1={P - 6}
            x2={xOf(clampedCurrent)}
            y2={H - P}
            stroke={style.color}
            strokeWidth="2.5"
          />
          <circle cx={xOf(clampedCurrent)} cy={P - 6} r={4} fill={style.color} />
          <text
            x={xOf(clampedCurrent)}
            y={P - 12}
            fontSize="11"
            fontWeight="bold"
            fill={style.color}
            textAnchor="middle"
          >
            {t.currentLabel(currentValue.toFixed(1))}
          </text>
        </svg>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${style.badge}`}>
          {t[label]}
        </span>
        <span>{t.sample(stat.n.toLocaleString())}</span>
        <span>
          {t.stats(
            stat.mean.toFixed(1),
            stat.std.toFixed(1),
            stat.min.toFixed(1),
            stat.max.toFixed(1),
          )}
        </span>
      </div>
      <p className="mt-2 text-sm text-slate-700">{compare.message}</p>
    </div>
  );
}
