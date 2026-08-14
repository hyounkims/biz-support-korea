import { BrowserRouter, Route, Routes } from "react-router-dom";
import AppShell from "./components/AppShell";
import Landing from "./pages/Landing";
import Preview from "./pages/Preview";
import Result from "./pages/Result";
import StaffHome from "./pages/StaffHome";
import StaffDetail from "./pages/StaffDetail";
import StaffStats from "./pages/StaffStats";
import StaffNewApplications from "./pages/StaffNewApplications";
import StaffNewApplicationDetail from "./pages/StaffNewApplicationDetail";

export default function App() {
  return (
    <BrowserRouter>
      {/* 3단 셸(좌 내비 / 본문 / 우 컨텍스트)이 모든 화면을 감싼다 */}
      <AppShell>
        <Routes>
          <Route path="/" element={<Landing />} />
          {/* 가상 결과 — 통계 비교만. 심사·저장 없음 (설계 §7.1) */}
          <Route path="/preview" element={<Preview />} />
          <Route path="/result/:lookupId" element={<Result />} />
          <Route path="/staff" element={<StaffHome />} />
          <Route path="/staff/stats" element={<StaffStats />} />
          <Route path="/staff/new" element={<StaffNewApplications />} />
          <Route path="/staff/new/:lookupId" element={<StaffNewApplicationDetail />} />
          <Route path="/staff/:lookupId" element={<StaffDetail />} />
        </Routes>
      </AppShell>
    </BrowserRouter>
  );
}
