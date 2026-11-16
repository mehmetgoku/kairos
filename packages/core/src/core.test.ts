import { describe, expect, it } from "vitest";
import { compareHlc, formatHlc, mergeChanges, parseHlc, receiveHlc, tickHlc, uuidv7 } from "./index";

describe("uuidv7", () => {
  it("has correct shape and version", () => {
    const id = uuidv7();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
  it("sorts by time", () => {
    expect(uuidv7(1_000) < uuidv7(2_000)).toBe(true);
    expect(uuidv7(1_700_000_000_000) < uuidv7(1_700_000_000_001)).toBe(true);
  });
});

describe("hlc", () => {
  const d = "dev1";
  it("round-trips", () => {
    const h = { ms: 1_700_000_000_000, counter: 3, device: d };
    expect(parseHlc(formatHlc(h))).toEqual(h);
  });
  it("tick is monotonic even if clock goes backwards", () => {
    const a = tickHlc({ ms: 5000, counter: 0, device: d }, 4000);
    const b = tickHlc(a, 4000);
    expect(compareHlc(formatHlc(a), formatHlc(b))).toBe(-1);
  });
  it("receive moves past both clocks", () => {
    const local = { ms: 5000, counter: 2, device: d };
    const remote = { ms: 5000, counter: 7, device: "dev2" };
    const r = receiveHlc(local, remote, 4000);
    expect(compareHlc(formatHlc(r), formatHlc(remote))).toBe(1);
  });
  it("a wider tolerance can be passed for merging clocks from other devices", () => {
    const r = receiveHlc({ ms: 0, counter: 0, device: d }, { ms: 5 * 60_000, counter: 0, device: "x" }, 0, 366 * 86_400_000);
    expect(r.ms).toBe(5 * 60_000);
  });
  it("rejects remote far in the future", () => {
    expect(() => receiveHlc({ ms: 0, counter: 0, device: d }, { ms: 10_000_000, counter: 0, device: "x" }, 0)).toThrow();
  });
});

describe("mergeChanges", () => {
  it("last writer wins per field", () => {
    const m = mergeChanges([
      { field: "title", value: "A", hlc: "0000000000001-00000-a" },
      { field: "title", value: "B", hlc: "0000000000002-00000-b" },
      { field: "done", value: true, hlc: "0000000000001-00000-a" },
    ]);
    expect(m).toEqual({ title: "B", done: true });
  });
  it("is order-independent", () => {
    const c = [
      { field: "x", value: 1, hlc: "0000000000003-00000-a" },
      { field: "x", value: 2, hlc: "0000000000002-00000-b" },
    ];
    expect(mergeChanges(c)).toEqual(mergeChanges([...c].reverse()));
  });
});
