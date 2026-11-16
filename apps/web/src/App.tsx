import { NavLink, Route, Routes } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Placeholder } from "./pages/Placeholder";
import { SyncBadge } from "./components/SyncSettings";
import { Settings } from "./pages/Settings";
import { Analytics } from "./pages/Analytics";
import { Habits } from "./pages/Habits";
import { Notes } from "./pages/Notes";
import { Tasks } from "./pages/Tasks";
import { Timer } from "./pages/Timer";

const NAV = ["timer", "tasks", "habits", "notes", "analytics", "settings"] as const;

export function App() {
  const { t } = useTranslation();
  return (
    <div className="shell">
      <nav className="nav">
        <div className="brand">{t("app.name")}</div>
        {NAV.map((k) => (
          <NavLink key={k} to={k === "timer" ? "/" : `/${k}`} end={k === "timer"} className="nav-link">
            {t(`nav.${k}`)}
          </NavLink>
        ))}
        <SyncBadge />
      </nav>
      <main className="main">
        <Routes>
          <Route path="/" element={<Timer />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/habits" element={<Habits />} />
          <Route path="/notes" element={<Notes />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>
      </main>
    </div>
  );
}
