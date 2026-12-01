"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/components/auth/auth-provider";
import { useErrorMessage } from "@/components/auth/use-error-message";
import { useGameSystem } from "@/components/game-system-provider";
import { api } from "@/lib/api";
import {
  FEEDBACK_TYPES, MAX_EXPECTED, MAX_MESSAGE, MAX_SCREENSHOT_BYTES, MIN_MESSAGE, OPEN_FEEDBACK_EVENT, recentErrors,
  SCREENSHOT_TYPES, type FeedbackContext, type FeedbackType, type MyReport,
} from "@/lib/feedback";
import { APP_VERSION } from "@/lib/version";

/**
 * "Report a problem" – a small button in the corner of every page for signed-in users. The form asks only what
 * happened; the page, game system, app version, browser, screen size and the last browser errors are attached
 * automatically, a screenshot optionally (file or pasted from the clipboard).
 */
export function FeedbackButton() {
  const t = useTranslations("feedback");
  const locale = useLocale();
  const errorMessage = useErrorMessage();
  const { me } = useAuth();
  const { system } = useGameSystem();
  const dialog = useRef<HTMLDialogElement>(null);
  const [type, setType] = useState<FeedbackType>("BUG");
  const [message, setMessage] = useState("");
  const [expected, setExpected] = useState("");
  const [shot, setShot] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ number: number; shotFailed: boolean } | null>(null);

  useEffect(() => {
    const open = () => {
      setSent(null);
      setError(null);
      if (dialog.current && !dialog.current.open) dialog.current.showModal();
    };
    window.addEventListener(OPEN_FEEDBACK_EVENT, open);
    return () => window.removeEventListener(OPEN_FEEDBACK_EVENT, open);
  }, []);

  if (!me) return null;

  const pick = (file: File | null | undefined) => {
    if (!file) return;
    if (!SCREENSHOT_TYPES.includes(file.type) || file.size > MAX_SCREENSHOT_BYTES) {
      setError(t("shotInvalid"));
      return;
    }
    setError(null);
    setShot(file);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const context: FeedbackContext = {
      path: window.location.pathname,
      system,
      appVersion: APP_VERSION,
      userAgent: null, // the server reads it from the request
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      locale,
      errors: recentErrors(),
    };
    try {
      const report = await api<MyReport>("POST", "/api/feedback", {
        type, message: message.trim(), expected: expected.trim() || null, context,
      });
      let shotFailed = false;
      if (shot) {
        try {
          await api("PUT", `/api/feedback/${report.id}/screenshot`, shot);
        } catch {
          shotFailed = true; // the report itself is saved
        }
      }
      setSent({ number: report.number, shotFailed });
      setMessage("");
      setExpected("");
      setShot(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const close = () => dialog.current?.close();

  return (
    <>
      <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_FEEDBACK_EVENT))}
        className="fixed bottom-3 left-3 z-[60] rounded-full border bg-card/90 px-3 py-1.5 text-xs font-medium text-foreground opacity-70 shadow-md backdrop-blur transition-opacity hover:opacity-100 focus-visible:opacity-100 print:hidden">
        {t("button")}
      </button>
      <dialog ref={dialog} aria-labelledby="fb-title"
        className="m-auto w-[min(34rem,calc(100vw-1.5rem))] rounded-xl border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/60">
        <div className="grid gap-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 id="fb-title" className="font-display text-xl">{t("title")}</h2>
            <Button type="button" variant="ghost" size="sm" onClick={close}>{t("close")}</Button>
          </div>
          {sent ? (
            <div className="grid gap-3">
              <Alert>{t("sent", { number: sent.number })}</Alert>
              {sent.shotFailed && <Alert variant="destructive">{t("shotFailed")}</Alert>}
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" asChild><Link href="/feedback" onClick={close}>{t("myReports")}</Link></Button>
                <Button type="button" onClick={() => setSent(null)}>{t("another")}</Button>
              </div>
            </div>
          ) : (
            <form onSubmit={submit} className="grid gap-3">
              {error && <Alert variant="destructive">{error}</Alert>}
              <div className="grid gap-1.5">
                <Label htmlFor="fb-type">{t("type")}</Label>
                <NativeSelect id="fb-type" value={type} onChange={(e) => setType(e.target.value as FeedbackType)}>
                  {FEEDBACK_TYPES.map((k) => <option key={k} value={k}>{t(`types.${k}`)}</option>)}
                </NativeSelect>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="fb-message">{t(type === "BUG" || type === "GAME_DATA" ? "whatHappened" : "message")}</Label>
                <Textarea id="fb-message" required minLength={MIN_MESSAGE} maxLength={MAX_MESSAGE} value={message}
                  placeholder={t(`placeholders.${type}`)}
                  onChange={(e) => setMessage(e.target.value)}
                  onPaste={(e) => pick([...e.clipboardData.files].find((f) => f.type.startsWith("image/")))} />
              </div>
              {(type === "BUG" || type === "GAME_DATA") && (
                <div className="grid gap-1.5">
                  <Label htmlFor="fb-expected">{t("expected")}</Label>
                  <Textarea id="fb-expected" className="min-h-16" maxLength={MAX_EXPECTED} value={expected}
                    onChange={(e) => setExpected(e.target.value)} />
                </div>
              )}
              <div className="grid gap-1.5">
                <Label htmlFor="fb-shot">{t("screenshot")}</Label>
                <input id="fb-shot" type="file" accept={SCREENSHOT_TYPES.join(",")} className="text-sm"
                  onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
                {shot && (
                  <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {t("shotAttached", { name: shot.name || "screenshot", kb: Math.ceil(shot.size / 1024) })}
                    <Button type="button" variant="ghost" size="sm" onClick={() => setShot(null)}>{t("shotRemove")}</Button>
                  </p>
                )}
                <p className="text-xs text-muted-foreground">{t("shotHint")}</p>
              </div>
              <p className="text-xs text-muted-foreground">{t("autoContext")}</p>
              <div>
                <Button type="submit" disabled={busy}>{t(busy ? "sending" : "send")}</Button>
              </div>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
