import type { ReactElement } from "react";

const PATHS: Record<string, ReactElement> = {
  timer: <><circle cx="12" cy="13.5" r="7.5" /><path d="M12 9.5v4l2.5 2" /><path d="M9.5 2.5h5" /></>,
  tasks: <><rect x="4" y="4" width="16" height="16" rx="3.5" /><path d="m8.5 12.3 2.5 2.5 4.5-5.3" /></>,
  habits: <><path d="M17 3.5 20.5 7 17 10.5" /><path d="M3.5 12V10.5A3.5 3.5 0 0 1 7 7h13.5" /><path d="M7 20.5 3.5 17 7 13.5" /><path d="M20.5 12v1.5A3.5 3.5 0 0 1 17 17H3.5" /></>,
  notes: <><path d="M6 3h8.5L19 7.5V21H6z" /><path d="M9 12.5h7M9 16.5h7" /></>,
  analytics: <><path d="M5 20v-6M10 20V5M15 20v-9M20 20v-4" /></>,
  settings: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
};

export function NavIcon({ name }: { name: string }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
