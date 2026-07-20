import { BrowserRouter, Route, Routes } from "react-router-dom";
import ExperienceBadge from "./components/ExperienceBadge";
import Landing from "./pages/Landing";
import Result from "./pages/Result";
import StaffHome from "./pages/StaffHome";
import StaffDetail from "./pages/StaffDetail";
import StaffStats from "./pages/StaffStats";

export default function App() {
  return (
    <BrowserRouter>
      <ExperienceBadge />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/result/:lookupId" element={<Result />} />
        <Route path="/staff" element={<StaffHome />} />
        <Route path="/staff/stats" element={<StaffStats />} />
        <Route path="/staff/:lookupId" element={<StaffDetail />} />
      </Routes>
    </BrowserRouter>
  );
}
