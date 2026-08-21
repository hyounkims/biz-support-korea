import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import AppShell from "./components/AppShell";
import PasswordGate from "./components/PasswordGate";
import Landing from "./pages/Landing";
import Preview from "./pages/Preview";
import ApplyDetails from "./pages/ApplyDetails";
import Result from "./pages/Result";
import StaffHome from "./pages/StaffHome";
import StaffStats from "./pages/StaffStats";
import StaffNewApplicationDetail from "./pages/StaffNewApplicationDetail";

export default function App() {
  return (
    <PasswordGate>
      <BrowserRouter>
        {/* 3단 셸(좌 내비 / 본문 / 우 컨텍스트)이 모든 화면을 감싼다 */}
        <AppShell>
          <Routes>
            <Route path="/" element={<Landing />} />
            {/* 가상 결과 — 통계 비교만. 심사·저장 없음 (설계 §7.1) */}
            <Route path="/preview" element={<Preview />} />
            {/* 실제 심사 직전 단계 — 모형 8요인을 전부 채운다 (설계 §7.1) */}
            <Route path="/apply" element={<ApplyDetails />} />
            <Route path="/result/:lookupId" element={<Result />} />
            <Route path="/staff" element={<StaffHome />} />
            <Route path="/staff/stats" element={<StaffStats />} />
            {/* 신규 신청 목록은 검토 리스트(/staff)로 흡수됐다 — 상세만 남는다 */}
            <Route path="/staff/new" element={<Navigate to="/staff" replace />} />
            {/* 기존 심사 상세(/staff/:id)는 폐기 — 과거 사례는 리스트가 아니라 비교군이다 */}
            <Route path="/staff/new/:lookupId" element={<StaffNewApplicationDetail />} />
          </Routes>
        </AppShell>
      </BrowserRouter>
    </PasswordGate>
  );
}
