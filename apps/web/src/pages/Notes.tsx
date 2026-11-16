import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { compareNotes, deriveTitle, foldersOf, markdownToHtml, searchNotes, snippet, tagCounts, toggleTaskItem, type Note } from "@focusdeck/core";
import { Icon } from "../components/Icon";
import { confirmDelete } from "../lib/confirm";
import { addNote, deleteNote, getSession, saveNote, setPinned, useNotes, type NoteDraft } from "../data/notes";
import { useTasks } from "../data/tasks";

const SAVE_DELAY = 500;

export function Notes() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const notes = useNotes();
  const tasks = useTasks() ?? [];
  const all = notes ?? [];

  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState<string | "all">("all");
  const [tag, setTag] = useState<string | null>(null);
  const taskFilter = params.get("task");
  const [selected, setSelected] = useState<string | null>(params.get("note"));
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [draft, setDraft] = useState<NoteDraft | null>(null);
  const [status, setStatus] = useState<"saved" | "saving">("saved");
  const [sessionInfo, setSessionInfo] = useState<string | null>(null);

  // ---- autosave: debounce, and flush when switching notes / leaving ----
  const pending = useRef<{ id: string; draft: NoteDraft } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    pending.current = null;
    if (p) void saveNote(p.id, p.draft).then(() => setStatus("saved"));
  };
  useEffect(() => flush, []); // flush on unmount

  function edit(patch: Partial<NoteDraft>) {
    if (!selected || !draft) return;
    const next = { ...draft, ...patch };
    setDraft(next);
    setStatus("saving");
    pending.current = { id: selected, draft: next };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY);
  }

  // load the draft only when the selection changes (not on every live-query update)
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (selected === loadedFor.current) return;
    flush();
    const n = all.find((x) => x.id === selected);
    if (selected && !n) return; // list still loading
    loadedFor.current = selected;
    setDraft(n ? { title: n.title, body: n.body, folder: n.folder, taskId: n.taskId, sessionId: n.sessionId } : null);
    setSessionInfo(null);
    if (n?.sessionId) void getSession(n.sessionId).then((s) => s && setSessionInfo(`${new Date(s.startedAt).toLocaleString(i18n.language)} · ${Math.round(s.actualSec / 60)} ${t("timer.min")}`));
    setStatus("saved");
  }, [selected, all.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const folders = useMemo(() => foldersOf(all), [all]);
  const tags = useMemo(() => tagCounts(all).slice(0, 12), [all]);
  const taskCount = (id: string) => all.filter((n) => n.taskId === id).length;
  void taskCount;

  const visible = useMemo(() => {
    let list = all;
    if (folder !== "all") list = list.filter((n) => n.folder === folder);
    if (tag) list = list.filter((n) => n.tags.includes(tag));
    if (taskFilter) list = list.filter((n) => n.taskId === taskFilter);
    const hits = searchNotes(list, query);
    return query.trim() ? hits.map((h) => h.note) : hits.map((h) => h.note).sort(compareNotes);
  }, [all, folder, tag, taskFilter, query]);

  async function create() {
    flush();
    const row = await addNote({ folder: folder === "all" ? null : folder, taskId: taskFilter });
    setSelected(row.id);
    setMode("edit");
  }

  const current = all.find((n) => n.id === selected);
  const filterTask = tasks.find((x) => x.id === taskFilter);
  const html = useMemo(() => (draft ? markdownToHtml(draft.body) : ""), [draft?.body]); // eslint-disable-line react-hooks/exhaustive-deps

  function renderItem(n: Note) {
    const title = deriveTitle(n.title, n.body) || t("notes.untitled");
    return (
      <li key={n.id} className={n.id === selected ? "note-item on" : "note-item"}>
        <button onClick={() => { flush(); setSelected(n.id); }}>
          <span className="note-title">{n.pinned && <Icon name="pin" size={14} className="pin" />}{title}</span>
          <span className="muted small note-snippet">{snippet(n.body, query, 90) || "—"}</span>
          <span className="note-meta muted small">
            {new Date(n.updatedAt).toLocaleDateString(i18n.language)}
            {n.folder && <><Icon name="folder" size={12} />{n.folder}</>}
            {n.taskId && <Icon name="tasks" size={12} />}
            {n.sessionId && <Icon name="pomodoro" size={12} />}
          </span>
        </button>
      </li>
    );
  }

  return (
    <section className="notes">
      <aside className="notes-side">
        <div className="row between">
          <h1 className="notes-h">{t("nav.notes")}</h1>
          <button className="btn primary sm" onClick={() => void create()}><Icon name="plus" size={16} />{t("notes.new")}</button>
        </div>
        <input type="search" className="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("notes.search")} aria-label={t("notes.search")} />
        {taskFilter && (
          <div className="row small">
            <span className="badge"><Icon name="tasks" size={12} />{filterTask?.title ?? t("notes.linkedTask")}</span>
            <button className="icon" aria-label={t("notes.clearFilter")} onClick={() => { params.delete("task"); setParams(params); }}><Icon name="x" size={16} /></button>
          </div>
        )}
        <div className="chips">
          <button className={folder === "all" ? "chip on" : "chip"} onClick={() => setFolder("all")}>{t("notes.allFolders")}</button>
          {folders.map((f) => <button key={f} className={folder === f ? "chip on" : "chip"} onClick={() => setFolder(f)}><Icon name="folder" size={14} />{f}</button>)}
        </div>
        {tags.length > 0 && (
          <div className="chips">
            {tags.map(([name, n]) => (
              <button key={name} className={tag === name ? "chip on" : "chip"} onClick={() => setTag(tag === name ? null : name)}>#{name} <span className="count">{n}</span></button>
            ))}
          </div>
        )}
        {visible.length === 0 && <p className="muted">{query ? t("notes.noResults") : t("notes.empty")}</p>}
        <ul className="note-list">{visible.map(renderItem)}</ul>
      </aside>

      <div className="notes-main">
        {!current || !draft ? (
          <p className="muted">{t("notes.pick")}</p>
        ) : (
          <>
            <div className="row">
              <input className="note-title-input grow" value={draft.title} onChange={(e) => edit({ title: e.target.value })} placeholder={deriveTitle("", draft.body) || t("notes.titlePlaceholder")} maxLength={160} />
              <span className="muted small" aria-live="polite">{status === "saving" ? t("notes.saving") : t("notes.saved")}</span>
            </div>
            <div className="row">
              <div className="tabs">
                <button className={mode === "edit" ? "tab active" : "tab"} onClick={() => setMode("edit")}>{t("notes.edit")}</button>
                <button className={mode === "preview" ? "tab active" : "tab"} onClick={() => setMode("preview")}>{t("notes.preview")}</button>
              </div>
              <input list="folder-list" className="folder-input" value={draft.folder ?? ""} onChange={(e) => edit({ folder: e.target.value.trim() ? e.target.value : null })} placeholder={t("notes.folder")} maxLength={40} aria-label={t("notes.folder")} />
              <datalist id="folder-list">{folders.map((f) => <option key={f} value={f} />)}</datalist>
              <select value={draft.taskId ?? ""} onChange={(e) => edit({ taskId: e.target.value || null })} aria-label={t("notes.linkedTask")}>
                <option value="">{t("notes.noTask")}</option>
                {tasks.filter((x) => x.status === "todo" || x.id === draft.taskId).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
              </select>
              <button className="btn sm" onClick={() => void setPinned(current.id, !current.pinned)}>{current.pinned ? t("notes.unpin") : t("notes.pin")}</button>
              <button className="btn sm danger" onClick={() => void confirmDelete(t("notes.confirmDelete"), t("notes.delete"), t("common.cancel"), t("common.areYouSure")).then((ok) => { if (!ok) return; pending.current = null; void deleteNote(current.id).then(() => { loadedFor.current = null; setSelected(null); setDraft(null); }); })}>{t("notes.delete")}</button>
            </div>
            {sessionInfo && <p className="muted small"><Icon name="pomodoro" size={14} className="inline-ic" /> {t("notes.fromSession")}: {sessionInfo}</p>}
            {mode === "edit" ? (
              <textarea className="note-body" value={draft.body} onChange={(e) => edit({ body: e.target.value })} placeholder={t("notes.bodyPlaceholder")} spellCheck />
            ) : (
              <div
                className="md"
                onClick={(e) => {
                  const el = e.target as HTMLElement;
                  if (el instanceof HTMLInputElement && el.dataset.task != null) edit({ body: toggleTaskItem(draft.body, Number(el.dataset.task)) });
                }}
                dangerouslySetInnerHTML={{ __html: html || `<p class="muted">${t("notes.emptyPreview")}</p>` }} />
            )}
            {current.tags.length > 0 && <div className="chips">{current.tags.map((x) => <span key={x} className="badge">#{x}</span>)}</div>}
          </>
        )}
      </div>
    </section>
  );
}
