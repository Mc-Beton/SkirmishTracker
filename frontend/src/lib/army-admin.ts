// Point costs managed by the admin (/admin/costs, API /api/admin/army): current characters and upgrades,
// and errata – change sets that apply at once (a fix) or on their effective date (a seasonal errata).
import type { ArmyFaction } from "@/lib/warbands";

export type Kind = "UNIT" | "ITEM";
export type AdminUnit = {
  code: string;
  name: string;
  points: number;
  lists: string[];
  retired: boolean;
  /** Added in the panel (not in the imported spreadsheet). */
  custom: boolean;
  /** Has stats for the online table (tools/make_profiles.py). */
  hasProfile: boolean;
};
export type AdminItem = {
  code: string;
  name: string;
  points: number;
  reducedPoints: number | null;
  reducedNotePl: string | null;
  reducedNoteEn: string | null;
  limit: number | null;
  lists: string[];
  retired: boolean;
  custom: boolean;
};
/** A patch: only the fields that are set change. `reduced.points` null removes the cheaper cost, `limit.value` null the limit. */
export type ArmyChange = {
  kind: Kind;
  code: string | null;
  create: boolean;
  name: string | null;
  points: number | null;
  reduced: { points: number | null; notePl: string | null; noteEn: string | null } | null;
  limit: { value: number | null } | null;
  lists: string[] | null;
  retired: boolean | null;
};
export type ErrataStatus = "SCHEDULED" | "APPLIED" | "CANCELLED";
export type Errata = {
  id: string;
  title: string;
  note: string | null;
  effectiveAt: string;
  status: ErrataStatus;
  changes: ArmyChange[];
  createdByName: string | null;
  createdAt: string;
  appliedAt: string | null;
  flaggedLists: number | null;
};
export type ArmyAdminView = { factions: ArmyFaction[]; units: AdminUnit[]; items: AdminItem[]; errata: Errata[] };

export const MAX_POINTS = 500;
export const MAX_LIMIT = 50;
export const MAX_NAME = 80;
export const MAX_REDUCED_NOTE = 200;

/** Unsaved edit of an existing entry; a missing field = unchanged. Items also use the reduced cost and the limit. */
export type EntryEdit = {
  name?: string;
  points?: number;
  lists?: string[];
  retired?: boolean;
  reducedPoints?: number | null;
  reducedNotePl?: string;
  reducedNoteEn?: string;
  limit?: number | null;
};
/** A character or upgrade to add. */
export type NewEntry = {
  kind: Kind;
  name: string;
  points: number;
  lists: string[];
  reducedPoints: number | null;
  reducedNotePl: string;
  reducedNoteEn: string;
  limit: number | null;
};
export const emptyEntry = (kind: Kind): NewEntry => ({
  kind, name: "", points: 0, lists: [], reducedPoints: null, reducedNotePl: "", reducedNoteEn: "", limit: null,
});

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const blank = (kind: Kind, code: string | null): ArmyChange => ({
  kind, code, create: false, name: null, points: null, reduced: null, limit: null, lists: null, retired: null,
});

function unitChange(row: AdminUnit, e: EntryEdit): ArmyChange | null {
  const c = blank("UNIT", row.code);
  if (e.name !== undefined && e.name.trim().length >= 2 && e.name.trim() !== row.name) c.name = e.name.trim();
  if (e.points !== undefined && e.points !== row.points) c.points = e.points;
  if (e.lists !== undefined && !sameSet(e.lists, row.lists)) c.lists = e.lists;
  if (e.retired !== undefined && e.retired !== row.retired) c.retired = e.retired;
  return c.name === null && c.points === null && c.lists === null && c.retired === null ? null : c;
}

function itemChange(row: AdminItem, e: EntryEdit): ArmyChange | null {
  const c = blank("ITEM", row.code);
  if (e.name !== undefined && e.name.trim().length >= 2 && e.name.trim() !== row.name) c.name = e.name.trim();
  if (e.points !== undefined && e.points !== row.points) c.points = e.points;
  if (e.lists !== undefined && !sameSet(e.lists, row.lists)) c.lists = e.lists;
  if (e.retired !== undefined && e.retired !== row.retired) c.retired = e.retired;
  const reduced = e.reducedPoints !== undefined ? e.reducedPoints : row.reducedPoints;
  const notePl = e.reducedNotePl !== undefined ? e.reducedNotePl.trim() : row.reducedNotePl ?? "";
  const noteEn = e.reducedNoteEn !== undefined ? e.reducedNoteEn.trim() : row.reducedNoteEn ?? "";
  if (reduced !== row.reducedPoints
    || (reduced !== null && (notePl !== (row.reducedNotePl ?? "") || noteEn !== (row.reducedNoteEn ?? "")))) {
    c.reduced = reduced === null ? { points: null, notePl: null, noteEn: null } : { points: reduced, notePl, noteEn };
  }
  if (e.limit !== undefined && e.limit !== row.limit) c.limit = { value: e.limit };
  return c.name === null && c.points === null && c.lists === null && c.retired === null && c.reduced === null
    && c.limit === null ? null : c;
}

/** The change set to send: new entries first, then the edits that really differ from the current values. */
export function buildChanges(view: ArmyAdminView, unitEdits: Record<string, EntryEdit>,
  itemEdits: Record<string, EntryEdit>, created: NewEntry[]): ArmyChange[] {
  const out: ArmyChange[] = created.map((n) => ({
    ...blank(n.kind, null),
    create: true,
    name: n.name.trim(),
    points: n.points,
    lists: n.lists,
    reduced: n.kind === "ITEM" && n.reducedPoints !== null
      ? { points: n.reducedPoints, notePl: n.reducedNotePl.trim(), noteEn: n.reducedNoteEn.trim() } : null,
    limit: n.kind === "ITEM" && n.limit !== null ? { value: n.limit } : null,
  }));
  for (const u of view.units) {
    const c = unitEdits[u.code] && unitChange(u, unitEdits[u.code]);
    if (c) out.push(c);
  }
  for (const i of view.items) {
    const c = itemEdits[i.code] && itemChange(i, itemEdits[i.code]);
    if (c) out.push(c);
  }
  return out;
}
