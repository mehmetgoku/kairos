import {
  type ArrowStyle,
  type BoardShape,
  type FontId,
  type LinkPath,
  TEXT_INSET,
  arrowHeadAt,
  decodeInk,
  inkPath,
  isGeo,
  shapePath,
  tableOf,
} from "@focusdeck/core";
import { BOARD_BG, FONT_CSS, INK_DARK, SHAPE_HEX, STICKY_HEX } from "./colors";

/** Everything on the board, already laid out, for drawing it into a picture. */
export interface Scene {
  shapes: { s: BoardShape; h: number }[]; // frames first, then front to back order
  links: { path: LinkPath; color: string; width: number; dashed: boolean; arrow: ArrowStyle; text: string }[];
  edges: { d: string; color: string; width: number }[];
  nodes: { x: number; y: number; w: number; h: number; text: string; depth: number; color: string; fontFamily: FontId | null; fontSize: number | null }[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

const DARK = { r: 15, g: 23, b: 42 };
function rgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
/** The colour `pct` of the way from the dark board tone to `hex` (like CSS color-mix). */
function mix(hex: string, pct: number, alpha = 0.92) {
  const c = rgb(hex);
  const m = (a: number, b: number) => Math.round(a * pct + b * (1 - pct));
  return `rgba(${m(c.r, DARK.r)},${m(c.g, DARK.g)},${m(c.b, DARK.b)},${alpha})`;
}

function fontFamily(id: FontId | null | undefined): string {
  const css = getComputedStyle(document.documentElement);
  return FONT_CSS[id ?? "sans"].replace("var(--font)", css.getPropertyValue("--font") || "sans-serif").replace("var(--mono)", css.getPropertyValue("--mono") || "monospace");
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/(\s+)/)) {
      const next = line + word;
      if (ctx.measureText(next).width <= max || !line.trim()) {
        if (ctx.measureText(next).width > max && !line.trim()) {
          // one long word: break it by characters
          let part = "";
          for (const ch of next) {
            if (ctx.measureText(part + ch).width > max && part) (lines.push(part), (part = ch));
            else part += ch;
          }
          line = part;
        } else line = next;
      } else {
        lines.push(line.trimEnd());
        line = word.trimStart();
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

interface TextOpts {
  size: number; family: FontId | null; weight?: number; italic?: boolean; color: string;
  align?: "left" | "center" | "right"; valign?: "top" | "middle" | "bottom"; underline?: boolean; strike?: boolean;
}
function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number, o: TextOpts) {
  if (!text) return;
  ctx.save();
  ctx.font = `${o.italic ? "italic " : ""}${o.weight ?? 500} ${o.size}px ${fontFamily(o.family)}`;
  ctx.fillStyle = o.color;
  ctx.textBaseline = "middle";
  const lines = wrap(ctx, text, Math.max(10, w));
  const lh = o.size * 1.35;
  const total = lines.length * lh;
  const top = o.valign === "top" ? y : o.valign === "bottom" ? y + h - total : y + (h - total) / 2;
  lines.forEach((line, i) => {
    const lw = ctx.measureText(line).width;
    const lx = o.align === "left" ? x : o.align === "right" ? x + w - lw : x + (w - lw) / 2;
    const ly = top + lh * i + lh / 2;
    ctx.fillText(line, lx, ly);
    if (o.underline || o.strike) {
      ctx.fillRect(lx, o.underline ? ly + o.size * 0.5 : ly, lw, Math.max(1, o.size / 14));
    }
  });
  ctx.restore();
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const dash = (style: string | null | undefined, w: number) => (style === "dashed" ? [w * 4, w * 3] : style === "dotted" ? [0.1, w * 2.4] : []);

function drawTable(ctx: CanvasRenderingContext2D, s: BoardShape, x: number, y: number, hh: number) {
  const tb = tableOf(s);
  const c = SHAPE_HEX[s.color];
  const size = s.fontSize ?? 15, lh = size * 1.35, padX = 9, padY = 7;
  const widths = tb.cols.map((f) => f * s.w);
  // each row is as tall as its tallest cell; any room left (the table's own height) is shared out
  ctx.font = `${s.bold ? 700 : 500} ${size}px ${fontFamily(s.fontFamily)}`;
  const need = tb.rows.map((row) => Math.max(lh + padY * 2, ...row.map((t, i) => wrap(ctx, t, widths[i]! - padX * 2).length * lh + padY * 2)));
  const extra = Math.max(0, hh - need.reduce((a, b) => a + b, 0)) / tb.rows.length;
  const heights = need.map((h) => h + extra);
  const total = heights.reduce((a, b) => a + b, 0);
  ctx.fillStyle = mix(c, 0.1);
  roundRect(ctx, x, y, s.w, total, 6);
  ctx.fill();
  let ty = y;
  tb.rows.forEach((row, ri) => {
    const head = tb.header && ri === 0;
    if (head) {
      ctx.fillStyle = mix(c, 0.3);
      ctx.fillRect(x, ty, s.w, heights[ri]!);
    }
    let tx = x;
    row.forEach((text, ci) => {
      drawText(ctx, text, tx + padX, ty + padY, widths[ci]! - padX * 2, heights[ri]! - padY * 2, {
        size, family: s.fontFamily, weight: head || s.bold ? 650 : 500, italic: s.italic, underline: s.underline, strike: s.strike,
        color: s.textColor ? SHAPE_HEX[s.textColor] : "#e2e8f0", align: s.align ?? "left", valign: "top",
      });
      tx += widths[ci]!;
    });
    ty += heights[ri]!;
  });
  ctx.strokeStyle = mix(c, 0.55, 1);
  ctx.lineWidth = 1;
  ctx.beginPath();
  let gy = y;
  for (const h of heights.slice(0, -1)) (gy += h), ctx.moveTo(x, gy), ctx.lineTo(x + s.w, gy);
  let gx = x;
  for (const w of widths.slice(0, -1)) (gx += w), ctx.moveTo(gx, y), ctx.lineTo(gx, y + total);
  ctx.stroke();
  ctx.strokeStyle = c;
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, s.w, total, 6);
  ctx.stroke();
}

/** Draws the board into a PNG (2× for sharpness, smaller for very large boards). */
export async function renderScenePng(scene: Scene, pad = 48): Promise<Blob | null> {
  const { minX, minY, maxX, maxY } = scene.bounds;
  if (!Number.isFinite(minX)) return null;
  const w = maxX - minX + pad * 2, h = maxY - minY + pad * 2;
  const scale = Math.max(0.2, Math.min(2, 8000 / Math.max(w, h), Math.sqrt(48e6 / (w * h))));
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = BOARD_BG;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.translate(pad - minX, pad - minY);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const images = new Map<string, HTMLImageElement | null>();
  await Promise.all(scene.shapes.filter(({ s }) => s.shape === "image" && s.src).map(async ({ s }) => images.set(s.id, await loadImage(s.src!))));

  for (const { s, h: sh } of scene.shapes) {
    const x = s.x - s.w / 2, y = s.y - s.h / 2, hh = Math.max(s.h, sh);
    const c = SHAPE_HEX[s.color];
    const textColor = s.textColor ? SHAPE_HEX[s.textColor] : null;
    const text = (size: number, inX: number, inY: number, inW: number, inH: number, def: Partial<TextOpts> = {}) =>
      drawText(ctx, s.text, inX, inY, inW, inH, {
        size: s.fontSize ?? size, family: s.fontFamily, weight: s.bold ? 700 : (def.weight ?? 500), italic: s.italic,
        underline: s.underline, strike: s.strike, color: textColor ?? def.color ?? "#e2e8f0",
        align: s.align ?? def.align ?? "center", valign: s.valign ?? def.valign ?? "middle",
      });
    ctx.save();
    if (s.rotation) {
      // turned around the stored centre, as on the board
      ctx.translate(s.x, s.y);
      ctx.rotate((s.rotation * Math.PI) / 180);
      ctx.translate(-s.x, -s.y);
    }
    if (s.shape === "table") {
      drawTable(ctx, s, x, y, hh);
    } else if (s.shape === "frame") {
      ctx.fillStyle = s.fill === "none" ? "transparent" : s.fill === "solid" ? mix(c, 0.35) : mix(c, 0.08, 0.6);
      roundRect(ctx, x, y, s.w, s.h, 6);
      ctx.fill();
      ctx.strokeStyle = s.stroke === "none" ? "transparent" : mix(SHAPE_HEX[s.stroke ?? s.color], 0.55, 1);
      ctx.lineWidth = s.strokeWidth ?? 1.5;
      ctx.setLineDash(dash(s.strokeStyle, ctx.lineWidth));
      ctx.stroke();
      ctx.setLineDash([]);
      drawText(ctx, s.text, x + 2, y - 26, s.w, 22, { size: 15, family: s.fontFamily, weight: 650, color: "#cbd5e1", align: "left", valign: "middle" });
    } else if (s.shape === "sticky") {
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = STICKY_HEX[s.color];
      ctx.fillRect(x, y, s.w, hh);
      ctx.shadowColor = "transparent";
      text(17, x + 16, y + 16, s.w - 32, hh - 36, { color: INK_DARK, align: "left", valign: "top" });
    } else if (s.shape === "text") {
      text(18, x + 8, y + 6, s.w - 16, hh - 12, { color: c, align: "left", valign: "top" });
    } else if (s.shape === "image") {
      const img = images.get(s.id);
      if (img) ctx.drawImage(img, x, y, s.w, s.h);
    } else if (s.shape === "ink") {
      const pts = decodeInk(s.points, s.w, s.h);
      ctx.translate(x, y);
      ctx.strokeStyle = c;
      ctx.globalAlpha = s.brush === "marker" ? 0.45 : 1;
      ctx.lineWidth = s.strokeWidth ?? 3;
      ctx.stroke(new Path2D(inkPath(pts)));
    } else if (s.shape === "stamp") {
      ctx.font = `${Math.min(s.w, s.h) * 0.78}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(s.text, s.x, s.y);
    } else if (isGeo(s.shape)) {
      ctx.translate(x, y);
      const path = new Path2D(shapePath(s.shape, s.w, hh));
      const fill = s.fill ?? "tint";
      if (fill !== "none") {
        ctx.fillStyle = fill === "solid" ? c : mix(c, 0.16);
        ctx.fill(path);
      }
      if (s.stroke !== "none") {
        ctx.strokeStyle = SHAPE_HEX[s.stroke ?? s.color];
        ctx.lineWidth = s.strokeWidth ?? 2;
        ctx.setLineDash(dash(s.strokeStyle, ctx.lineWidth));
        ctx.stroke(path);
        ctx.setLineDash([]);
      }
      const [l, t, r, b] = TEXT_INSET[s.shape] ?? [0, 0, 0, 0];
      const ix = l * s.w + 14, iy = t * s.h + 12;
      text(16, ix, iy, s.w - ix - (r * s.w + 14), hh - iy - (b * s.h + 12), { color: fill === "solid" ? INK_DARK : undefined });
    }
    ctx.restore();
  }

  for (const e of scene.edges) {
    ctx.save();
    ctx.strokeStyle = e.color;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = e.width;
    ctx.stroke(new Path2D(e.d));
    ctx.restore();
  }

  for (const l of scene.links) {
    ctx.save();
    ctx.strokeStyle = l.color;
    ctx.fillStyle = l.color;
    ctx.lineWidth = l.width;
    if (l.dashed) ctx.setLineDash([8, 7]);
    ctx.stroke(new Path2D(l.path.d));
    ctx.setLineDash([]);
    const head = (p: { x: number; y: number }, d: { x: number; y: number }) => {
      const pts = arrowHeadAt(p, d, 10 + l.width * 1.5).split(" ").map((q) => q.split(",").map(Number) as [number, number]);
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.closePath();
      ctx.fill();
    };
    if (l.arrow === "end" || l.arrow === "both") head({ x: l.path.x2, y: l.path.y2 }, l.path.endDir);
    if (l.arrow === "start" || l.arrow === "both") head({ x: l.path.x1, y: l.path.y1 }, l.path.startDir);
    if (l.text) {
      ctx.font = `560 13px ${fontFamily(null)}`;
      const tw = Math.min(220, ctx.measureText(l.text).width) + 20;
      roundRect(ctx, l.path.mid.x - tw / 2, l.path.mid.y - 13, tw, 26, 9);
      ctx.fillStyle = BOARD_BG;
      ctx.fill();
      ctx.strokeStyle = l.color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      drawText(ctx, l.text, l.path.mid.x - tw / 2 + 10, l.path.mid.y - 13, tw - 20, 26, { size: 13, family: null, weight: 560, color: "#e2e8f0" });
    }
    ctx.restore();
  }

  for (const n of scene.nodes) {
    ctx.save();
    const x = n.x - n.w / 2, y = n.y - n.h / 2;
    const r = n.depth === 0 ? 22 : n.depth === 1 ? 14 : 11;
    roundRect(ctx, x, y, n.w, n.h, r);
    if (n.depth === 0) {
      const g = ctx.createLinearGradient(x, y, x + n.w, y + n.h);
      g.addColorStop(0, "#fdba74");
      g.addColorStop(1, "#f97316");
      ctx.fillStyle = g;
      ctx.fill();
    } else {
      ctx.fillStyle = n.depth === 1 ? mix(n.color, 0.16) : "rgba(15,23,42,0.75)";
      ctx.fill();
      ctx.strokeStyle = n.depth === 1 ? n.color : mix(n.color, 0.45, 1);
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    const size = n.fontSize ?? (n.depth === 0 ? 18 : n.depth === 1 ? 15 : 14);
    const px = n.depth === 0 ? 24 : n.depth === 1 ? 14 : 12;
    drawText(ctx, n.text, x + px, y, n.w - px * 2, n.h, {
      size, family: n.fontFamily, weight: n.depth === 0 ? 700 : n.depth === 1 ? 600 : 520, color: n.depth === 0 ? "#1c0f04" : "#e2e8f0", align: "left",
    });
    ctx.restore();
  }

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}
