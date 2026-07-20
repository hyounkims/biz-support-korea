/**
 * 신청자 모드 / 담당자 모드 전환 스위치 (PROJECT_DESIGN §7.2 공통 메모).
 * 실인증 없음 — 발표 시연용 경로 전환 세그먼트 컨트롤.
 */
import { useLocation, useNavigate } from "react-router-dom";

export default function ModeToggle() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isStaff = pathname.startsWith("/staff");

  return (
    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
      <button
        onClick={() => navigate("/")}
        className={`rounded-md px-3 py-1.5 font-medium transition ${
          !isStaff ? "bg-slate-900 text-white" : "text-slate-500 hover:text-slate-700"
        }`}
      >
        신청자 모드
      </button>
      <button
        onClick={() => navigate("/staff")}
        className={`rounded-md px-3 py-1.5 font-medium transition ${
          isStaff ? "bg-slate-900 text-white" : "text-slate-500 hover:text-slate-700"
        }`}
      >
        담당자 모드
      </button>
    </div>
  );
}
