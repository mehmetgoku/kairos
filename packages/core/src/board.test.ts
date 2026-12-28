import { describe, expect, it } from "vitest";
import * as V3 from "./board";
import {
  type Box,
  type BoardLink,
  type BoardShape,
  arrowHead,
  boundaryPoint,
  clampFont,
  hitBox,
  linkEnds,
  linksTouching,
  parseLink,
  parseShape,
  resizeBox,
  rowKind,
  alignBoxes,
  cloneItems,
  decodeClip,
  decodeInk,
  distributeBoxes,
  encodeClip,
  encodeInk,
  insideFrame,
  linkPath,
  safeUrl,
  shapeBox,
  shapePath,
  simplifyLine,
  snapMove,
} from "./board";

const box = (x: number, y: number, w: number, h: number, outline: Box["outline"] = "rect"): Box => ({ x, y, w, h, outline });

describe("rows", () => {
  it("tells tree nodes, shapes and links apart", () => {
    expect(rowKind({ id: "a", parentId: null })).toBe("node");
    expect(rowKind({ id: "a", kind: "shape" })).toBe("shape");
    expect(rowKind({ id: "a", kind: "link" })).toBe("link");
  });

  it("repairs shapes from other devices: unknown kinds, sizes and fonts fall back to defaults", () => {
    const s = parseShape({ id: "s", kind: "shape", shape: "blob", w: 5, h: 1e9, x: "nope", color: "neon", fontFamily: "comic", fontSize: 999 })!;
    expect(s).toMatchObject({ shape: "rect", w: 40, h: 8000, x: 0, color: "blue", fontFamily: null, fontSize: 120 });
    expect(parseShape({ id: "n", parentId: null })).toBeNull();
  });

  it("links need two different ends", () => {
    expect(parseLink({ id: "l", kind: "link", fromId: "a", toId: "a" })).toBeNull();
    expect(parseLink({ id: "l", kind: "link", fromId: "a" })).toBeNull();
    expect(parseLink({ id: "l", kind: "link", fromId: "a", toId: "b", arrow: "weird" })).toMatchObject({ arrow: "end", dashed: false, color: null });
  });

  it("font sizes are clamped and rounded", () => {
    expect(clampFont(3)).toBe(8);
    expect(clampFont(15.6)).toBe(16);
    expect(clampFont(500)).toBe(120);
  });
});

describe("geometry", () => {
  it("finds the outline point of a rectangle, ellipse and diamond", () => {
    expect(boundaryPoint(box(0, 0, 100, 50), { x: 200, y: 0 })).toEqual({ x: 50, y: 0 });
    expect(boundaryPoint(box(0, 0, 100, 50), { x: 0, y: -200 })).toEqual({ x: 0, y: -25 });
    const e = boundaryPoint(box(0, 0, 100, 50, "ellipse"), { x: 100, y: 100 });
    expect((e.x * e.x) / 2500 + (e.y * e.y) / 625).toBeCloseTo(1);
    const d = boundaryPoint(box(0, 0, 100, 50, "diamond"), { x: 100, y: 100 });
    expect(Math.abs(d.x) / 50 + Math.abs(d.y) / 25).toBeCloseTo(1);
  });

  it("an arrow runs between the two outlines; overlapping boxes have none", () => {
    expect(linkEnds(box(0, 0, 100, 50), box(300, 0, 100, 50), 0)).toEqual({ x1: 50, y1: 0, x2: 250, y2: 0 });
    expect(linkEnds(box(0, 0, 100, 50), box(20, 0, 100, 50))).toBeNull();
  });

  it("arrow heads point along the line", () => {
    const [tip] = arrowHead(0, 0, 100, 0).split(" ");
    expect(tip).toBe("100,0");
  });

  it("hit-tests shapes by their outline", () => {
    expect(hitBox(box(0, 0, 100, 100, "ellipse"), { x: 48, y: 48 }, 0)).toBe(false); // corner of the bounding box
    expect(hitBox(box(0, 0, 100, 100), { x: 48, y: 48 }, 0)).toBe(true);
    expect(hitBox(box(0, 0, 100, 100, "diamond"), { x: 10, y: 10 }, 0)).toBe(true);
  });

  it("resizing keeps the opposite corner fixed and respects the minimum size", () => {
    expect(resizeBox({ x: 0, y: 0, w: 100, h: 100 }, "se", 20, 10)).toEqual({ x: 10, y: 5, w: 120, h: 110 });
    expect(resizeBox({ x: 0, y: 0, w: 100, h: 100 }, "nw", 20, 0)).toEqual({ x: 10, y: 0, w: 80, h: 100 });
    expect(resizeBox({ x: 0, y: 0, w: 100, h: 100 }, "se", -500, -500)).toMatchObject({ w: 40, h: 28 });
  });

  it("finds the links attached to deleted items", () => {
    const l = (id: string, fromId: string, toId: string) => parseLink({ id, kind: "link", fromId, toId })!;
    expect(linksTouching([l("1", "a", "b"), l("2", "c", "d")], new Set(["b"])).map((x) => x.id)).toEqual(["1"]);
  });
});

