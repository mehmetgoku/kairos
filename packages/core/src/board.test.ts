import { describe, expect, it } from "vitest";
import {
  type Box,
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
} from "./board";

const box = (x: number, y: number, w: number, h: number, outline: Box["outline"] = "rect"): Box => ({ x, y, w, h, outline });

describe("rows", () => {
  it("tells tree nodes, shapes and links apart", () => {
    expect(rowKind({ id: "a", parentId: null })).toBe("node");
    expect(rowKind({ id: "a", kind: "shape" })).toBe("shape");
    expect(rowKind({ id: "a", kind: "link" })).toBe("link");
  });

  it("repairs shapes from other devices: unknown kinds, sizes and fonts fall back to defaults", () => {
    const s = parseShape({ id: "s", kind: "shape", shape: "hexagon", w: 5, h: 1e9, x: "nope", color: "neon", fontFamily: "comic", fontSize: 999 })!;
    expect(s).toMatchObject({ shape: "rect", w: 40, h: 4000, x: 0, color: "blue", fontFamily: null, fontSize: 120 });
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
