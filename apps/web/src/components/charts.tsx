import type { ReactNode } from "react";

const niceMax = (v: number) => {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
};

export interface BarDatum {
  label: string;
  value: number;
  title?: string;
}

/** Simple vertical bar chart (SVG, scales with its container). */
export function BarChart({ data, color = "var(--accent)", format, height = 150, labelEvery }: {
  data: BarDatum[]; color?: string; format: (v: number) => string; height?: number; labelEvery?: number;
}) {
  const W = 640;
  const pad = { l: 44, r: 6, t: 8, b: 22 };
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const inner = { w: W - pad.l - pad.r, h: height - pad.t - pad.b };
  const slot = inner.w / Math.max(1, data.length);
  const every = labelEvery ?? Math.max(1, Math.ceil(data.length / 10));
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="chart" role="img" aria-label="bar chart">
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={pad.l} x2={W - pad.r} y1={pad.t + inner.h * (1 - f)} y2={pad.t + inner.h * (1 - f)} stroke="rgba(148,163,184,0.18)" strokeWidth="1" />
          <text x={pad.l - 6} y={pad.t + inner.h * (1 - f) + 4} textAnchor="end" className="axis">{format(max * f)}</text>
        </g>
      ))}
      {data.map((d, i) => {
        const h = (d.value / max) * inner.h;
        const x = pad.l + i * slot;
        return (
          <g key={i}>
            <rect x={x + slot * 0.12} y={pad.t + inner.h - h} width={Math.max(1, slot * 0.76)} height={Math.max(0, h)} rx="2" fill={color}>
              <title>{d.title ?? `${d.label}: ${format(d.value)}`}</title>
            </rect>
            {i % every === 0 && <text x={x + slot / 2} y={height - 6} textAnchor="middle" className="axis">{d.label}</text>}
          </g>
        );
      })}
    </svg>
  );
}

/** Line chart for ratios/values over time with optional 0..1 y-axis. */
export function LineChart({ points, format, color = "var(--accent)", height = 140, fixedMax }: {
  points: { label: string; value: number | null }[]; format: (v: number) => string; color?: string; height?: number; fixedMax?: number;
}) {
  const W = 640;
  const pad = { l: 44, r: 8, t: 8, b: 22 };
  const vals = points.map((p) => p.value).filter((v): v is number => v != null);
  const max = fixedMax ?? niceMax(Math.max(0, ...vals));
  const inner = { w: W - pad.l - pad.r, h: height - pad.t - pad.b };
  const x = (i: number) => pad.l + (points.length <= 1 ? inner.w / 2 : (i / (points.length - 1)) * inner.w);
  const y = (v: number) => pad.t + inner.h * (1 - v / max);
  // break the line where data is missing
  const segs: string[] = [];
  let cur: string[] = [];
  points.forEach((p, i) => {
    if (p.value == null) { if (cur.length) segs.push(cur.join(" ")); cur = []; } else cur.push(`${x(i)},${y(p.value)}`);
  });
  if (cur.length) segs.push(cur.join(" "));
  const every = Math.max(1, Math.ceil(points.length / 8));
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="chart" role="img" aria-label="line chart">
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={pad.l} x2={W - pad.r} y1={y(max * f)} y2={y(max * f)} stroke="rgba(148,163,184,0.18)" />
          <text x={pad.l - 6} y={y(max * f) + 4} textAnchor="end" className="axis">{format(max * f)}</text>
        </g>
      ))}
      {segs.map((s, i) => <polyline key={i} points={s} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />)}
      {points.map((p, i) => p.value != null && points.length <= 40 && (
        <circle key={i} cx={x(i)} cy={y(p.value)} r="2.5" fill={color}><title>{`${p.label}: ${format(p.value)}`}</title></circle>
      ))}
      {points.map((p, i) => i % every === 0 && <text key={`l${i}`} x={x(i)} y={height - 6} textAnchor="middle" className="axis">{p.label}</text>)}
    </svg>
  );
}

/** Horizontal labelled bars (projects, habits). */
export function HBars({ rows, format, color = "var(--accent)" }: { rows: { label: string; value: number; sub?: ReactNode }[]; format: (v: number) => string; color?: string }) {
  const max = Math.max(1e-9, ...rows.map((r) => r.value));
  return (
    <ul className="hbars">
      {rows.map((r, i) => (
        <li key={i}>
          <span className="hb-label">{r.label}</span>
          <span className="hb-track"><span className="hb-fill" style={{ width: `${(r.value / max) * 100}%`, background: color }} /></span>
          <span className="hb-val">{format(r.value)}{r.sub ? <span className="muted small"> {r.sub}</span> : null}</span>
        </li>
      ))}
    </ul>
  );
}

/** GitHub-style calendar heatmap. `days` must be consecutive and start on the week start. */
export function CalendarHeat({ days, format }: { days: { date: string; value: number }[]; format: (v: number) => string }) {
  const max = Math.max(1, ...days.map((d) => d.value));
  const level = (v: number) => (v <= 0 ? 0 : Math.min(4, Math.ceil((v / max) * 4)));
  return (
    <div className="calheat" role="img" aria-label="calendar heatmap">
      {days.map((d) => <span key={d.date} className={`ch l${level(d.value)}`} title={`${d.date}: ${format(d.value)}`} />)}
    </div>
  );
}
