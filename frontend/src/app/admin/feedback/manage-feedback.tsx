"use client";

import { useEffect, useState } from "react";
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
  FEEDBACK_MODULES, FEEDBACK_SEVERITIES, FEEDBACK_STATUSES, FEEDBACK_TYPES, isClosed, STATUS_VARIANT,
  type AdminReport, type ClientErrorRow, type ClientErrorStatus, type FeedbackModule, type FeedbackSeverity,
  type FeedbackStatus, type FeedbackType, type Triage,
} from "@/lib/feedback";
import { APP_VERSION } from "@/lib/version";

const SEVERITY_VARIANT: Record<FeedbackSeverity, "destructive" | "warning" | "secondary" | "outline"> = {
  BLOCKER: "destructive", MAJOR: "warning", MINOR: "secondary", COSMETIC: "outline",
};
const SEVERITY_ORDER: Record<FeedbackSeverity, number> = { BLOCKER: 0, MAJOR: 1, MINOR: 2, COSMETIC: 3 };

const triageOf = (r: AdminReport): Triage => ({
  type: r.type, module: r.module, severity: r.severity, status: r.status, adminNote: r.adminNote, reply: r.reply,
  duplicateOf: r.duplicateOf, fixedIn: r.fixedIn,
});

/** Admin: reports from testers with their classification, and the browser errors recorded automatically. */
export function ManageFeedback() {
  const t = useTranslations("feedback");
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const { me, loading } = useAuth();
  const allowed = !!me?.roles.includes("ADMIN");
  const [tab, setTab] = useState<"REPORTS" | "ERRORS">("REPORTS");
  const [reports, setReports] = useState<AdminReport[] | null>(null);
  const [errors, setErrors] = useState<ClientErrorRow[] | null>(null);
  const [status, setStatus] = useState<"OPEN" | "ALL" | FeedbackStatus>("OPEN");
  const [type, setType] = useState<"" | FeedbackType>("");
  const [area, setArea] = useState<"" | FeedbackModule>("");
  const [severity, setSeverity] = useState<"" | "NONE" | FeedbackSeverity>("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<Triage | null>(null);
  const [errorStatus, setErrorStatus] = useState<"OPEN" | "ALL">("OPEN");
  const [openError, setOpenError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    Promise.all([api<AdminReport[]>("GET", "/api/admin/feedback"), api<ClientErrorRow[]>("GET", "/api/admin/client-errors")])
      .then(([r, e]) => {
        if (!active) return;
        setReports(r);
        setErrors(e);
      })
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [allowed, errorMessage]);

  if (loading) return null;
  if (!allowed) {
    return <div className="mx-auto w-full max-w-5xl px-4 py-10"><Alert variant="destructive">{t("admin.forbidden")}</Alert></div>;
  }

  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });
  const q = query.trim().toLowerCase();
  const shown = (reports ?? [])
    .filter((r) => (status === "ALL" ? true : status === "OPEN" ? !isClosed(r.status) : r.status === status))
    .filter((r) => !type || r.type === type)
    .filter((r) => !area || r.module === area)
    .filter((r) => !severity || (severity === "NONE" ? r.severity === null : r.severity === severity))
    .filter((r) => !q || `#${r.number} ${r.message} ${r.reporter ?? ""} ${r.context.path ?? ""}`.toLowerCase().includes(q))
    // Unclassified first, then by severity, newest first within a group.
    .sort((a, b) => (a.severity ? SEVERITY_ORDER[a.severity] : -1) - (b.severity ? SEVERITY_ORDER[b.severity] : -1)
      || b.createdAt.localeCompare(a.createdAt));
  const openReports = (reports ?? []).filter((r) => !isClosed(r.status));
  const counts = {
    fresh: openReports.filter((r) => r.status === "NEW").length,
    open: openReports.length,
    blockers: openReports.filter((r) => r.severity === "BLOCKER").length,
    errors: (errors ?? []).filter((e) => e.status === "OPEN").length,
  };
  const shownErrors = (errors ?? []).filter((e) => errorStatus === "ALL" || e.status === "OPEN");

  const toggle = (r: AdminReport) => {
    setError(null);
    if (open === r.id) {
      setOpen(null);
      return;
    }
    setOpen(r.id);
    setForm(triageOf(r));
  };

  const save = async (e: React.FormEvent, r: AdminReport) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api<AdminReport>("PUT", `/api/admin/feedback/${r.id}`, {
        ...form,
        adminNote: form.adminNote?.trim() || null,
        reply: form.reply?.trim() || null,
        fixedIn: form.status === "FIXED" ? form.fixedIn?.trim() || null : null,
        duplicateOf: form.status === "DUPLICATE" ? form.duplicateOf : null,
      });
      setReports((all) => all?.map((x) => (x.id === next.id ? next : x)) ?? null);
      setForm(triageOf(next));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const markError = async (row: ClientErrorRow, next: ClientErrorStatus) => {
    setError(null);
    try {
      const saved = await api<ClientErrorRow>("PUT", `/api/admin/client-errors/${row.id}`, { status: next });
      setErrors((all) => all?.map((x) => (x.id === saved.id ? saved : x)) ?? null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const select = <T extends string>(id: string, label: string, value: T, onChange: (v: T) => void, options: [T, string][]) => (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </NativeSelect>
    </div>
  );

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-10 [&>*]:min-w-0">
      <div className="grid gap-1">
        <h1 className="font-display text-3xl">{t("admin.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("admin.lead")}</p>
      </div>
      {error && <Alert variant="destructive">{error}</Alert>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([["fresh", counts.fresh], ["open", counts.open], ["blockers", counts.blockers], ["errors", counts.errors]] as const).map(([k, n]) => (
          <div key={k} className="rounded-lg border p-3">
            <p className="text-2xl font-semibold tabular-nums">{n}</p>
            <p className="text-xs text-muted-foreground">{t(`admin.counts.${k}`)}</p>
          </div>
        ))}
      </div>

      <div className="flex gap-2">
        <Button size="sm" variant={tab === "REPORTS" ? "default" : "outline"} onClick={() => setTab("REPORTS")}>{t("admin.reports")}</Button>
        <Button size="sm" variant={tab === "ERRORS" ? "default" : "outline"} onClick={() => setTab("ERRORS")}>{t("admin.errors")}</Button>
      </div>

      {tab === "REPORTS" && (
        <Card>
          <CardHeader>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {select("f-status", t("admin.status"), status, setStatus, [
                ["OPEN", t("admin.openOnly")], ["ALL", t("admin.all")],
                ...FEEDBACK_STATUSES.map((s): ["OPEN" | "ALL" | FeedbackStatus, string] => [s, t(`statuses.${s}`)]),
              ])}
              {select("f-type", t("type"), type, setType, [
                ["", t("admin.all")], ...FEEDBACK_TYPES.map((k): ["" | FeedbackType, string] => [k, t(`types.${k}`)]),
              ])}
              {select("f-module", t("admin.module"), area, setArea, [
                ["", t("admin.all")], ...FEEDBACK_MODULES.map((k): ["" | FeedbackModule, string] => [k, t(`modules.${k}`)]),
              ])}
              {select("f-severity", t("admin.severity"), severity, setSeverity, [
                ["", t("admin.all")], ["NONE", t("admin.noSeverity")],
                ...FEEDBACK_SEVERITIES.map((k): ["" | "NONE" | FeedbackSeverity, string] => [k, t(`severities.${k}`)]),
              ])}
              <div className="grid gap-1.5">
                <Label htmlFor="f-query" className="text-xs">{t("admin.search")}</Label>
                <Input id="f-query" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3">
            {reports && shown.length === 0 && <p className="text-sm text-muted-foreground">{t("admin.noReports")}</p>}
            {shown.map((r) => (
              <div key={r.id} className="rounded-lg border">
                <button type="button" onClick={() => toggle(r)} aria-expanded={open === r.id}
                  className="grid w-full gap-1.5 p-3 text-left hover:bg-accent/40">
                  <span className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium tabular-nums">#{r.number}</span>
                    <Badge variant="secondary">{t(`types.${r.type}`)}</Badge>
                    <Badge variant="outline">{t(`modules.${r.module}`)}</Badge>
                    {r.severity && <Badge variant={SEVERITY_VARIANT[r.severity]}>{t(`severities.${r.severity}`)}</Badge>}
                    <Badge variant={STATUS_VARIANT[r.status]}>{t(`statuses.${r.status}`)}</Badge>
                    <span className="ml-auto text-xs text-muted-foreground">{r.reporter ?? "–"} · {when(r.createdAt)}</span>
                  </span>
                  <span className="line-clamp-2 text-sm break-words">{r.message}</span>
                </button>
                {open === r.id && form && (
                  <div className="grid gap-4 border-t p-4 lg:grid-cols-2">
                    <div className="grid content-start gap-3 text-sm">
                      <div>
                        <p className="mb-1 text-xs font-medium text-muted-foreground">{t("whatHappened")}</p>
                        <p className="whitespace-pre-line break-words">{r.message}</p>
                      </div>
                      {r.expected && (
                        <div>
                          <p className="mb-1 text-xs font-medium text-muted-foreground">{t("expected")}</p>
                          <p className="whitespace-pre-line break-words">{r.expected}</p>
                        </div>
                      )}
                      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                        <dt className="text-muted-foreground">{t("admin.page")}</dt>
                        <dd className="break-all">{r.context.path ? <a href={r.context.path} target="_blank" rel="noreferrer" className="underline underline-offset-2">{r.context.path}</a> : "–"}</dd>
                        <dt className="text-muted-foreground">{t("admin.system")}</dt>
                        <dd>{r.context.system ?? "–"} · v{r.context.appVersion ?? "?"} · {r.context.locale ?? "–"}</dd>
                        <dt className="text-muted-foreground">{t("admin.screen")}</dt>
                        <dd>{r.context.viewport ?? "–"}</dd>
                        <dt className="text-muted-foreground">{t("admin.browser")}</dt>
                        <dd className="break-words">{r.context.userAgent ?? "–"}</dd>
                      </dl>
                      {r.context.errors.length > 0 && (
                        <div>
                          <p className="mb-1 text-xs font-medium text-muted-foreground">{t("admin.consoleErrors")}</p>
                          <pre className="max-h-40 overflow-auto rounded-md bg-muted/40 p-2 text-xs whitespace-pre-wrap break-words">{r.context.errors.join("\n")}</pre>
                        </div>
                      )}
                      {r.hasScreenshot && (
                        <a href={`/api/admin/feedback/${r.id}/screenshot`} target="_blank" rel="noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element -- private picture served by the API */}
                          <img src={`/api/admin/feedback/${r.id}/screenshot`} alt={t("screenshot")} className="max-h-72 rounded-md border" />
                        </a>
                      )}
                    </div>
                    <form onSubmit={(e) => save(e, r)} className="grid content-start gap-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        {select(`t-status-${r.id}`, t("admin.status"), form.status, (v) => setForm({ ...form, status: v, fixedIn: v === "FIXED" ? form.fixedIn ?? APP_VERSION : form.fixedIn }),
                          FEEDBACK_STATUSES.map((s): [FeedbackStatus, string] => [s, t(`statuses.${s}`)]))}
                        {select(`t-severity-${r.id}`, t("admin.severity"), form.severity ?? "", (v) => setForm({ ...form, severity: v === "" ? null : v }), [
                          ["", t("admin.noSeverity")], ...FEEDBACK_SEVERITIES.map((k): ["" | FeedbackSeverity, string] => [k, t(`severities.${k}`)]),
                        ])}
                        {select(`t-type-${r.id}`, t("type"), form.type, (v) => setForm({ ...form, type: v }),
                          FEEDBACK_TYPES.map((k): [FeedbackType, string] => [k, t(`types.${k}`)]))}
                        {select(`t-module-${r.id}`, t("admin.module"), form.module, (v) => setForm({ ...form, module: v }),
                          FEEDBACK_MODULES.map((k): [FeedbackModule, string] => [k, t(`modules.${k}`)]))}
                        {form.status === "FIXED" && (
                          <div className="grid gap-1.5">
                            <Label htmlFor={`t-fixed-${r.id}`} className="text-xs">{t("admin.fixedIn")}</Label>
                            <Input id={`t-fixed-${r.id}`} maxLength={40} value={form.fixedIn ?? ""} onChange={(e) => setForm({ ...form, fixedIn: e.target.value })} />
                          </div>
                        )}
                        {form.status === "DUPLICATE" && (
                          <div className="grid gap-1.5">
                            <Label htmlFor={`t-dup-${r.id}`} className="text-xs">{t("admin.duplicateOf")}</Label>
                            <Input id={`t-dup-${r.id}`} type="number" min={1} required value={form.duplicateOf ?? ""}
                              onChange={(e) => setForm({ ...form, duplicateOf: e.target.value === "" ? null : Number(e.target.value) })} />
                          </div>
                        )}
                      </div>
                      <div className="grid gap-1.5">
                        <Label htmlFor={`t-reply-${r.id}`} className="text-xs">{t("admin.reply")}</Label>
                        <Textarea id={`t-reply-${r.id}`} className="min-h-16" maxLength={2000} value={form.reply ?? ""} onChange={(e) => setForm({ ...form, reply: e.target.value })} />
                      </div>
                      <div className="grid gap-1.5">
                        <Label htmlFor={`t-note-${r.id}`} className="text-xs">{t("admin.note")}</Label>
                        <Textarea id={`t-note-${r.id}`} className="min-h-16" maxLength={4000} value={form.adminNote ?? ""} onChange={(e) => setForm({ ...form, adminNote: e.target.value })} />
                      </div>
                      <p className="text-xs text-muted-foreground">{t("admin.notifyHint")}</p>
                      <div><Button type="submit" disabled={busy}>{t("admin.save")}</Button></div>
                    </form>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {tab === "ERRORS" && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div className="grid gap-1">
              <CardTitle className="text-xl">{t("admin.errors")}</CardTitle>
              <p className="text-sm text-muted-foreground">{t("admin.errorsLead")}</p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={errorStatus === "ALL"}
                onChange={(e) => setErrorStatus(e.target.checked ? "ALL" : "OPEN")} />
              {t("admin.showClosedErrors")}
            </label>
          </CardHeader>
          <CardContent className="grid gap-3">
            {errors && shownErrors.length === 0 && <p className="text-sm text-muted-foreground">{t("admin.noErrors")}</p>}
            {shownErrors.map((e) => (
              <div key={e.id} className="grid gap-2 rounded-lg border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={e.status === "OPEN" ? "destructive" : "outline"}>{t(`admin.errorStatuses.${e.status}`)}</Badge>
                  <span className="font-medium tabular-nums">×{e.occurrences}</span>
                  <span className="ml-auto text-xs text-muted-foreground">{t("admin.lastSeen", { date: when(e.lastSeen) })}</span>
                </div>
                <p className="font-mono text-xs break-words">{e.message}</p>
                <p className="text-xs text-muted-foreground break-all">
                  {e.path ?? "–"} · v{e.appVersion ?? "?"} · {e.lastUser ?? "–"} · {t("admin.firstSeen", { date: when(e.firstSeen) })}
                </p>
                {openError === e.id && (
                  <>
                    {e.stack && <pre className="max-h-60 overflow-auto rounded-md bg-muted/40 p-2 text-xs whitespace-pre-wrap break-words">{e.stack}</pre>}
                    <p className="text-xs text-muted-foreground break-words">{e.userAgent ?? "–"}</p>
                  </>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setOpenError(openError === e.id ? null : e.id)}>{t(openError === e.id ? "admin.less" : "admin.details")}</Button>
                  {e.status === "OPEN" ? (
                    <>
                      <Button size="sm" variant="outline" onClick={() => markError(e, "RESOLVED")}>{t("admin.resolve")}</Button>
                      <Button size="sm" variant="outline" onClick={() => markError(e, "IGNORED")}>{t("admin.ignore")}</Button>
                    </>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => markError(e, "OPEN")}>{t("admin.reopen")}</Button>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
