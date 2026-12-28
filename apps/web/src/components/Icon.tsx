import type { ReactElement } from "react";

/**
 * One icon family for the whole app: 24px grid, 1.75 stroke, round caps and joins, no fills.
 * Add new icons here so they inherit the same weight and corner style.
 */
const P: Record<string, ReactElement> = {
  // navigation
  timer: <><circle cx="12" cy="13.5" r="7.5" /><path d="M12 9.5v4l2.5 1.8" /><path d="M9.5 3h5" /></>,
  stopwatch: <><circle cx="12" cy="13.5" r="7.5" /><path d="M12 13.5V9.5" /><path d="M10 3h4M12 3v3" /><path d="m18.2 6.6 1.3-1.3" /></>,
  table: <><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="M3.5 10h17M3.5 14.5h17M9.5 5v14M15 5v14" /></>,
  rotate: <><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" /><path d="M19.8 4.5v4h-4" /></>,
  straighten: <><rect x="5" y="8" width="14" height="8" rx="1.5" /><path d="M3 20h18" /></>,
  rowAbove: <><rect x="4" y="11" width="16" height="9" rx="1.5" /><path d="M4 15.5h16M12 3v5M9.5 5.5h5" /></>,
  rowBelow: <><rect x="4" y="4" width="16" height="9" rx="1.5" /><path d="M4 8.5h16M12 16v5M9.5 18.5h5" /></>,
  colLeft: <><rect x="11" y="4" width="9" height="16" rx="1.5" /><path d="M15.5 4v16M3 12h5M5.5 9.5v5" /></>,
  colRight: <><rect x="4" y="4" width="9" height="16" rx="1.5" /><path d="M8.5 4v16M16 12h5M18.5 9.5v5" /></>,
  comment: <path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 17h-8l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z" />,
  send: <><path d="M4 12 20 4l-4 16-4-6.5z" /><path d="m12 13.5 8-9.5" /></>,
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
  // board v2
  triangle: <path d="M12 5 20 18.5H4z" />,
  hexagon: <path d="M8 5h8l4.5 7-4.5 7H8l-4.5-7z" />,
  star: <path d="m12 4.5 2.3 4.9 5.2.6-3.9 3.6 1.1 5.2L12 16.2l-4.7 2.6 1.1-5.2-3.9-3.6 5.2-.6z" />,
  parallelogram: <path d="M8 6h12l-4 12H4z" />,
  bubble: <path d="M6 5h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7l-4.5 3.5V16H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />,
  blockArrow: <path d="M3.5 9h10V5.5L20.5 12l-7 6.5V15h-10z" />,
  cylinder: <><ellipse cx="12" cy="6.5" rx="7" ry="2.5" /><path d="M5 6.5v11c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-11" /></>,
  shapes: <><rect x="4" y="4" width="7" height="7" rx="1.2" /><circle cx="16.5" cy="7.5" r="3.5" /><path d="m7.5 13.5 4 6.5h-8z" /><path d="M16.5 13.5 20 17l-3.5 3.5L13 17z" /></>,
  frame: <><path d="M7.5 3.5v17M16.5 3.5v17M3.5 7.5h17M3.5 16.5h17" /></>,
  image: <><rect x="4" y="5" width="16" height="14" rx="2.5" /><circle cx="9" cy="10" r="1.6" /><path d="m4.5 17 5-4.5 3.5 3 2.5-2 4 3.5" /></>,
  pen: <><path d="M15.5 4.5 19.5 8.5 9 19H5v-4z" /><path d="m13 7 4 4" /></>,
  marker: <><path d="M14.5 4.5 19.5 9.5 11 18H6v-5z" /><path d="M4 20.5h9" /></>,
  eraser: <><path d="m9 19.5-4.4-4.4a1.5 1.5 0 0 1 0-2.1l8.5-8.5a1.5 1.5 0 0 1 2.1 0l4.3 4.3a1.5 1.5 0 0 1 0 2.1L12 19.5z" /><path d="M9 19.5h11M8 10.5l6 6" /></>,
  stamp: <><circle cx="12" cy="12" r="8.5" /><path d="M8.5 14a4 4 0 0 0 7 0" /><path d="M9.5 9.5h.01M14.5 9.5h.01" /></>,
  template: <><rect x="4" y="4" width="16" height="16" rx="2.5" /><path d="M4 9.5h16M10 9.5V20" /></>,
  lock: <><rect x="5.5" y="10.5" width="13" height="9.5" rx="2" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></>,
  unlock: <><rect x="5.5" y="10.5" width="13" height="9.5" rx="2" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.7-1.4" /></>,
  group: <><rect x="3.5" y="3.5" width="17" height="17" rx="2.5" strokeDasharray="3 3" /><rect x="7" y="7" width="5" height="5" rx="1" /><rect x="12" y="12" width="5" height="5" rx="1" /></>,
  ungroup: <><rect x="4" y="4" width="7" height="7" rx="1.2" /><rect x="13" y="13" width="7" height="7" rx="1.2" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  alignLeft: <><path d="M4.5 4v16" /><rect x="7" y="6.5" width="11" height="4" rx="1" /><rect x="7" y="13.5" width="7" height="4" rx="1" /></>,
  alignHCenter: <><path d="M12 4v16" /><rect x="6" y="6.5" width="12" height="4" rx="1" /><rect x="8" y="13.5" width="8" height="4" rx="1" /></>,
  alignRight: <><path d="M19.5 4v16" /><rect x="6" y="6.5" width="11" height="4" rx="1" /><rect x="10" y="13.5" width="7" height="4" rx="1" /></>,
  alignTop: <><path d="M4 4.5h16" /><rect x="6.5" y="7" width="4" height="11" rx="1" /><rect x="13.5" y="7" width="4" height="7" rx="1" /></>,
  alignVCenter: <><path d="M4 12h16" /><rect x="6.5" y="6" width="4" height="12" rx="1" /><rect x="13.5" y="8" width="4" height="8" rx="1" /></>,
  alignBottom: <><path d="M4 19.5h16" /><rect x="6.5" y="6" width="4" height="11" rx="1" /><rect x="13.5" y="10" width="4" height="7" rx="1" /></>,
  distH: <><path d="M4 4v16M20 4v16" /><rect x="9.5" y="8" width="5" height="8" rx="1" /></>,
  distV: <><path d="M4 4h16M4 20h16" /><rect x="8" y="9.5" width="8" height="5" rx="1" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>,
  minimap: <><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><rect x="11" y="11" width="6.5" height="5" rx="1" /></>,
  grid: <path d="M8.5 6h.01M12 6h.01M15.5 6h.01M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 18h.01M12 18h.01M15.5 18h.01" strokeWidth="2.6" />,
  present: <><rect x="3.5" y="4.5" width="17" height="12" rx="2" /><path d="M12 16.5v3.5M8.5 20h7" /><path d="m10.5 8.5 4 2-4 2z" /></>,
  back: <><rect x="4.5" y="4.5" width="11" height="11" rx="2" /><path d="M8.5 15.5V18a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 18 8.5h-2.5" strokeDasharray="2.5 2.5" /></>,
  bold: <path d="M7.5 5h5.2a3.3 3.3 0 0 1 0 6.6H7.5zM7.5 11.6h6a3.4 3.4 0 0 1 0 6.9h-6z" strokeWidth="2.2" />,
  italic: <path d="M10.5 5h7M6.5 19h7M14 5l-4 14" />,
  underline: <path d="M7 4.5V11a5 5 0 0 0 10 0V4.5M5.5 20h13" />,
  strike: <><path d="M16.5 7.5c-.6-1.8-2.4-3-4.6-3-2.6 0-4.4 1.4-4.4 3.4 0 1.3.8 2.3 2.4 3" /><path d="M4.5 12h15" /><path d="M8 16.5c.5 1.9 2.2 3 4.3 3 2.7 0 4.6-1.3 4.6-3.3 0-.8-.3-1.5-.9-2" /></>,
  textLeft: <path d="M4.5 6h15M4.5 10h10M4.5 14h15M4.5 18h10" />,
  textCenter: <path d="M4.5 6h15M7 10h10M4.5 14h15M7 18h10" />,
  textRight: <path d="M4.5 6h15M9.5 10h10M4.5 14h15M9.5 18h10" />,
  routeStraight: <path d="M5 19 19 5" />,
  routeElbow: <path d="M5 19v-7h14V5" />,
  routeCurved: <path d="M5 19c0-9 14-5 14-14" />,
  more: <path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth="3" />,
  border: <rect x="4.5" y="4.5" width="15" height="15" rx="2" strokeDasharray="3.2 2.6" />,
  cut: <><circle cx="6.5" cy="17.5" r="2.5" /><circle cx="17.5" cy="17.5" r="2.5" /><path d="M8.4 15.8 18 4.5M15.6 15.8 6 4.5" /></>,
  paste: <><rect x="5.5" y="5" width="13" height="15.5" rx="2" /><path d="M9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1" /></>,
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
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
