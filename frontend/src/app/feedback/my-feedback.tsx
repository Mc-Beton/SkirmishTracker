"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/auth/auth-provider";
import { useErrorMessage } from "@/components/auth/use-error-message";
import { api } from "@/lib/api";
import { OPEN_FEEDBACK_EVENT, STATUS_VARIANT, type MyReport } from "@/lib/feedback";

/** The signed-in user's own reports with their status and the admin's answer. */
export function MyFeedback() {
  const t = useTranslations("feedback");
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const { me, loading } = useAuth();
  const [reports, setReports] = useState<MyReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    let active = true;
    api<MyReport[]>("GET", "/api/feedback/mine")
      .then((r) => active && setReports(r))
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [me, errorMessage]);

  if (loading) return null;
  if (!me) {
    return (
      <div className="mx-auto grid w-full max-w-3xl gap-4 px-4 py-10">
        <Alert>{t("mine.signIn")}</Alert>
        <div><Button asChild><Link href="/login">{t("mine.login")}</Link></Button></div>
      </div>
    );
  }

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-10 [&>*]:min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="font-display text-3xl">{t("mine.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("mine.lead")}</p>
        </div>
        <Button onClick={() => window.dispatchEvent(new Event(OPEN_FEEDBACK_EVENT))}>{t("button")}</Button>
      </div>
      {error && <Alert variant="destructive">{error}</Alert>}
      {reports && reports.length === 0 && <p className="text-sm text-muted-foreground">{t("mine.empty")}</p>}
      <ul className="grid gap-3">
        {reports?.map((r) => (
          <li key={r.id} className="grid gap-2 rounded-lg border p-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium tabular-nums">#{r.number}</span>
              <Badge variant="secondary">{t(`types.${r.type}`)}</Badge>
              <Badge variant={STATUS_VARIANT[r.status]}>{t(`statuses.${r.status}`)}</Badge>
              <span className="ml-auto text-xs text-muted-foreground">{format.dateTime(new Date(r.createdAt), { dateStyle: "medium", timeStyle: "short" })}</span>
            </div>
            <p className="text-sm whitespace-pre-line break-words">{r.message}</p>
            {r.status === "FIXED" && r.fixedIn && <p className="text-xs text-muted-foreground">{t("mine.fixedIn", { version: r.fixedIn })}</p>}
            {r.status === "DUPLICATE" && r.duplicateOf && <p className="text-xs text-muted-foreground">{t("mine.duplicateOf", { number: r.duplicateOf })}</p>}
            {r.reply && (
              <div className="rounded-md bg-muted/40 p-3 text-sm">
                <p className="mb-1 text-xs font-medium text-muted-foreground">{t("mine.reply")}</p>
                <p className="whitespace-pre-line break-words">{r.reply}</p>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
