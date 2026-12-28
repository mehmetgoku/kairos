import { useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { type BoardShape, type CommentMsg, MAX_COMMENT_TEXT, addMessage, deleteMessage, editMessage, parseThread, uuidv7 } from "@focusdeck/core";
import { Icon } from "../Icon";

/** A comment thread next to its pin: the messages, a reply box, resolve and delete. */
export function CommentThread({ comment, style, when, onChange, onResolve, onDelete, onClose }: {
  comment: BoardShape;
  style: CSSProperties;
  when: (at: number) => string;
  onChange: (msgs: CommentMsg[]) => void;
  onResolve: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const msgs = parseThread(comment.thread);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => box.current?.focus({ preventScroll: true }), [comment.id]);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [msgs.length]);

  const send = () => {
    if (!draft.trim()) return;
    onChange(addMessage(msgs, uuidv7(), draft, Date.now()));
    setDraft("");
  };
  const saveEdit = () => {
    if (editing) onChange(editMessage(msgs, editing.id, editing.text, Date.now()));
    setEditing(null);
  };
  // Enter sends, Shift+Enter is a new line, Escape closes; keys never reach the board
  const keys = (e: ReactKeyboardEvent, enter: () => void, esc: () => void) => {
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      enter();
    } else if (e.key === "Escape") {
      e.preventDefault();
      esc();
    }
  };

  return (
    <div className="mm-ui mm-cmt" style={style} role="dialog" aria-label={t("mm.cmt.title")} onKeyDown={(e) => e.stopPropagation()}>
      <div className="mm-cmt-head">
        <span>{comment.resolved ? t("mm.cmt.resolvedTag") : t("mm.cmt.title")}</span>
        {msgs.length > 0 && (
          <button className="mm-icon" onClick={onResolve} title={comment.resolved ? t("mm.cmt.reopen") : t("mm.cmt.resolve")} aria-label={comment.resolved ? t("mm.cmt.reopen") : t("mm.cmt.resolve")} aria-pressed={!!comment.resolved}>
            <Icon name={comment.resolved ? "undo" : "check"} size={17} />
          </button>
        )}
        {msgs.length > 0 && <button className="mm-icon" onClick={onDelete} title={t("mm.cmt.deleteThread")} aria-label={t("mm.cmt.deleteThread")}><Icon name="trash" size={17} /></button>}
        <button className="mm-icon" onClick={onClose} title={t("mm.close")} aria-label={t("mm.close")}><Icon name="close" size={17} /></button>
      </div>
      {msgs.length > 0 && (
        <div className="mm-cmt-list" ref={list}>
          {msgs.map((m) => (
            <div key={m.id} className="mm-cmt-msg">
              <div className="mm-cmt-meta">
                <span>{when(m.at)}{m.edited ? ` · ${t("mm.cmt.edited")}` : ""}</span>
                {editing?.id !== m.id && (
                  <span className="mm-cmt-acts">
                    <button onClick={() => setEditing({ id: m.id, text: m.text })} aria-label={t("mm.edit")} title={t("mm.edit")}><Icon name="edit" size={14} /></button>
                    <button onClick={() => (msgs.length === 1 ? onDelete() : onChange(deleteMessage(msgs, m.id)))} aria-label={t("mm.delete")} title={t("mm.delete")}><Icon name="trash" size={14} /></button>
                  </span>
                )}
              </div>
              {editing?.id === m.id ? (
                <div className="mm-cmt-edit">
                  <textarea autoFocus value={editing.text} maxLength={MAX_COMMENT_TEXT} rows={3}
                    onChange={(e) => setEditing({ id: m.id, text: e.target.value })}
                    onKeyDown={(e) => keys(e, saveEdit, () => setEditing(null))} />
                  <div className="mm-cmt-row">
                    <button className="btn sm" onClick={() => setEditing(null)}>{t("common.cancel")}</button>
                    <button className="btn sm primary" disabled={!editing.text.trim()} onClick={saveEdit}>{t("mm.save")}</button>
                  </div>
                </div>
              ) : (
                <div className="mm-cmt-text">{m.text}</div>
              )}
            </div>
          ))}
        </div>
      )}
      {!comment.resolved && (
        <div className="mm-cmt-compose">
          <textarea ref={box} value={draft} maxLength={MAX_COMMENT_TEXT} rows={2}
            placeholder={msgs.length ? t("mm.cmt.reply") : t("mm.cmt.placeholder")}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => keys(e, send, onClose)} />
          <button className="mm-icon mm-cmt-send" disabled={!draft.trim()} onClick={send} aria-label={t("mm.cmt.send")} title={`${t("mm.cmt.send")} (Enter)`}><Icon name="send" size={17} /></button>
        </div>
      )}
    </div>
  );
}
