export interface Note {
  id: string;
  title: string;
  body: string; // markdown
  folder: string | null;
  tags: string[]; // derived from #hashtags in the body
  pinned: boolean;
  taskId: string | null;
  sessionId: string | null;
  createdAt: number;
  updatedAt: number;
}

// ---------- text helpers ----------

/** Lowercase, strip accents and fold Turkish dotted/dotless i so "Işık" matches "isik". */
export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ı/g, "i")
    .toLowerCase();
}

function stripCode(body: string): string {
  return body.replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ");
}

/** #tags in the body (not inside code, not headings like "# Title"). Lowercased, unique, sorted. */
export function extractHashtags(body: string): string[] {
  const out = new Set<string>();
  const re = /(^|[\s(])#([\p{L}\p{N}_/-]*[\p{L}_][\p{L}\p{N}_/-]*)/gu;
  for (const m of stripCode(body).matchAll(re)) out.add(m[2]!.toLocaleLowerCase("en"));
  return [...out].sort();
}

/** Title for a note: explicit title, else first non-empty line without markdown markers. */
export function deriveTitle(title: string, body: string): string {
  const t = title.trim();
  if (t) return t;
  for (const line of body.split("\n")) {
    const clean = line.replace(/^[#>\-*+\s\d.[\]x]+/i, "").trim();
    if (clean) return clean.slice(0, 80);
  }
  return "";
}

// ---------- search ----------

export interface SearchHit {
  note: Note;
  score: number;
}

/**
 * Every word must match somewhere (AND). Title hits weigh most, then tags, then body.
 * Empty query returns all notes with score 0.
 */
export function searchNotes(notes: Note[], query: string): SearchHit[] {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return notes.map((note) => ({ note, score: 0 }));
  const hits: SearchHit[] = [];
  for (const note of notes) {
    const title = normalizeText(note.title);
    const tags = note.tags.map(normalizeText);
    const body = normalizeText(note.body);
    let score = 0;
    let ok = true;
    for (const w of words) {
      const inTitle = title.includes(w);
      const inTags = tags.some((t) => t.includes(w));
      const inBody = body.includes(w);
      if (!inTitle && !inTags && !inBody) {
        ok = false;
        break;
      }
      if (inTitle) score += 5;
      if (inTags) score += 3;
      if (inBody) score += 1 + Math.min(3, body.split(w).length - 2) * 0.25;
    }
    if (ok) hits.push({ note, score });
  }
  return hits.sort((a, b) => b.score - a.score || b.note.updatedAt - a.note.updatedAt);
}

/** Short excerpt around the first query match. */
export function snippet(body: string, query: string, len = 120): string {
  const flat = body.replace(/\s+/g, " ").trim();
  const w = normalizeText(query).split(/\s+/).filter(Boolean)[0];
  if (!w) return flat.slice(0, len);
  // normalizeText preserves length for these scripts closely enough for an excerpt window
  const idx = normalizeText(flat).indexOf(w);
  if (idx < 0) return flat.slice(0, len);
  const start = Math.max(0, idx - 30);
  return (start > 0 ? "…" : "") + flat.slice(start, start + len);
}

/** Notes ordering: pinned first, then most recently edited. */
export function compareNotes(a: Note, b: Note): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  return b.updatedAt - a.updatedAt;
}

export function foldersOf(notes: Note[]): string[] {
  return [...new Set(notes.map((n) => n.folder).filter((f): f is string => !!f))].sort((a, b) => a.localeCompare(b));
}

export function tagCounts(notes: Note[]): [string, number][] {
  const m = new Map<string, number>();
  for (const n of notes) for (const t of n.tags) m.set(t, (m.get(t) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// ---------- markdown -> safe HTML ----------

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const SAFE_URL = /^(https?:\/\/|mailto:|\/|#)/i;

function inline(raw: string): string {
  const codes: string[] = [];
  // 1. pull out inline code first so its contents are never formatted
  let s = escapeHtml(raw).replace(/`([^`\n]+)`/g, (_, c: string) => {
    codes.push(`<code>${c}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  // 2. links (text and url are already escaped)
  s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_, text: string, url: string) => {
    const plain = url.replace(/&amp;/g, "&");
    return SAFE_URL.test(plain) ? `<a href="${url}" target="_blank" rel="noopener noreferrer">${text}</a>` : text;
  });
  // 3. emphasis
  s = s
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_\n]+)__/g, "<strong>$1</strong>")
    .replace(/~~([^~\n]+)~~/g, "<del>$1</del>")
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/(^|[^_\w])_([^_\n]+)_(?!\w)/g, "$1<em>$2</em>");
  // 4. hashtags become tag chips (not inside links/code placeholders)
  s = s.replace(/(^|[\s(])#([\p{L}\p{N}_/-]*[\p{L}_][\p{L}\p{N}_/-]*)/gu, '$1<span class="md-tag">#$2</span>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i: string) => codes[Number(i)]!);
}

/** Small, dependency-free Markdown renderer. All user text is HTML-escaped before any tag is added. */
export function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let taskIdx = 0;
  let i = 0;
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`);
    para = [];
  };

  while (i < lines.length) {
    const line = lines[i]!;
    const fence = /^```(\w*)\s*$/.exec(line);
    if (fence) {
      flush();
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i]!)) code.push(lines[i++]!);
      i++; // closing fence
      out.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }
    const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (h) {
      flush();
      out.push(`<h${h[1]!.length}>${inline(h[2]!)}</h${h[1]!.length}>`);
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      out.push("<hr>");
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      flush();
      const q: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i]!)) q.push(lines[i++]!.replace(/^>\s?/, ""));
      out.push(`<blockquote>${q.map(inline).join("<br>")}</blockquote>`);
      continue;
    }
    const ul = /^\s*[-*+]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (ul || ol) {
      flush();
      const ordered = !!ol;
      const items: string[] = [];
      while (i < lines.length) {
        const m = (ordered ? /^\s*\d+[.)]\s+(.*)$/ : /^\s*[-*+]\s+(.*)$/).exec(lines[i]!);
        if (!m) break;
        const task = !ordered ? /^\[([ xX])\]\s+(.*)$/.exec(m[1]!) : null;
        items.push(
          task
            ? `<li class="md-task"><input type="checkbox" data-task="${taskIdx++}"${task[1] !== " " ? " checked" : ""}> ${inline(task[2]!)}</li>`
            : `<li>${inline(m[1]!)}</li>`,
        );
        i++;
      }
      out.push(`<${ordered ? "ol" : "ul"}>${items.join("")}</${ordered ? "ol" : "ul"}>`);
      continue;
    }
    if (line.trim() === "") {
      flush();
      i++;
      continue;
    }
    para.push(line);
    i++;
  }
  flush();
  return out.join("\n");
}

/**
 * Flips the n-th "- [ ]" / "- [x]" item (counted in document order, skipping code fences)
 * so a click on a rendered checkbox can be written back to the Markdown source.
 */
export function toggleTaskItem(body: string, index: number): string {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  let inFence = false;
  let n = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (/^```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence || /^>\s?/.test(line)) continue;
    const m = /^(\s*[-*+]\s+\[)([ xX])(\]\s+.*)$/.exec(line);
    if (!m) continue;
    if (n++ === index) {
      lines[i] = `${m[1]}${m[2] === " " ? "x" : " "}${m[3]}`;
      break;
    }
  }
  return lines.join("\n");
}
