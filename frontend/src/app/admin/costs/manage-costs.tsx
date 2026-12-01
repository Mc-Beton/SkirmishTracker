"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/components/auth/auth-provider";
import { useErrorMessage } from "@/components/auth/use-error-message";
import { api } from "@/lib/api";
import {
  buildChanges, emptyEntry, MAX_LIMIT, MAX_NAME, MAX_POINTS, MAX_REDUCED_NOTE,
  type AdminItem, type AdminUnit, type ArmyAdminView, type ArmyChange, type EntryEdit, type Errata, type Kind,
  type NewEntry,
} from "@/lib/army-admin";
import { NEUTRAL } from "@/lib/warbands";

type Row = (AdminUnit | AdminItem) & { kind: Kind };

/** Whole number within [min, max]; an empty field gives null. */
function parseNumber(raw: string, min: number, max: number): number | null {
  if (raw.trim() === "") return null;
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
}

export function ManageCosts() {
  const t = useTranslations("costs");
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const { me, loading } = useAuth();
  const allowed = !!me?.roles.includes("ADMIN");
  const [view, setView] = useState<ArmyAdminView | null>(null);
  const [tab, setTab] = useState<Kind>("UNIT");
  const [list, setList] = useState("");
  const [query, setQuery] = useState("");
  const [showRetired, setShowRetired] = useState(false);
  const [unitEdits, setUnitEdits] = useState<Record<string, EntryEdit>>({});
  const [itemEdits, setItemEdits] = useState<Record<string, EntryEdit>>({});
  const [created, setCreated] = useState<NewEntry[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<NewEntry | null>(null);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<"NOW" | "DATE">("NOW");
  const [date, setDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    api<ArmyAdminView>("GET", "/api/admin/army")
      .then((v) => active && setView(v))
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [allowed, errorMessage]);

  const changes = useMemo(
    () => (view ? buildChanges(view, unitEdits, itemEdits, created) : []),
    [view, unitEdits, itemEdits, created],
  );
  const changedCodes = useMemo(
    () => new Set(changes.filter((c) => !c.create).map((c) => `${c.kind}:${c.code}`)),
    [changes],
  );

  if (loading) return null;
  if (!allowed) {
    return <div className="mx-auto w-full max-w-5xl px-4 py-10"><Alert variant="destructive">{t("forbidden")}</Alert></div>;
  }
  if (!view) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-10">
        {error ? <Alert variant="destructive">{error}</Alert> : <p className="text-sm text-muted-foreground">{t("loading")}</p>}
      </div>
    );
  }

  const listName = (code: string) =>
    code === NEUTRAL ? t("neutral") : view.factions.find((f) => f.code === code)?.name ?? code;
  const listOptions = (kind: Kind) => [...(kind === "ITEM" ? [NEUTRAL] : []), ...view.factions.map((f) => f.code)];
  const edits = tab === "UNIT" ? unitEdits : itemEdits;
  const setEdits = tab === "UNIT" ? setUnitEdits : setItemEdits;
  const patch = (code: string, p: EntryEdit) => {
    setDone(null);
    setEdits((all) => ({ ...all, [code]: { ...all[code], ...p } }));
  };
  const reset = (code: string) =>
    setEdits((all) => {
      const next = { ...all };
      delete next[code];
      return next;
    });

  const rows: Row[] = (tab === "UNIT" ? view.units : view.items)
    .map((r) => ({ ...r, kind: tab }))
    .filter((r) => {
      const e = edits[r.code];
      const lists = e?.lists ?? r.lists;
      const retired = e?.retired ?? r.retired;
      if (retired && !showRetired && !changedCodes.has(`${tab}:${r.code}`)) return false;
      if (list && !lists.includes(list)) return false;
      return !query.trim() || (e?.name ?? r.name).toLowerCase().includes(query.trim().toLowerCase());
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const nameOf = (c: ArmyChange) =>
    c.name ?? (c.kind === "UNIT" ? view.units : view.items).find((x) => x.code === c.code)?.name ?? c.code ?? "?";
  const pointsBefore = (c: ArmyChange) =>
    (c.kind === "UNIT" ? view.units : view.items).find((x) => x.code === c.code)?.points;

  /** One line per change; `pending` also shows the current cost the new one replaces. */
  const describe = (c: ArmyChange, pending: boolean) => {
    const parts: string[] = [];
    if (c.create) parts.push(t(c.kind === "UNIT" ? "chNewUnit" : "chNewItem"));
    if (c.points !== null) {
      const before = pending && !c.create ? pointsBefore(c) : undefined;
      parts.push(before === undefined ? t("chPoints", { n: c.points }) : t("chPointsFrom", { from: before, n: c.points }));
    }
    if (c.reduced) parts.push(c.reduced.points === null ? t("chNoReduced") : t("chReduced", { n: c.reduced.points }));
    if (c.limit) parts.push(c.limit.value === null ? t("chNoLimit") : t("chLimit", { n: c.limit.value }));
    if (c.lists) parts.push(t("chLists", { lists: c.lists.map(listName).join(", ") || "–" }));
    if (c.retired !== null) parts.push(t(c.retired ? "chRetired" : "chRestored"));
    if (c.name && !c.create) parts.push(t("chRenamed"));
    return `${nameOf(c)}: ${parts.join(", ")}`;
  };

  const addEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adding) return;
    setCreated((all) => [...all, adding]);
    setAdding(null);
    setDone(null);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setDone(null);
    const effective = mode === "DATE" ? new Date(date) : null;
    if (effective && (Number.isNaN(effective.getTime()) || effective.getTime() <= Date.now())) {
      setError(t("dateInFuture"));
      return;
    }
    if (!effective && !window.confirm(t("confirmNow", { n: changes.length }))) return;
    setBusy(true);
    try {
      const next = await api<ArmyAdminView>("POST", "/api/admin/army/errata", {
        title: title.trim(), note: note.trim() || null, effectiveAt: effective ? effective.toISOString() : null, changes,
      });
      setView(next);
      setUnitEdits({});
      setItemEdits({});
      setCreated([]);
      setTitle("");
      setNote("");
      setOpen(null);
      const flagged = effective ? null : next.errata.find((x) => x.status === "APPLIED")?.flaggedLists ?? 0;
      setDone(flagged === null ? t("savedScheduled") : t("savedNow", { n: flagged }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (x: Errata) => {
    if (!window.confirm(t("confirmCancel", { title: x.title }))) return;
    setError(null);
    try {
      setView(await api<ArmyAdminView>("DELETE", `/api/admin/army/errata/${x.id}`));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });
  const scheduled = view.errata.filter((x) => x.status === "SCHEDULED")
    .sort((a, b) => a.effectiveAt.localeCompare(b.effectiveAt));
  const history = view.errata.filter((x) => x.status !== "SCHEDULED");
  const cell = "h-8 w-20 text-right tabular-nums";

  /** Lists (factions) an entry belongs to, as checkboxes. */
  const listChecks = (kind: Kind, id: string, value: string[], onChange: (next: string[]) => void) => (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
      {listOptions(kind).map((code) => (
        <label key={code} className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" id={`${id}-${code}`} className="size-4 accent-[var(--primary)]" checked={value.includes(code)}
            onChange={(ev) => onChange(ev.target.checked ? [...value, code] : value.filter((x) => x !== code))} />
          {listName(code)}
        </label>
      ))}
    </div>
  );

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-10 [&>*]:min-w-0">
      <div className="grid gap-1">
        <h1 className="font-display text-3xl">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("lead")}</p>
      </div>
      {error && <Alert variant="destructive">{error}</Alert>}
      {done && <Alert>{done}</Alert>}

      <Card>
        <CardHeader className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              {(["UNIT", "ITEM"] as const).map((k) => (
                <Button key={k} size="sm" variant={tab === k ? "default" : "outline"}
                  onClick={() => { setTab(k); setList(""); setOpen(null); }}>
                  {t(k === "UNIT" ? "units" : "items")}
                </Button>
              ))}
            </div>
            <Button size="sm" variant="outline" onClick={() => setAdding(emptyEntry(tab))}>
              {t(tab === "UNIT" ? "addUnit" : "addItem")}
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-[14rem_1fr_auto] sm:items-end">
            <div className="grid gap-1.5">
              <Label htmlFor="c-list" className="text-xs">{t("list")}</Label>
              <NativeSelect id="c-list" value={list} onChange={(e) => setList(e.target.value)}>
                <option value="">{t("allLists")}</option>
                {listOptions(tab).map((code) => <option key={code} value={code}>{listName(code)}</option>)}
              </NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="c-query" className="text-xs">{t("search")}</Label>
              <Input id="c-query" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <label className="flex h-9 items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={showRetired}
                onChange={(e) => setShowRetired(e.target.checked)} />
              {t("showRetired")}
            </label>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4">
          {adding && (
            <form onSubmit={addEntry} className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
              <p className="font-medium sm:col-span-2">{t(adding.kind === "UNIT" ? "addUnit" : "addItem")}</p>
              <div className="grid gap-1.5">
                <Label htmlFor="n-name">{t("name")}</Label>
                <Input id="n-name" required minLength={2} maxLength={MAX_NAME} value={adding.name}
                  onChange={(e) => setAdding({ ...adding, name: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="n-points">{t("points")}</Label>
                <Input id="n-points" type="number" required min={0} max={MAX_POINTS} className="w-28" value={adding.points}
                  onChange={(e) => setAdding({ ...adding, points: parseNumber(e.target.value, 0, MAX_POINTS) ?? 0 })} />
              </div>
              {adding.kind === "ITEM" && (
                <>
                  <div className="grid gap-1.5">
                    <Label htmlFor="n-reduced">{t("reduced")}</Label>
                    <Input id="n-reduced" type="number" min={0} max={MAX_POINTS} className="w-28" value={adding.reducedPoints ?? ""}
                      onChange={(e) => setAdding({ ...adding, reducedPoints: parseNumber(e.target.value, 0, MAX_POINTS) })} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="n-limit">{t("limit")}</Label>
                    <Input id="n-limit" type="number" min={1} max={MAX_LIMIT} className="w-28" value={adding.limit ?? ""}
                      onChange={(e) => setAdding({ ...adding, limit: parseNumber(e.target.value, 1, MAX_LIMIT) })} />
                  </div>
                  {adding.reducedPoints !== null && (
                    <>
                      <div className="grid gap-1.5">
                        <Label htmlFor="n-note-pl">{t("reducedNotePl")}</Label>
                        <Input id="n-note-pl" maxLength={MAX_REDUCED_NOTE} value={adding.reducedNotePl}
                          onChange={(e) => setAdding({ ...adding, reducedNotePl: e.target.value })} />
                      </div>
                      <div className="grid gap-1.5">
                        <Label htmlFor="n-note-en">{t("reducedNoteEn")}</Label>
                        <Input id="n-note-en" maxLength={MAX_REDUCED_NOTE} value={adding.reducedNoteEn}
                          onChange={(e) => setAdding({ ...adding, reducedNoteEn: e.target.value })} />
                      </div>
                    </>
                  )}
                </>
              )}
              <div className="grid gap-1.5 sm:col-span-2">
                <span className="text-sm font-medium">{t("lists")}</span>
                {listChecks(adding.kind, "n-list", adding.lists, (lists) => setAdding({ ...adding, lists }))}
              </div>
              {adding.kind === "UNIT" && <p className="text-xs text-muted-foreground sm:col-span-2">{t("newUnitHint")}</p>}
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <Button type="submit" size="sm" disabled={adding.lists.length === 0}>{t("addToChanges")}</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setAdding(null)}>{t("cancel")}</Button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">{t("name")}</th>
                  <th className="py-2 pr-3 font-medium">{t("lists")}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t("points")}</th>
                  {tab === "ITEM" && <th className="py-2 pr-3 text-right font-medium">{t("reduced")}</th>}
                  {tab === "ITEM" && <th className="py-2 pr-3 text-right font-medium">{t("limit")}</th>}
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const e = edits[r.code] ?? {};
                  const key = `${tab}:${r.code}`;
                  const changed = changedCodes.has(key);
                  const retired = e.retired ?? r.retired;
                  const lists = e.lists ?? r.lists;
                  const item = r.kind === "ITEM" ? (r as AdminItem) : null;
                  const reduced = item ? (e.reducedPoints !== undefined ? e.reducedPoints : item.reducedPoints) : null;
                  return (
                    <Fragment key={key}>
                      <tr className={`border-b align-middle ${changed ? "bg-amber-500/10" : ""} ${retired ? "text-muted-foreground" : ""}`}>
                        <td className="py-2 pr-3">
                          <span className={`font-medium ${retired ? "line-through" : ""}`}>{e.name ?? r.name}</span>
                          <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
                            {retired && <Badge variant="destructive">{t("retired")}</Badge>}
                            {r.custom && <Badge variant="secondary">{t("custom")}</Badge>}
                            {r.kind === "UNIT" && !(r as AdminUnit).hasProfile && <Badge variant="warning">{t("noProfile")}</Badge>}
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-xs text-muted-foreground">{lists.map(listName).join(", ") || "–"}</td>
                        <td className="py-2 pr-3 text-right">
                          <Input type="number" min={0} max={MAX_POINTS} aria-label={`${t("points")}: ${r.name}`} className={`${cell} ml-auto`}
                            value={e.points ?? r.points}
                            onChange={(ev) => patch(r.code, { points: parseNumber(ev.target.value, 0, MAX_POINTS) ?? 0 })} />
                        </td>
                        {item && (
                          <td className="py-2 pr-3 text-right">
                            <Input type="number" min={0} max={MAX_POINTS} aria-label={`${t("reduced")}: ${r.name}`} className={`${cell} ml-auto`}
                              value={reduced ?? ""}
                              onChange={(ev) => patch(r.code, { reducedPoints: parseNumber(ev.target.value, 0, MAX_POINTS) })} />
                          </td>
                        )}
                        {item && (
                          <td className="py-2 pr-3 text-right">
                            <Input type="number" min={1} max={MAX_LIMIT} aria-label={`${t("limit")}: ${r.name}`} className={`${cell} ml-auto`}
                              value={(e.limit !== undefined ? e.limit : item.limit) ?? ""}
                              onChange={(ev) => patch(r.code, { limit: parseNumber(ev.target.value, 1, MAX_LIMIT) })} />
                          </td>
                        )}
                        <td className="py-2 text-right whitespace-nowrap">
                          <Button size="sm" variant="ghost" onClick={() => setOpen(open === key ? null : key)}>{t(open === key ? "less" : "more")}</Button>
                          {changed && <Button size="sm" variant="ghost" onClick={() => reset(r.code)}>{t("undo")}</Button>}
                        </td>
                      </tr>
                      {open === key && (
                        <tr className="border-b bg-muted/30">
                          <td colSpan={tab === "ITEM" ? 6 : 4} className="p-3">
                            <div className="grid gap-3 sm:grid-cols-2">
                              <div className="grid gap-1.5">
                                <Label htmlFor={`e-name-${r.code}`}>{t("name")}</Label>
                                <Input id={`e-name-${r.code}`} minLength={2} maxLength={MAX_NAME} value={e.name ?? r.name}
                                  onChange={(ev) => patch(r.code, { name: ev.target.value })} />
                              </div>
                              <div className="flex items-end">
                                <Button size="sm" variant={retired ? "outline" : "destructive"} onClick={() => patch(r.code, { retired: !retired })}>
                                  {t(retired ? "restore" : "retire")}
                                </Button>
                              </div>
                              {item && reduced !== null && (
                                <>
                                  <div className="grid gap-1.5">
                                    <Label htmlFor={`e-pl-${r.code}`}>{t("reducedNotePl")}</Label>
                                    <Input id={`e-pl-${r.code}`} maxLength={MAX_REDUCED_NOTE} value={e.reducedNotePl ?? item.reducedNotePl ?? ""}
                                      onChange={(ev) => patch(r.code, { reducedNotePl: ev.target.value })} />
                                  </div>
                                  <div className="grid gap-1.5">
                                    <Label htmlFor={`e-en-${r.code}`}>{t("reducedNoteEn")}</Label>
                                    <Input id={`e-en-${r.code}`} maxLength={MAX_REDUCED_NOTE} value={e.reducedNoteEn ?? item.reducedNoteEn ?? ""}
                                      onChange={(ev) => patch(r.code, { reducedNoteEn: ev.target.value })} />
                                  </div>
                                </>
                              )}
                              <div className="grid gap-1.5 sm:col-span-2">
                                <span className="text-sm font-medium">{t("lists")}</span>
                                {listChecks(r.kind, `e-list-${r.code}`, lists, (next) => patch(r.code, { lists: next }))}
                              </div>
                              <p className="text-xs text-muted-foreground sm:col-span-2">{t("retireHint")}</p>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            {rows.length === 0 && <p className="py-4 text-sm text-muted-foreground">{t("noRows")}</p>}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">{t("pending", { n: changes.length })}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("pendingLead")}</p>
        </CardHeader>
        <CardContent className="grid gap-4">
          {changes.length === 0 && <p className="text-sm text-muted-foreground">{t("noChanges")}</p>}
          <ul className="grid gap-1 text-sm">
            {changes.slice(0, created.length).map((c, i) => (
              <li key={`new-${i}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-1.5">
                <span>{describe(c, true)}</span>
                <Button size="sm" variant="ghost" onClick={() => setCreated((all) => all.filter((_, j) => j !== i))}>{t("undo")}</Button>
              </li>
            ))}
            {changes.slice(created.length).map((c) => (
              <li key={`${c.kind}:${c.code}`} className="rounded-md border px-3 py-1.5">{describe(c, true)}</li>
            ))}
          </ul>
          {changes.length > 0 && (
            <form onSubmit={save} className="grid gap-3 rounded-lg border p-4">
              <div className="grid gap-1.5">
                <Label htmlFor="x-title">{t("errataTitle")}</Label>
                <Input id="x-title" required maxLength={120} placeholder={t("errataTitlePlaceholder")} value={title}
                  onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="x-note">{t("errataNote")}</Label>
                <Textarea id="x-note" maxLength={1000} className="min-h-16" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
              <fieldset className="grid gap-2">
                <legend className="mb-1 text-sm font-medium">{t("whenTitle")}</legend>
                <label className="flex items-start gap-2 text-sm">
                  <input type="radio" name="x-mode" className="mt-0.5 size-4 accent-[var(--primary)]" checked={mode === "NOW"} onChange={() => setMode("NOW")} />
                  <span><span className="font-medium">{t("modeNow")}</span><span className="block text-xs text-muted-foreground">{t("modeNowHint")}</span></span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input type="radio" name="x-mode" className="mt-0.5 size-4 accent-[var(--primary)]" checked={mode === "DATE"} onChange={() => setMode("DATE")} />
                  <span><span className="font-medium">{t("modeDate")}</span><span className="block text-xs text-muted-foreground">{t("modeDateHint")}</span></span>
                </label>
                {mode === "DATE" && (
                  <div className="grid max-w-xs gap-1.5 pl-6">
                    <Label htmlFor="x-date" className="text-xs">{t("effectiveAt")}</Label>
                    <Input id="x-date" type="datetime-local" required value={date} onChange={(e) => setDate(e.target.value)} />
                  </div>
                )}
              </fieldset>
              <p className="text-xs text-muted-foreground">{t("recheckHint")}</p>
              <div>
                <Button type="submit" disabled={busy}>{t(mode === "NOW" ? "saveNow" : "saveScheduled")}</Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-xl">{t("scheduled")}</CardTitle></CardHeader>
        <CardContent className="grid gap-3">
          {scheduled.length === 0 && <p className="text-sm text-muted-foreground">{t("noScheduled")}</p>}
          {scheduled.map((x) => (
            <div key={x.id} className="grid gap-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span><span className="font-medium">{x.title}</span>
                  <span className="block text-xs text-muted-foreground">{t("effectiveOn", { date: when(x.effectiveAt) })}{x.createdByName ? ` · ${x.createdByName}` : ""}</span>
                </span>
                <Button size="sm" variant="outline" onClick={() => cancel(x)}>{t("cancelErrata")}</Button>
              </div>
              {x.note && <p className="text-sm whitespace-pre-line">{x.note}</p>}
              <ul className="grid gap-0.5 text-sm text-muted-foreground">
                {x.changes.map((c, i) => <li key={i}>{describe(c, true)}</li>)}
              </ul>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-xl">{t("history")}</CardTitle></CardHeader>
        <CardContent className="grid gap-3">
          {history.length === 0 && <p className="text-sm text-muted-foreground">{t("noHistory")}</p>}
          {history.map((x) => (
            <details key={x.id} className="rounded-lg border p-3">
              <summary className="cursor-pointer">
                <span className="font-medium">{x.title}</span>{" "}
                <Badge variant={x.status === "APPLIED" ? "success" : "outline"}>{t(x.status === "APPLIED" ? "statusApplied" : "statusCancelled")}</Badge>
                <span className="block text-xs text-muted-foreground">
                  {when(x.appliedAt ?? x.effectiveAt)}{x.createdByName ? ` · ${x.createdByName}` : ""} · {t("changesN", { n: x.changes.length })}
                  {x.status === "APPLIED" && ` · ${t("flaggedN", { n: x.flaggedLists ?? 0 })}`}
                </span>
              </summary>
              {x.note && <p className="mt-2 text-sm whitespace-pre-line">{x.note}</p>}
              <ul className="mt-2 grid gap-0.5 text-sm text-muted-foreground">
                {x.changes.map((c, i) => <li key={i}>{describe(c, false)}</li>)}
              </ul>
            </details>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
