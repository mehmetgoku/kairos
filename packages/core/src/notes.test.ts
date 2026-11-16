import { describe, expect, it } from "vitest";
import { type Note, toggleTaskItem, compareNotes, deriveTitle, extractHashtags, foldersOf, markdownToHtml, normalizeText, searchNotes, snippet, tagCounts } from "./index";

const mk = (o: Partial<Note>): Note => ({
  id: "n", title: "", body: "", folder: null, tags: [], pinned: false, taskId: null, sessionId: null, createdAt: 1, updatedAt: 1, ...o,
});

describe("hashtags & titles", () => {
  it("extracts tags but not headings, numbers or code", () => {
    const body = "# Heading\nWork on #thesis and #Deep-Work.\nissue #12 is not a tag\n`#incode` and\n```\n#fenced\n```\n(#üniversite)";
    expect(extractHashtags(body)).toEqual(["deep-work", "thesis", "üniversite"]);
  });
  it("derives title from the first meaningful line", () => {
    expect(deriveTitle("", "\n\n## Meeting notes\nmore")).toBe("Meeting notes");
    expect(deriveTitle("  Mine ", "x")).toBe("Mine");
    expect(deriveTitle("", "- [ ] buy milk")).toBe("buy milk");
    expect(deriveTitle("", "")).toBe("");
  });
});

describe("search", () => {
  const notes = [
    mk({ id: "a", title: "Işık hızı", body: "physics", updatedAt: 1 }),
    mk({ id: "b", title: "Shopping", body: "milk and light", tags: ["errands"], updatedAt: 2 }),
    mk({ id: "c", title: "Light notes", body: "isik ve gölge", updatedAt: 3 }),
  ];
  it("folds Turkish characters", () => {
    expect(normalizeText("Işık ÇAĞRI")).toBe("isik cagri");
    expect(searchNotes(notes, "isik").map((h) => h.note.id)).toContain("a");
    expect(searchNotes(notes, "GOLGE").map((h) => h.note.id)).toEqual(["c"]);
  });
  it("requires all words and ranks title hits first", () => {
    expect(searchNotes(notes, "light").map((h) => h.note.id)).toEqual(["c", "b"]);
    expect(searchNotes(notes, "light milk").map((h) => h.note.id)).toEqual(["b"]);
    expect(searchNotes(notes, "zzz")).toEqual([]);
  });
  it("matches tags", () => {
    expect(searchNotes(notes, "errands").map((h) => h.note.id)).toEqual(["b"]);
  });
  it("empty query returns everything", () => {
    expect(searchNotes(notes, "  ")).toHaveLength(3);
  });
  it("snippet centers on the match", () => {
    const s = snippet("x ".repeat(100) + "needle in a haystack " + "y ".repeat(100), "needle", 60);
    expect(s).toContain("needle");
    expect(s.startsWith("…")).toBe(true);
  });
});

describe("ordering & grouping", () => {
  it("pinned first, then newest", () => {
    const l = [mk({ id: "old", updatedAt: 1 }), mk({ id: "new", updatedAt: 9 }), mk({ id: "pin", updatedAt: 0, pinned: true })];
    expect(l.sort(compareNotes).map((n) => n.id)).toEqual(["pin", "new", "old"]);
  });
  it("folders and tag counts", () => {
    const l = [mk({ folder: "Work", tags: ["a", "b"] }), mk({ folder: "Work", tags: ["a"] }), mk({ folder: "Home" })];
    expect(foldersOf(l)).toEqual(["Home", "Work"]);
    expect(tagCounts(l)).toEqual([["a", 2], ["b", 1]]);
  });
});

describe("markdown", () => {
  it("renders basics", () => {
    const h = markdownToHtml("# Title\n\nSome **bold**, *it*, `code` and ~~gone~~.\n\n- a\n- b\n\n1. x\n2. y\n\n> quote\n\n---");
    expect(h).toContain("<h1>Title</h1>");
    expect(h).toContain("<strong>bold</strong>");
    expect(h).toContain("<em>it</em>");
    expect(h).toContain("<code>code</code>");
    expect(h).toContain("<del>gone</del>");
    expect(h).toContain("<ul><li>a</li><li>b</li></ul>");
    expect(h).toContain("<ol><li>x</li><li>y</li></ol>");
    expect(h).toContain("<blockquote>quote</blockquote>");
    expect(h).toContain("<hr>");
  });
  it("renders task lists and tag chips", () => {
    const h = markdownToHtml("- [x] done\n- [ ] todo\n\nabout #thesis");
    expect(h).toContain('<input type="checkbox" data-task="0" checked>');
    expect(h).toContain('<input type="checkbox" data-task="1">');
    expect(h).toContain('<span class="md-tag">#thesis</span>');
  });
  it("escapes raw HTML and scripts", () => {
    const h = markdownToHtml('<script>alert(1)</script> <img src=x onerror=alert(1)> **<b>x</b>**');
    expect(h).not.toContain("<script");
    expect(h).not.toContain("<img");
    expect(h).toContain("&lt;script&gt;");
  });
  it("blocks dangerous link schemes and attribute breakout", () => {
    expect(markdownToHtml("[x](javascript:alert(1))")).not.toContain("href");
    expect(markdownToHtml("[x](data:text/html;base64,AAA)")).not.toContain("href");
    const h = markdownToHtml('[x](https://a.com/"onmouseover="alert(1))');
    expect(h).not.toContain('"onmouseover');
    expect(markdownToHtml("[ok](https://example.com)")).toContain('href="https://example.com"');
  });
  it("keeps code fences literal", () => {
    const h = markdownToHtml("```js\n<b>**x**</b>\n```");
    expect(h).toContain("<pre><code>&lt;b&gt;**x**&lt;/b&gt;</code></pre>");
  });
  it("code spans are not formatted", () => {
    expect(markdownToHtml("`**no**`")).toContain("<code>**no**</code>");
  });
});

describe("toggleTaskItem", () => {
  const body = "- [ ] a\n- [x] b\n\n```\n- [ ] in code\n```\n> - [ ] quoted\n* [ ] c";
  it("toggles by document order and skips code and quotes", () => {
    expect(toggleTaskItem(body, 0).split("\n")[0]).toBe("- [x] a");
    expect(toggleTaskItem(body, 1).split("\n")[1]).toBe("- [ ] b");
    expect(toggleTaskItem(body, 2).split("\n")[7]).toBe("* [x] c");
  });
  it("matches the indices the renderer emits", () => {
    const html = markdownToHtml(body);
    expect([...html.matchAll(/data-task="(\d+)"/g)].map((m) => m[1])).toEqual(["0", "1", "2"]);
  });
  it("out of range changes nothing", () => {
    expect(toggleTaskItem(body, 9)).toBe(body);
  });
});
