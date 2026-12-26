import { type BoardItem, type BoardLink, type BoardShape, type ShapeColor, type ShapeKind, SHAPE_DEFAULT_COLOR, SHAPE_DEFAULT_SIZE, uuidv7 } from "@focusdeck/core";

export const BOARD_TEMPLATES = ["kanban", "retro", "swot", "flow", "week", "ideas"] as const;
export type BoardTemplate = (typeof BOARD_TEMPLATES)[number];

type Label = (key: string) => string;

/**
 * Ready-made boards built from frames, sticky notes, shapes and arrows, centred on `at`.
 * `L` gives the texts (in the user's language) for `mm.btpl.<template>.<key>`.
 */
export function buildTemplate(name: BoardTemplate, mapId: string, at: { x: number; y: number }, z0: number, L: Label): BoardItem[] {
  const out: BoardItem[] = [];
  let z = z0;
  const shape = (shape: ShapeKind, x: number, y: number, text: string, extra: Partial<BoardShape> = {}): BoardShape => {
    const s: BoardShape = {
      id: uuidv7(), mapId, kind: "shape", shape, x: Math.round(at.x + x), y: Math.round(at.y + y), ...SHAPE_DEFAULT_SIZE[shape],
      text, color: SHAPE_DEFAULT_COLOR[shape], fontFamily: shape === "sticky" ? "hand" : null, fontSize: null, z: z++, ...extra,
    };
    out.push(s);
    return s;
  };
  const frame = (x: number, y: number, w: number, h: number, title: string, color: ShapeColor = "gray") => shape("frame", x, y, title, { w, h, color });
  const sticky = (x: number, y: number, text: string, color: ShapeColor) => shape("sticky", x, y, text, { color });
  const link = (a: BoardShape, b: BoardShape, text = "", extra: Partial<BoardLink> = {}) =>
    out.push({ id: uuidv7(), mapId, kind: "link", fromId: a.id, toId: b.id, text, color: null, arrow: "end", dashed: false, route: "straight", width: 2, ...extra });
  const t = (k: string) => L(`mm.btpl.${name}.${k}`);

  switch (name) {
    case "kanban": {
      const cols: [string, ShapeColor, string[]][] = [
        [t("todo"), "blue", [t("card1"), t("card2")]],
        [t("doing"), "orange", [t("card3")]],
        [t("done"), "green", [t("card4")]],
      ];
      cols.forEach(([title, color, cards], i) => {
        const x = (i - 1) * 420;
        frame(x, 0, 380, 680, title, color);
        cards.forEach((c, j) => sticky(x, -200 + j * 210, c, color === "blue" ? "yellow" : color === "orange" ? "orange" : "green"));
      });
      break;
    }
    case "retro": {
      const cols: [string, ShapeColor][] = [[t("good"), "green"], [t("improve"), "orange"], [t("actions"), "blue"]];
      cols.forEach(([title, color], i) => {
        const x = (i - 1) * 440;
        frame(x, 0, 400, 640, title, color);
        sticky(x - 95, -180, t(`hint${i + 1}`), color);
        sticky(x + 95, -180, "", color);
      });
      break;
    }
    case "swot": {
      const cells: [string, ShapeColor, number, number][] = [
        [t("s"), "green", -1, -1], [t("w"), "red", 1, -1], [t("o"), "blue", -1, 1], [t("t"), "orange", 1, 1],
      ];
      for (const [title, color, sx, sy] of cells) {
        frame(sx * 300, sy * 230, 580, 440, title, color);
        sticky(sx * 300 - 160, sy * 230 - 60, "", color === "red" ? "pink" : color === "blue" ? "teal" : color === "green" ? "green" : "orange");
      }
      break;
    }
    case "flow": {
      const start = shape("ellipse", 0, -330, t("start"), { w: 180, h: 90, color: "green" });
      const step = shape("rect", 0, -170, t("step"), { color: "blue" });
      const q = shape("diamond", 0, 20, t("question"), { color: "orange", w: 220, h: 150 });
      const yes = shape("round", -260, 220, t("yes"), { color: "teal" });
      const no = shape("round", 260, 220, t("no"), { color: "pink" });
      const end = shape("ellipse", 0, 400, t("end"), { w: 180, h: 90, color: "red" });
      link(start, step);
      link(step, q);
      link(q, yes, t("yesLabel"), { route: "elbow" });
      link(q, no, t("noLabel"), { route: "elbow" });
      link(yes, end, "", { route: "elbow" });
      link(no, end, "", { route: "elbow" });
      break;
    }
    case "week": {
      const days = ["mon", "tue", "wed", "thu", "fri", "weekend"];
      const colors: ShapeColor[] = ["blue", "teal", "green", "yellow", "orange", "purple"];
      days.forEach((d, i) => {
        const x = ((i % 3) - 1) * 380, y = (Math.floor(i / 3) - 0.5) * 420;
        frame(x, y, 350, 390, t(d), colors[i]);
        sticky(x - 70, y - 60, "", colors[i]!);
      });
      break;
    }
    case "ideas": {
      const center = shape("round", 0, 0, t("topic"), { color: "orange", w: 240, h: 120, fill: "solid", fontSize: 24, bold: true });
      const colors: ShapeColor[] = ["yellow", "green", "blue", "pink", "purple", "teal"];
      colors.forEach((c, i) => {
        const a = (i / colors.length) * Math.PI * 2 - Math.PI / 2;
        const s = sticky(Math.cos(a) * 380, Math.sin(a) * 300, i === 0 ? t("first") : "", c);
        link(center, s, "", { route: "curved", arrow: "none", color: "gray" });
      });
      break;
    }
  }
  return out;
}
