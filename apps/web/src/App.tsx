import { NavLink, Route, Routes } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Placeholder } from "./pages/Placeholder";
import { SyncBadge } from "./components/SyncSettings";
import { BrandMark, Icon, type IconName } from "./components/Icon";
import { ConfirmHost } from "./components/ConfirmHost";
import { UpdatePrompt } from "./components/UpdatePrompt";
import { Settings } from "./pages/Settings";
import { Analytics } from "./pages/Analytics";
import { Habits } from "./pages/Habits";
import { Notes } from "./pages/Notes";
import { MindMapPage, MindMaps } from "./pages/MindMaps";
import { Tasks } from "./pages/Tasks";
import { Timer } from "./pages/Timer";

const NAV = ["timer", "tasks", "habits", "notes", "maps", "analytics", "settings"] as const;

export function App() {
  const { t } = useTranslation();
  return (
    <div className="shell">
      <nav className="nav">
        <div className="brand"><BrandMark size={28} /><span className="brand-name">{t("app.name")}</span></div>
        {NAV.map((k) => (
          <NavLink key={k} to={k === "timer" ? "/" : `/${k}`} end={k === "timer"} className="nav-link" aria-label={t(`nav.${k}`)}>
            <Icon name={k as IconName} size={21} />
            <span className="nav-full">{t(`nav.${k}`)}</span>
            <span className="nav-short" aria-hidden="true">{t(`nav.short.${k}`)}</span>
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
          <Route path="/maps" element={<MindMaps />} />
          <Route path="/maps/:id" element={<MindMapPage />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>
      </main>
      <UpdatePrompt />
      <ConfirmHost />
    </div>
  );
}
