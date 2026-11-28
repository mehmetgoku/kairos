import { describe, expect, it } from "vitest";
import {
  type MindNode,
  branchPalette,
  canReparent,
  childrenMap,
  findRoot,
  layoutMindMap,
  mindMapToMarkdown,
  nextBranchColor,
  orderBetween,
  outlineSize,
  parseOutline,
  pathTo,
  sideOf,
  subtreeIds,
} from "./mindmap";

const n = (id: string, parentId: string | null, order = 1, extra: Partial<MindNode> = {}): MindNode => ({
  id, mapId: "m", parentId, text: id, color: null, side: null, order, collapsed: false, ...extra,
});

// root ─┬ a ─┬ a1
//       │    └ a2
//       ├ b
//       └ c
const MAP = [n("root", null), n("a", "root", 1), n("a1", "a", 1), n("a2", "a", 2), n("b", "root", 2), n("c", "root", 3)];

describe("tree", () => {
  it("finds the root and sorted children", () => {
    expect(findRoot(MAP)!.id).toBe("root");
    expect(childrenMap(MAP).get("root")!.map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(subtreeIds(MAP, "a")).toEqual(["a", "a1", "a2"]);
    expect(pathTo(MAP, "a2")).toEqual(["root", "a", "a2"]);
  });

  it("orphans (parent deleted elsewhere) and stray roots hang off the root instead of vanishing", () => {
    const kids = childrenMap([...MAP, n("orphan", "gone"), n("stray", null, 5)]);
    expect(kids.get("root")!.map((x) => x.id)).toEqual(expect.arrayContaining(["orphan", "stray"]));
  });

  it("a cycle from two concurrent moves is broken at the root", () => {
    const nodes = [n("root", null), n("x", "y"), n("y", "x")];
    expect(childrenMap(nodes).get("root")!.map((v) => v.id).sort()).toEqual(["x", "y"]);
    expect(subtreeIds(nodes, "root")).toHaveLength(3);
  });

  it("cannot move a node into its own subtree, nor move the root", () => {
    expect(canReparent(MAP, "a", "a1")).toBe(false);
    expect(canReparent(MAP, "a", "a")).toBe(false);
    expect(canReparent(MAP, "root", "b")).toBe(false);
    expect(canReparent(MAP, "a1", "b")).toBe(true);
  });

  it("orders between neighbours", () => {
    expect(orderBetween(undefined, undefined)).toBe(1);
    expect(orderBetween(2, undefined)).toBe(3);
    expect(orderBetween(undefined, 2)).toBe(1);
    expect(orderBetween(1, 2)).toBe(1.5);
  });
});

describe("layout", () => {
  const sizes = new Map(MAP.map((x) => [x.id, { w: 100, h: 40 }]));

  it("puts the root at the origin and balances main branches left and right", () => {
    const l = layoutMindMap(MAP, sizes);
    expect(l.placed.get("root")).toMatchObject({ x: 0, y: 0, depth: 0 });
    // a (2 children, taller) goes right; b goes to the shorter left side; c then balances right/left
    expect(sideOf(l, "a")).toBe("right");
    expect(sideOf(l, "b")).toBe("left");
    expect(l.placed.get("a1")!.x).toBeGreaterThan(l.placed.get("a")!.x);
    expect(l.placed.get("b")!.x).toBeLessThan(0);
    expect(l.edges).toHaveLength(5);
  });

  it("honours an explicit side", () => {
    const l = layoutMindMap(MAP.map((x) => (x.id === "a" ? { ...x, side: "left" as const } : x)), sizes);
    expect(sideOf(l, "a")).toBe("left");
    expect(l.placed.get("a1")!.x).toBeLessThan(l.placed.get("a")!.x);
  });

  it("children are stacked without overlapping and centred on their parent", () => {
    const l = layoutMindMap(MAP, sizes);
    const a = l.placed.get("a")!, a1 = l.placed.get("a1")!, a2 = l.placed.get("a2")!;
    expect(a2.y - a1.y).toBeGreaterThanOrEqual(40);
    expect((a1.y + a2.y) / 2).toBeCloseTo(a.y);
  });

  it("collapsed nodes hide their subtree", () => {
    const l = layoutMindMap(MAP.map((x) => (x.id === "a" ? { ...x, collapsed: true } : x)), sizes);
    expect(l.hidden).toEqual(new Set(["a1", "a2"]));
    expect(l.placed.has("a1")).toBe(false);
    expect(l.placed.get("a")!.childCount).toBe(2);
  });

  it("branch colours: each main branch gets its own, descendants inherit, explicit colours win", () => {
    const l = layoutMindMap(MAP.map((x) => (x.id === "a2" ? { ...x, color: "pink" as const } : x)), sizes);
    const [ca, cb] = [l.placed.get("a")!.color, l.placed.get("b")!.color];
    expect(ca).not.toBe(cb);
    expect(l.placed.get("a1")!.color).toBe(ca);
    expect(l.placed.get("a2")!.color).toBe("pink");
  });

  it("the tree sits where its root was moved to, and can be shifted while dragging", () => {
    const moved = MAP.map((x) => (x.id === "root" ? { ...x, x: 500, y: -200 } : x));
    const base = layoutMindMap(MAP, sizes);
    const l = layoutMindMap(moved, sizes);
    expect(l.placed.get("root")).toMatchObject({ x: 500, y: -200 });
    expect(l.placed.get("a1")!.x - base.placed.get("a1")!.x).toBeCloseTo(500);
    expect(l.placed.get("a1")!.y - base.placed.get("a1")!.y).toBeCloseTo(-200);
    expect(l.bounds.minX - base.bounds.minX).toBeCloseTo(500);
    expect(layoutMindMap(moved, sizes, undefined, { dx: 10, dy: 5 }).placed.get("root")).toMatchObject({ x: 510, y: -195 });
    expect(sideOf(l, "b")).toBe("left");
  });

  it("an empty map has no layout", () => {
    expect(layoutMindMap([], new Map()).rootId).toBeNull();
  });
});

describe("branch colours", () => {
  it("new branches take the least used colour, starting after the root's orange", () => {
    expect(nextBranchColor([])).toBe("amber");
    expect(nextBranchColor(["amber"])).toBe("lime");
    expect(nextBranchColor(["amber", "lime", "teal", "sky", "violet", "pink", "rose", "orange"])).toBe("amber");
    expect(branchPalette(7)).toBe("orange");
  });
});

describe("outline", () => {
  it("exports the map as an indented Markdown list", () => {
    expect(mindMapToMarkdown(MAP)).toBe("# root\n\n- a\n  - a1\n  - a2\n- b\n- c\n");
  });

  it("parses pasted lists with markers, tabs and headings", () => {
    const items = parseOutline("# Trip\n- Plan\n\t- Tickets\n    - Hotel\n* Pack\n1. Go\n");
    expect(items).toHaveLength(1);
    expect(items[0]!.text).toBe("Trip");
    expect(items[0]!.children.map((c) => c.text)).toEqual(["Plan", "Pack", "Go"]);
    expect(items[0]!.children[0]!.children.map((c) => c.text)).toEqual(["Tickets", "Hotel"]);
    expect(outlineSize(items)).toBe(6);
  });

  it("round-trips export → import", () => {
    const items = parseOutline(mindMapToMarkdown(MAP));
    expect(items[0]!.text).toBe("root");
    expect(items[0]!.children[0]!.children.map((c) => c.text)).toEqual(["a1", "a2"]);
  });
});
