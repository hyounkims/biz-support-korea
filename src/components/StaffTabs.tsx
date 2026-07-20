/** 담당자 화면 내비게이션 탭: 검토 큐 ↔ 모니터링 통계 */
import { useLocation, useNavigate } from "react-router-dom";

export default function StaffTabs() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isStats = pathname.startsWith("/staff/stats");

  return (
    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
      <button
        onClick={() => navigate("/staff")}
        className={`rounded-md px-3 py-1.5 font-medium transition ${
          !isStats ? "bg-slate-100 text-slate-900" : "text-slate-500 hover:text-slate-700"
        }`}
      >
        검토 큐
      </button>
      <button
        onClick={() => navigate("/staff/stats")}
        className={`rounded-md px-3 py-1.5 font-medium transition ${
          isStats ? "bg-slate-100 text-slate-900" : "text-slate-500 hover:text-slate-700"
        }`}
      >
        모니터링 통계
      </button>
    </div>
  );
}
