import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import { outlineSize, parseOutline } from "@focusdeck/core";
import { Icon } from "../components/Icon";
import { MindMapEditor, MindMapPreview } from "../components/MindMapEditor";
import { createBoard, createItem, createMap, deleteMap, duplicateMap, useMindMap, useMindMaps } from "../data/mindmaps";
import { BOARD_TEMPLATES, type BoardTemplate, buildTemplate } from "../components/board/templates";
import { confirmDelete } from "../lib/confirm";

const TEMPLATES = ["blank", "brainstorm", "project", "swot", "week"] as const;
const MAX_IMPORT = 400;

export function MindMaps() {
  const { t, i18n } = useTranslation();
  const maps = useMindMaps();
  const nav = useNavigate();
  const [title, setTitle] = useState("");
  const [outline, setOutline] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);

  const make = async (tpl: (typeof TEMPLATES)[number]) => {
    if (busy) return;
    setBusy(true);
    try {
      const name = title.trim() || (tpl === "blank" ? t("mm.newMap") : t(`mm.tpl.${tpl}.title`));
      const parsed = tpl === "blank" ? [] : parseOutline(t(`mm.tpl.${tpl}.outline`));
      // a template's first line is its centre; the map's centre takes the chosen title instead
      const items = parsed.length === 1 ? parsed[0]!.children : parsed;
      nav(`/maps/${await createMap(name, items)}`);
    } finally {
      setBusy(false);
    }
  };

  const makeBoard = async () => {
    if (busy) return;
    setBusy(true);
    try {
      nav(`/maps/${await createBoard(title.trim() || t("mm.newBoard"))}`);
    } finally {
      setBusy(false);
    }
  };

  const makeBoardFrom = async (tpl: BoardTemplate) => {
    if (busy) return;
    setBusy(true);
    try {
      const id = await createBoard(title.trim() || t(`mm.btpl.${tpl}.title`));
      for (const it of buildTemplate(tpl, id, { x: 0, y: 0 }, 1, (k) => t(k))) await createItem(it);
      nav(`/maps/${id}`);
    } finally {
      setBusy(false);
    }
  };

  const items = outline == null ? [] : parseOutline(outline);
  const importOutline = async () => {
    if (!items.length || busy) return;
    setBusy(true);
    try {
      // one top-level line becomes the root; several become main branches under a new root
      const [rootText, children] = items.length === 1 ? [items[0]!.text, items[0]!.children] : [title.trim() || t("mm.newMap"), items];
      nav(`/maps/${await createMap(rootText, children)}`);
    } finally {
      setBusy(false);
    }
  };

  const fmt = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const shown = (maps ?? []).filter((m) => !q.trim() || m.title.toLowerCase().includes(q.trim().toLowerCase()) || [...m.nodes, ...m.shapes].some((n) => n.text.toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <section className="mm-list-page">
      <h1>{t("nav.maps")}</h1>

      <div className="panel mm-new">
        <div className="row">
          <input
            className="grow"
            placeholder={t("mm.titlePlaceholder")}
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void make("blank")}
            aria-label={t("mm.titlePlaceholder")}
          />
          <button className="btn primary" disabled={busy} onClick={() => void make("blank")}><Icon name="plus" size={18} />{t("mm.create")}</button>
          <button className="btn" disabled={busy} onClick={() => void makeBoard()} title={t("mm.blankBoardHint")}><Icon name="square" size={18} />{t("mm.blankBoard")}</button>
        </div>
        <div className="mm-templates">
          <span className="muted small">{t("mm.orStartFrom")}</span>
          {TEMPLATES.filter((x) => x !== "blank").map((tpl) => (
            <button key={tpl} className="chip" disabled={busy} onClick={() => void make(tpl)}>{t(`mm.tpl.${tpl}.title`)}</button>
          ))}
          <button className="chip" onClick={() => setOutline(outline == null ? "" : null)} aria-expanded={outline != null}><Icon name="note" size={15} />{t("mm.fromOutline")}</button>
        </div>
        <div className="mm-templates">
          <span className="muted small">{t("mm.boardTemplates")}</span>
          {BOARD_TEMPLATES.map((tpl) => (
            <button key={tpl} className="chip" disabled={busy} title={t(`mm.btpl.${tpl}.desc`)} onClick={() => void makeBoardFrom(tpl)}><Icon name="template" size={15} />{t(`mm.btpl.${tpl}.title`)}</button>
          ))}
        </div>
        {outline != null && (
          <div className="mm-import">
            <textarea rows={7} value={outline} onChange={(e) => setOutline(e.target.value)} placeholder={t("mm.outlinePlaceholder")} aria-label={t("mm.fromOutline")} />
            <div className="row">
              <span className="muted small grow">
                {items.length ? t("mm.outlineCount", { count: outlineSize(items) }) : t("mm.outlineHelp")}
                {outlineSize(items) > MAX_IMPORT && ` · ${t("mm.outlineTooBig", { max: MAX_IMPORT })}`}
              </span>
              <button className="btn sm primary" disabled={!items.length || busy || outlineSize(items) > MAX_IMPORT} onClick={() => void importOutline()}>{t("mm.createFromOutline")}</button>
            </div>
          </div>
        )}
      </div>

      {(maps?.length ?? 0) > 3 && (
        <input className="mm-search" placeholder={t("mm.search")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("mm.search")} />
      )}

      {maps && maps.length === 0 && (
        <div className="mm-emptystate">
          <Icon name="maps" size={34} />
          <p>{t("mm.empty")}</p>
        </div>
      )}

      <div className="mm-grid">
        {shown.map((m) => (
          <article key={m.id} className="mm-card">
            <Link to={`/maps/${m.id}`} className="mm-card-link" aria-label={m.title || t("mm.untitled")}>
              <MindMapPreview nodes={m.nodes} shapes={m.shapes} />
              <div className="mm-card-body">
                <strong>{m.title || t("mm.untitled")}</strong>
                <span className="muted small">{t("mm.nodeCount", { count: m.nodes.length + m.shapes.length })} · {fmt.format(new Date(m.updatedAt))}</span>
              </div>
            </Link>
            <div className="mm-card-actions">
              <button className="mm-card-btn" aria-label={t("mm.duplicate")} title={t("mm.duplicate")} onClick={() => void duplicateMap(m.id, t("mm.copySuffix"))}><Icon name="copy" size={17} /></button>
              <button
                className="mm-card-btn danger"
                aria-label={t("mm.deleteMap")}
                title={t("mm.deleteMap")}
                onClick={async () => {
                  if (await confirmDelete(t("mm.deleteConfirm", { title: m.title || t("mm.untitled") }), t("mm.delete"), t("common.cancel"), t("mm.deleteMap"))) await deleteMap(m.id);
                }}
              >
                <Icon name="trash" size={17} />
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function MindMapPage() {
  const { id = "" } = useParams();
  const { t } = useTranslation();
  const data = useMindMap(id);
  if (data === undefined) return null;
  if (!data.map) {
    return (
      <section>
        <p className="muted">{t("mm.notFound")}</p>
        <Link to="/maps" className="btn">{t("mm.back")}</Link>
      </section>
    );
  }
  return <MindMapEditor key={id} mapId={id} title={data.map.title} nodes={data.nodes} items={data.items} />;
}
