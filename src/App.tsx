import { BrowserRouter, Route, Routes } from "react-router-dom";
import ExperienceBadge from "./components/ExperienceBadge";
import Landing from "./pages/Landing";
import Result from "./pages/Result";
import MatchResult from "./pages/MatchResult";
import StaffHome from "./pages/StaffHome";
import StaffDetail from "./pages/StaffDetail";
import StaffStats from "./pages/StaffStats";
import StaffNewApplications from "./pages/StaffNewApplications";
import StaffNewApplicationDetail from "./pages/StaffNewApplicationDetail";

export default function App() {
  return (
    <BrowserRouter>
      <ExperienceBadge />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/result/:lookupId" element={<Result />} />
        <Route path="/match" element={<MatchResult />} />
        <Route path="/staff" element={<StaffHome />} />
        <Route path="/staff/stats" element={<StaffStats />} />
        <Route path="/staff/new" element={<StaffNewApplications />} />
        <Route path="/staff/new/:lookupId" element={<StaffNewApplicationDetail />} />
        <Route path="/staff/:lookupId" element={<StaffDetail />} />
      </Routes>
    </BrowserRouter>
  );
}