describe("board v2", () => {
  it("keeps only safe links and images, and drops style values it does not know", () => {
    expect(safeUrl("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    const s = parseShape({ id: "s", kind: "shape", shape: "image", src: "data:text/html;base64,AAAA", fill: "glitter", stroke: "none", strokeWidth: 99, url: "ftp://x", locked: true })!;
    expect(s).toMatchObject({ src: null, fill: null, stroke: "none", strokeWidth: 24, url: null, locked: true });
    expect(parseShape({ id: "i", kind: "shape", shape: "image", src: "data:image/png;base64,iVBORw0KGgo=" })!.src).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(parseLink({ id: "l", kind: "link", fromId: "a", toId: "b", route: "zigzag", width: 0 })).toMatchObject({ route: "straight", width: 1 });
  });

  it("polygon outlines: arrows stop at the edge and clicks inside hit", () => {
    const tri = shapeBox({ shape: "triangle", x: 0, y: 0, w: 100, h: 100 });
    // straight up from the centre meets the apex
    expect(boundaryPoint(tri, { x: 0, y: -500 }).y).toBeCloseTo(-50);
    expect(hitBox(tri, { x: 0, y: 30 })).toBe(true);
    expect(hitBox(tri, { x: -45, y: -45 }, 0)).toBe(false);
    expect(shapePath("hexagon", 100, 50)).toMatch(/^M25,0 L75,0 L100,25/);
    expect(shapePath("ellipse", 100, 50)).toContain("A50,25");
  });

  it("elbow and curved arrows leave through the facing sides", () => {
    const a = box(0, 0, 100, 50), b = box(300, 200, 100, 50);
    const e = linkPath(a, b, "elbow", 0)!;
    expect(e).toMatchObject({ x1: 50, y1: 0, x2: 250, y2: 200 });
    expect(e.d).toBe("M50,0 H150 V200 H250");
    expect(e.endDir).toEqual({ x: 1, y: 0 });
    const c = linkPath(a, b, "curved", 0)!;
    expect(c.d.startsWith("M50,0 C")).toBe(true);
    expect(linkPath(a, box(10, 0, 100, 50), "elbow")).toBeNull();
  });

  it("snaps edges and centres to nearby items and reports a guide", () => {
    const r = snapMove({ x: 103, y: 300, w: 100, h: 50 }, [{ x: 100, y: 0, w: 100, h: 50 }], 6);
    expect(r.dx).toBe(-3);
    expect(r.dy).toBe(0);
    expect(r.guides[0]).toMatchObject({ axis: "x" });
    expect(snapMove({ x: 150, y: 300, w: 10, h: 10 }, [{ x: 0, y: 0, w: 10, h: 10 }], 6)).toEqual({ dx: 0, dy: 0, guides: [] });
  });

  it("aligns and distributes", () => {
    const boxes = [
      { id: "a", x: 0, y: 0, w: 20, h: 20 },
      { id: "b", x: 100, y: 50, w: 40, h: 20 },
      { id: "c", x: 300, y: 10, w: 20, h: 20 },
    ];
    expect(alignBoxes(boxes, "left").map((b) => b.x)).toEqual([0, 10, 0]);
    expect(alignBoxes(boxes, "top").map((b) => b.y)).toEqual([0, 0, 0]);
    // span -10..310 = 320, sizes 80, two gaps of 120
    expect(distributeBoxes(boxes, "h").map((b) => b.x)).toEqual([0, 150, 300]);
  });

  it("frames hold the items whose centre is inside", () => {
    expect(insideFrame({ x: 0, y: 0, w: 200, h: 100 }, { x: 90, y: 40, w: 50, h: 50 })).toBe(true);
    expect(insideFrame({ x: 0, y: 0, w: 200, h: 100 }, { x: 120, y: 0, w: 10, h: 10 })).toBe(false);
  });

  it("drawings are simplified, stored in their own box and read back", () => {
    const line = Array.from({ length: 50 }, (_, i) => ({ x: i, y: 0 }));
    expect(simplifyLine(line, 0.5)).toHaveLength(2);
    const ink = encodeInk([{ x: 0, y: 0 }, { x: 100, y: 50 }], 4)!;
    expect(ink.w).toBe(108);
    const back = decodeInk(ink.points, ink.w, ink.h);
    expect(back[0]!.x).toBeCloseTo(4, 0);
    expect(back[1]!.y).toBeCloseTo(54, 0);
  });

  it("copies and pastes through text, with fresh ids and arrows between copies", () => {
    const s1 = parseShape({ id: "s1", kind: "shape", shape: "rect", x: 0, y: 0, w: 100, h: 50, groupId: "g" })!;
    const s2 = parseShape({ id: "s2", kind: "shape", shape: "rect", x: 200, y: 0, w: 100, h: 50, groupId: "g" })!;
    const l = parseLink({ id: "l", kind: "link", fromId: "s1", toId: "s2" })!;
    const stray = parseLink({ id: "l2", kind: "link", fromId: "s1", toId: "elsewhere" })!;
    const back = decodeClip(encodeClip([s1, s2, l, stray]))!;
    expect(back).toHaveLength(4);
    expect(decodeClip("hello")).toBeNull();
    let n = 0;
    const copy = cloneItems(back, "m2", { x: 1000, y: 1000 }, 5, () => `n${++n}`);
    expect(copy).toHaveLength(3);
    const [a, b, link] = copy as [BoardShape, BoardShape, BoardLink];
    expect([a.x, b.x, a.y]).toEqual([900, 1100, 1000]);
    expect(a.groupId).toBe(b.groupId);
    expect(a.groupId).not.toBe("g");
    expect(link).toMatchObject({ fromId: a.id, toId: b.id, mapId: "m2" });
  });
});

describe("board v3: rotation and tables", () => {
  const base = { id: "s", kind: "shape", mapId: "m", shape: "rect", x: 0, y: 0, w: 200, h: 100 };

  it("stores rotation in range and never on frames", () => {
    expect(V3.parseShape({ ...base, rotation: 270 })?.rotation).toBe(-90);
    expect(V3.parseShape({ ...base, rotation: 0 })?.rotation).toBeNull();
    expect(V3.parseShape({ ...base, shape: "frame", rotation: 30 })?.rotation).toBeNull();
    expect(V3.parseShape({ ...base, rotation: "x" })?.rotation).toBeNull();
  });

  it("hit tests and attaches arrows on the turned outline", () => {
    const b = V3.shapeBox({ shape: "rect", x: 0, y: 0, w: 200, h: 20, rotation: 90 });
    expect(V3.hitBox(b, { x: 0, y: 90 }, 0)).toBe(true); // now tall
    expect(V3.hitBox(b, { x: 90, y: 0 }, 0)).toBe(false);
    const p = V3.boundaryPoint(b, { x: 0, y: 500 });
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(100);
    expect(V3.aabb({ x: 0, y: 0, w: 200, h: 20, rot: 90 })).toMatchObject({ w: expect.closeTo(20), h: expect.closeTo(200) });
    expect(V3.boundsOf([{ x: 0, y: 0, w: 200, h: 20, rot: 90 }])).toMatchObject({ minY: expect.closeTo(-100), maxX: expect.closeTo(10) });
  });

  it("angles and snapping", () => {
    expect(V3.handleAngle({ x: 0, y: 0 }, { x: 0, y: -10 })).toBe(0);
    expect(V3.handleAngle({ x: 0, y: 0 }, { x: 10, y: 0 })).toBe(90);
    expect(V3.handleAngle({ x: 0, y: 0 }, { x: -10, y: 0 })).toBe(-90);
    expect(V3.snapAngle(92)).toBe(90);
    expect(V3.snapAngle(80)).toBe(80);
    expect(V3.snapAngle(37, 15)).toBe(30);
    expect(V3.normDeg(540)).toBe(180);
  });

  it("resizes a turned item along its own sides, keeping the opposite corner", () => {
    // turned 90°: its own "right" points down the screen
    const r = V3.resizeTurned({ x: 0, y: 0, w: 200, h: 100 }, 90, "se", 0, 50);
    expect(r.w).toBeCloseTo(250);
    expect(r.h).toBeCloseTo(100);
    // the nw corner (local -100,-50 → world 50,-100) stays put
    const nw = V3.rotatePoint(-r.w / 2, -r.h / 2, 90);
    expect(r.x + nw.x).toBeCloseTo(50);
    expect(r.y + nw.y).toBeCloseTo(-100);
  });

  it("tables: edit, add, remove, resize, round-trip", () => {
    let t = V3.newTable(2, 2);
    t = V3.setCell(t, 0, 1, "B");
    t = V3.addRow(t, 1);
    t = V3.addCol(t);
    expect(t.rows).toEqual([["", "B", ""], ["", "", ""], ["", "", ""]]);
    expect(t.cols.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    t = V3.removeCol(t, 0);
    t = V3.removeRow(t, 2);
    expect(t.rows).toEqual([["B", ""], ["", ""]]);
    const wide = V3.resizeCol(t, 0, 1000, 400);
    expect(wide.cols[1]! * 400).toBeCloseTo(V3.MIN_COL);
    const back = V3.parseTable(V3.encodeTable(wide));
    expect(back?.rows).toEqual(t.rows);
    expect(back?.header).toBe(true);
    expect(V3.removeRow(V3.newTable(1, 1), 0).rows.length).toBe(1);
  });

  it("tables: repairs stored cells and reads spreadsheet text", () => {
    const t = V3.parseTable(JSON.stringify({ r: [["a", 5], ["b"]], h: false, w: [1, -1] }));
    expect(t).toEqual({ rows: [["a", ""], ["b", ""]], header: false, cols: [0.5, 0.5] });
    expect(V3.parseTable("nope")).toBeNull();
    expect(V3.parseShape({ ...base, shape: "table", cells: "{bad" })?.cells).toBeNull();
    expect(V3.tableFromText("Name\tAge\nAda\t36\n")?.rows).toEqual([["Name", "Age"], ["Ada", "36"]]);
    expect(V3.tableFromText("just text")).toBeNull();
  });
});

describe("board v4: comments", () => {
  const base = { id: "c", kind: "shape", mapId: "m", shape: "comment", x: 10, y: 20 };

  it("parses comment fields only for comments", () => {
    const c = V3.parseShape({ ...base, thread: "[]", resolved: true, anchorId: "a", ox: 5, oy: -3 });
    expect(c).toMatchObject({ shape: "comment", resolved: true, anchorId: "a", ox: 5, oy: -3 });
    expect(V3.hasText("comment")).toBe(false);
    expect(V3.canRotate("comment")).toBe(false);
    expect(V3.parseShape({ ...base, shape: "rect", thread: "[]", anchorId: "a" })).not.toHaveProperty("anchorId");
  });

  it("threads: add, edit, delete, repair", () => {
    let m = V3.addMessage([], "1", "  hello ", 100);
    m = V3.addMessage(m, "2", "   ", 200); // empty: ignored
    m = V3.addMessage(m, "3", "reply", 300);
    expect(m.map((x) => x.text)).toEqual(["hello", "reply"]);
    m = V3.editMessage(m, "1", "hello there", 400);
    expect(m[0]).toEqual({ id: "1", text: "hello there", at: 100, edited: 400 });
    m = V3.deleteMessage(m, "3");
    expect(V3.parseThread(V3.encodeThread(m))).toEqual(m);
    expect(V3.parseThread(JSON.stringify([{ id: 1 }, { id: "x", text: "ok", at: 5 }, null]))).toEqual([{ id: "x", text: "ok", at: 5 }]);
    expect(V3.parseThread("nope")).toEqual([]);
  });

  it("pins follow their item, also when it turns", () => {
    const anchor = { x: 100, y: 100, rotation: 90 };
    const off = V3.commentOffset({ x: 100, y: 150 }, anchor); // below the centre on screen
    expect(off.ox).toBeCloseTo(50); // = to the item's own right, since it is turned 90°
    const moved = V3.commentPos({ x: 0, y: 0, ...off }, { x: 300, y: 300, rotation: 0 });
    expect(moved).toMatchObject({ x: 350, y: expect.closeTo(300) });
    expect(V3.commentPos({ x: 7, y: 8, ox: 1, oy: 1 }, null)).toEqual({ x: 7, y: 8 });
  });
});
