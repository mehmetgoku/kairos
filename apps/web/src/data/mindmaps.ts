import { useLiveQuery } from "dexie-react-hooks";
import { type MindColor, type MindNode, type OutlineItem, type Side, MIND_COLORS, branchPalette } from "@focusdeck/core";
import { db } from "./db";
import { repo } from "./index-repo";

export const MAX_NODE_TEXT = 500;

const COLORS = new Set<string>(MIND_COLORS);

export function toMindNode(r: Record<string, unknown>): MindNode {
  return {
    id: r.id as string,
    mapId: r.mapId as string,
    parentId: (r.parentId as string | null) ?? null,
    text: typeof r.text === "string" ? r.text : "",
    color: COLORS.has(r.color as string) ? (r.color as MindColor) : null,
    side: r.side === "left" || r.side === "right" ? (r.side as Side) : null,
    order: typeof r.order === "number" ? r.order : 0,
    collapsed: Boolean(r.collapsed),
  };
}

export interface MapSummary {
  id: string;
  title: string;
  updatedAt: number;
  nodes: MindNode[];
}

/** All maps with their nodes (for the list and its previews), most recently edited first. */
export function useMindMaps(): MapSummary[] | undefined {
  return useLiveQuery(async () => {
    const [maps, nodes] = await Promise.all([
      db.mindmaps.filter((r) => r.deletedAt == null).toArray(),
      db.mind_nodes.filter((r) => r.deletedAt == null).toArray(),
    ]);
    const byMap = new Map<string, { nodes: MindNode[]; last: number }>();
    for (const r of nodes) {
      const e = byMap.get(r.mapId as string) ?? { nodes: [], last: 0 };
      e.nodes.push(toMindNode(r));
      e.last = Math.max(e.last, (r.updatedAt as number) ?? 0);
      byMap.set(r.mapId as string, e);
    }
    return maps
      .map((m) => {
        const e = byMap.get(m.id);
        return { id: m.id, title: (m.title as string) ?? "", updatedAt: Math.max((m.updatedAt as number) ?? 0, e?.last ?? 0), nodes: e?.nodes ?? [] };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, []);
}

export function useMindMap(mapId: string) {
  return useLiveQuery(async () => {
    const map = await db.mindmaps.get(mapId);
    if (!map || map.deletedAt != null) return { map: null, nodes: [] as MindNode[] };
    const rows = await db.mind_nodes.where("mapId").equals(mapId).filter((r) => r.deletedAt == null).toArray();
    return { map: { id: map.id, title: (map.title as string) ?? "" }, nodes: rows.map(toMindNode) };
  }, [mapId]);
}

export async function createNode(mapId: string, parentId: string | null, order: number, text = "", side: Side | null = null, color: MindColor | null = null, id?: string) {
  const row = await repo.create("mind_nodes", { ...(id ? { id } : {}), mapId, parentId, text: text.slice(0, MAX_NODE_TEXT), color, side, order, collapsed: false });
  return row.id;
}

/** A new map with its root node, optionally filled from an outline (a template or pasted list). */
export async function createMap(title: string, outline: OutlineItem[] = []): Promise<string> {
  const clean = title.trim().slice(0, MAX_NODE_TEXT);
  const map = await repo.create("mindmaps", { title: clean });
  const rootId = await createNode(map.id, null, 1, clean);
  const add = async (parent: string, items: OutlineItem[]) => {
    let order = 1;
    for (const it of items) {
      // main branches alternate right/left and keep their side as the map grows
      const main = parent === rootId;
      const side = main ? (order % 2 === 1 ? "right" : "left") : null;
      const id = await createNode(map.id, parent, order, it.text, side, main ? branchPalette(order - 1) : null);
      order++;
      await add(id, it.children);
    }
  };
  await add(rootId, outline);
  return map.id;
}

export type NodePatch = Partial<Pick<MindNode, "parentId" | "text" | "color" | "side" | "order" | "collapsed">> & { deletedAt?: number | null };

export const patchNode = (id: string, patch: NodePatch) => repo.update("mind_nodes", id, patch);

export async function setMapTitle(mapId: string, title: string) {
  await repo.update("mindmaps", mapId, { title: title.trim().slice(0, MAX_NODE_TEXT) });
}

export async function deleteMap(mapId: string) {
  const nodes = await db.mind_nodes.where("mapId").equals(mapId).filter((r) => r.deletedAt == null).toArray();
  for (const n of nodes) await repo.remove("mind_nodes", n.id);
  await repo.remove("mindmaps", mapId);
}

export async function duplicateMap(mapId: string, suffix: string): Promise<string | null> {
  const map = await db.mindmaps.get(mapId);
  if (!map) return null;
  const nodes = (await db.mind_nodes.where("mapId").equals(mapId).filter((r) => r.deletedAt == null).toArray()).map(toMindNode);
  const copy = await repo.create("mindmaps", { title: `${(map.title as string) ?? ""} ${suffix}`.trim() });
  const ids = new Map<string, string>();
  // parents before children so every copied node can point at its copied parent
  const pending = [...nodes];
  while (pending.length) {
    const i = pending.findIndex((n) => n.parentId == null || ids.has(n.parentId) || !nodes.some((m) => m.id === n.parentId));
    const n = pending.splice(i === -1 ? 0 : i, 1)[0]!;
    const parent = n.parentId == null ? null : (ids.get(n.parentId) ?? null);
    const text = n.parentId == null ? `${n.text} ${suffix}`.trim() : n.text;
    ids.set(n.id, await createNode(copy.id, parent, n.order, text, n.side, n.color));
    if (n.collapsed) await patchNode(ids.get(n.id)!, { collapsed: true });
  }
  return copy.id;
}
