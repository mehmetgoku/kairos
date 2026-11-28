import type { ReactElement } from "react";

/**
 * One icon family for the whole app: 24px grid, 1.75 stroke, round caps and joins, no fills.
 * Add new icons here so they inherit the same weight and corner style.
 */
const P: Record<string, ReactElement> = {
  // navigation
  timer: <><circle cx="12" cy="13.5" r="7.5" /><path d="M12 9.5v4l2.5 1.8" /><path d="M9.5 3h5" /></>,
  tasks: <><circle cx="12" cy="12" r="8.5" /><path d="m8.4 12.3 2.5 2.5 4.7-5.1" /></>,
  habits: <><path d="M4.5 11.5a7.5 7.5 0 0 1 12.9-4.9l2.1 2.1" /><path d="M19.5 4.5v4.2h-4.2" /><path d="M19.5 12.5a7.5 7.5 0 0 1-12.9 4.9l-2.1-2.1" /><path d="M4.5 19.5v-4.2h4.2" /></>,
  notes: <><rect x="5" y="3.5" width="14" height="17" rx="3.5" /><path d="M9 9h6M9 13h6M9 17h3.5" /></>,
  analytics: <><path d="M6 19.5v-6M12 19.5v-14M18 19.5v-9" /></>,
  settings: <><path d="M4 7h8M16 7h4M4 17h4M12 17h8" /><circle cx="14" cy="7" r="2.2" /><circle cx="10" cy="17" r="2.2" /></>,
  maps: <><rect x="8.5" y="9.8" width="7" height="4.4" rx="2.2" /><path d="M15.5 12c1.6 0 1.6-5 3.4-5M15.5 12c1.6 0 1.6 5 3.4 5M8.5 12c-1.6 0-1.6-5-3.4-5M8.5 12c-1.6 0-1.6 5-3.4 5" /></>,
  // canvas
  undo: <><path d="M9 7.5 5 11.5l4 4" /><path d="M5.5 11.5h8.5a4.5 4.5 0 0 1 0 9h-2" /></>,
  redo: <><path d="m15 7.5 4 4-4 4" /><path d="M18.5 11.5H10a4.5 4.5 0 0 0 0 9h2" /></>,
  fit: <><path d="M4.5 9V6.5a2 2 0 0 1 2-2H9M15 4.5h2.5a2 2 0 0 1 2 2V9M19.5 15v2.5a2 2 0 0 1-2 2H15M9 19.5H6.5a2 2 0 0 1-2-2V15" /><rect x="9" y="9" width="6" height="6" rx="1.5" /></>,
  palette: <><path d="M12 4a8 8 0 0 0 0 16c1.2 0 1.8-.8 1.8-1.7 0-1.3-1-1.6-1-2.7 0-.9.7-1.6 1.7-1.6h2.1A3.4 3.4 0 0 0 20 10.6C20 6.9 16.4 4 12 4z" /><circle cx="8" cy="11" r="1" /><circle cx="11" cy="7.8" r="1" /><circle cx="15.2" cy="8.4" r="1" /></>,
  addChild: <><rect x="3.5" y="9" width="7" height="6" rx="2" /><path d="M10.5 12h3" /><path d="M17.5 9v6M14.5 12h6" /></>,
  addSibling: <><rect x="6.5" y="3.5" width="11" height="6" rx="2" /><path d="M12 13.5v7M8.5 17h7" /></>,
  collapse: <><circle cx="12" cy="12" r="8.5" /><path d="M8.5 12h7" /></>,
  expand: <><circle cx="12" cy="12" r="8.5" /><path d="M8.5 12h7M12 8.5v7" /></>,
  hand: <path d="M8 13V6.8a1.4 1.4 0 0 1 2.8 0V12M10.8 11V5.4a1.4 1.4 0 0 1 2.8 0V11M13.6 11V6.4a1.4 1.4 0 0 1 2.8 0V12M16.4 12V8.8a1.4 1.4 0 0 1 2.8 0v4.7c0 3.8-2.6 6.5-6.3 6.5h-.6c-2.2 0-3.6-.9-4.8-2.6L5 13.8a1.4 1.4 0 0 1 2.2-1.7L8 13" />,
  cursor: <path d="M6 4.5 18 11l-5.3 1.6L10.3 18z" />,
  sticky: <><path d="M5 5.5A1.5 1.5 0 0 1 6.5 4h11A1.5 1.5 0 0 1 19 5.5V14l-6 6H6.5A1.5 1.5 0 0 1 5 18.5z" /><path d="M19 14h-4.5a1.5 1.5 0 0 0-1.5 1.5V20" /></>,
  square: <rect x="4.5" y="6" width="15" height="12" rx="1.2" />,
  roundSquare: <rect x="4.5" y="6" width="15" height="12" rx="4.5" />,
  circle: <ellipse cx="12" cy="12" rx="8" ry="6.5" />,
  diamond: <path d="M12 4.5 20 12l-8 7.5L4 12z" />,
  text: <path d="M6 6.5h12M12 6.5v12M9.5 18.5h5" />,
  arrow: <><path d="M5.5 18.5 18 6" /><path d="M10.5 6H18v7.5" /></>,
  font: <><path d="m3.5 18 4.5-12 4.5 12M5.2 13.6h5.6" /><path d="M17.5 18v-6.2M14 12.6a3.4 3.4 0 0 1 3.5-1.3c1.5.3 2.5 1.6 2.5 3.1V18M20 15.2c-2.6-.6-5.8.1-5.8 1.6 0 1 .9 1.5 2 1.4 1.8-.1 3.8-1.3 3.8-3" /></>,
  front: <><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></>,
  dashed: <path d="M4 12h3M10.5 12h3M17 12h3" />,
  copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="2.5" /><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" /></>,
  // actions
  play: <path d="M8.5 6v12a.7.7 0 0 0 1.1.6l9-6a.7.7 0 0 0 0-1.2l-9-6A.7.7 0 0 0 8.5 6z" />,
  pause: <path d="M9 6.5v11M15 6.5v11" />,
  stop: <rect x="6.5" y="6.5" width="11" height="11" rx="2.8" />,
  skip: <><path d="M6.5 7v10l7.5-5z" /><path d="M17.5 7v10" /></>,
  plus: <path d="M12 5.5v13M5.5 12h13" />,
  minus: <path d="M5.5 12h13" />,
  x: <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />,
  check: <path d="m5.5 12.5 4.2 4.2 8.8-9.2" />,
  chevronLeft: <path d="m14.5 6.5-5.5 5.5 5.5 5.5" />,
  chevronRight: <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />,
  chevronDown: <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />,
  arrowUp: <path d="M12 18.5v-13M6.5 11 12 5.5l5.5 5.5" />,
  arrowDown: <path d="M12 5.5v13M6.5 13l5.5 5.5 5.5-5.5" />,
  trash: <><path d="M5.5 7h13" /><path d="M9.5 7V5.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V7" /><path d="M7 7l.8 11a1.5 1.5 0 0 0 1.5 1.4h5.4a1.5 1.5 0 0 0 1.5-1.4L17 7" /><path d="M10.2 10.5v5M13.8 10.5v5" /></>,
  edit: <><path d="M5 19l.9-3.8L15.8 5.3a2 2 0 0 1 2.8 0l.1.1a2 2 0 0 1 0 2.8L8.8 18.1z" /><path d="m14.3 6.8 2.9 2.9" /></>,
  download: <><path d="M12 4.5v11" /><path d="m7 11 5 5 5-5" /><path d="M5.5 19.5h13" /></>,
  refresh: <><path d="M4.5 11.5a7.5 7.5 0 0 1 12.9-4.9l2.1 2.1" /><path d="M19.5 4.5v4.2h-4.2" /><path d="M19.5 12.5a7.5 7.5 0 0 1-12.9 4.9l-2.1-2.1" /><path d="M4.5 19.5v-4.2h4.2" /></>,
  // things
  pomodoro: <><circle cx="12" cy="14" r="6.8" /><path d="M12 7.2c0-1.6.9-2.7 2.5-3.2" /><path d="M8.6 6.6c1.2.1 2.3.5 3.4.9 1.1-.4 2.2-.8 3.4-.9" /></>,
  flame: <path d="M12 20.5c3.6 0 6-2.3 6-5.6 0-2.4-1.3-4-2.8-5.4-.3 1.3-1 2.2-2 2.7.3-2.8-.7-5.3-3.2-7.3-.2 2.6-1.6 3.9-2.7 5.4C6.1 11.8 6 13.3 6 14.9c0 3.3 2.4 5.6 6 5.6z" />,
  pin: <><path d="M9 4.5h6l-.8 5.2 2.8 3.3H7l2.8-3.3z" /><path d="M12 13v6.5" /></>,
  folder: <path d="M4 8a2.5 2.5 0 0 1 2.5-2.5h3.2l1.9 2.2h5.9A2.5 2.5 0 0 1 20 10.2V16.5A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z" />,
  calendar: <><rect x="4" y="5.5" width="16" height="14.5" rx="3.5" /><path d="M8 3.5v4M16 3.5v4M4 10.5h16" /></>,
  note: <><rect x="5" y="3.5" width="14" height="17" rx="3.5" /><path d="M9 9h6M9 13h6M9 17h3.5" /></>,
  cloud: <path d="M7.5 18.5a4 4 0 0 1-.6-7.95A5.5 5.5 0 0 1 17.4 9.5a4.5 4.5 0 0 1 .1 9z" />,
  bell: <><path d="M6.5 16.5v-5a5.5 5.5 0 0 1 11 0v5l1.3 1.6H5.2z" /><path d="M10 20.5h4" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  sparkle: <path d="M12 4.5l1.7 4.8 4.8 1.7-4.8 1.7L12 17.5l-1.7-4.8L5.5 11l4.8-1.7z" />,
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={`ic ${className ?? ""}`} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[name]}
    </svg>
  );
}

/** The product mark (stopwatch ring with a gradient), used in the sidebar and as the page glyph. */
export function BrandMark({ size = 26 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <defs>
        <linearGradient id="bm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fdba74" /><stop offset="1" stopColor="#f97316" /></linearGradient>
      </defs>
      <circle cx="16" cy="18" r="10.5" fill="none" stroke="url(#bm)" strokeWidth="3.6" />
      <path d="M16 18v-6" stroke="#f8fafc" strokeWidth="3" strokeLinecap="round" />
      <rect x="12.5" y="3" width="7" height="3.4" rx="1.7" fill="#f8fafc" />
    </svg>
  );
}
