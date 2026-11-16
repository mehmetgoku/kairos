import { useLiveQuery } from "dexie-react-hooks";
import { type Note, extractHashtags } from "@focusdeck/core";
import { db } from "./db";
import { repo } from "./index-repo";

function toNote(r: Record<string, unknown>): Note {
  return {
    id: r.id as string,
    title: (r.title as string) ?? "",
    body: (r.body as string) ?? "",
    folder: (r.folder as string | null) ?? null,
    tags: (r.tags as string[]) ?? [],
    pinned: Boolean(r.pinned),
    taskId: (r.taskId as string | null) ?? null,
    sessionId: (r.sessionId as string | null) ?? null,
    createdAt: r.createdAt as number,
    updatedAt: r.updatedAt as number,
  };
}

export function useNotes(): Note[] | undefined {
  return useLiveQuery(async () => (await db.notes.filter((r) => r.deletedAt == null).toArray()).map(toNote), []);
}

export interface NoteDraft {
  title: string;
  body: string;
  folder: string | null;
  taskId: string | null;
  sessionId?: string | null;
}

export async function addNote(d: Partial<NoteDraft> = {}) {
  const body = d.body ?? "";
  return repo.create("notes", {
    title: d.title ?? "",
    body,
    folder: d.folder ?? null,
    tags: extractHashtags(body),
    pinned: false,
    taskId: d.taskId ?? null,
    sessionId: d.sessionId ?? null,
  });
}

/** Saves edits; tags are always re-derived from the body. Only changed fields hit the change log. */
export function saveNote(id: string, d: NoteDraft) {
  return repo.update("notes", id, { title: d.title, body: d.body, folder: d.folder, taskId: d.taskId, tags: extractHashtags(d.body) });
}

export const setPinned = (id: string, pinned: boolean) => repo.update("notes", id, { pinned });
export const deleteNote = (id: string) => repo.remove("notes", id);

export async function getSession(id: string) {
  const r = await db.sessions.get(id);
  return r ? { startedAt: r.startedAt as number, actualSec: r.actualSec as number } : null;
}
