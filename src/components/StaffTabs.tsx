/** 담당자 화면 내비게이션 탭: 검토 큐 ↔ 신규 신청 큐 ↔ 모니터링 통계 */
import { useLocation, useNavigate } from "react-router-dom";

export default function StaffTabs() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isNew = pathname.startsWith("/staff/new");
  const isStats = pathname.startsWith("/staff/stats");
  const isQueue = !isNew && !isStats;

  const tabClass = (active: boolean) =>
    `rounded-md px-3 py-1.5 font-medium transition ${
      active ? "bg-slate-100 text-slate-900" : "text-slate-500 hover:text-slate-700"
    }`;

  return (
    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
      <button onClick={() => navigate("/staff")} className={tabClass(isQueue)}>
        검토 큐
      </button>
      <button onClick={() => navigate("/staff/new")} className={tabClass(isNew)}>
        신규 신청 큐
      </button>
      <button onClick={() => navigate("/staff/stats")} className={tabClass(isStats)}>
        모니터링 통계
      </button>
    </div>
  );
}
