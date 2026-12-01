"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { BOUNDARY_ERROR_EVENT, OPEN_FEEDBACK_EVENT } from "@/lib/feedback";

/** A page crashed while rendering: say so, record the error (ErrorCapture) and offer a retry and a report. */
export default function PageError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const t = useTranslations("feedback.crash");
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(BOUNDARY_ERROR_EVENT, { detail: error }));
  }, [error]);
  return (
    <div className="mx-auto grid w-full max-w-xl gap-4 px-4 py-16">
      <h1 className="font-display text-2xl">{t("title")}</h1>
      <Alert variant="destructive">{t("lead")}</Alert>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => retry()}>{t("retry")}</Button>
        <Button variant="outline" onClick={() => window.dispatchEvent(new Event(OPEN_FEEDBACK_EVENT))}>{t("report")}</Button>
      </div>
    </div>
  );
}
