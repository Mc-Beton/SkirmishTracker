"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ArrowLeft, Check, Crown, Pencil, Shield, Trophy, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/components/auth/auth-provider";
import { useErrorMessage } from "@/components/auth/use-error-message";
import { useGameSystem } from "@/components/game-system-provider";
import { api } from "@/lib/api";
import type { TeamAchievement, TeamPage } from "@/lib/clubs";

/** A team's page, open to everybody: who is in it and with what rank, and what the team has achieved – with the players who brought it about. */
export function TeamPageView({ id }: { id: string }) {
  const t = useTranslations("teams");
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const { me } = useAuth();
  const { system } = useGameSystem();
  const [page, setPage] = useState<TeamPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The member whose title the owner is typing, and the text. */
  const [titleOf, setTitleOf] = useState<{ id: string; text: string } | null>(null);

  const load = useCallback(async () => setPage(await api<TeamPage>("GET", `/api/clubs/${id}/page?system=${system}`)), [id, system]);

  useEffect(() => {
    let active = true;
    api<TeamPage>("GET", `/api/clubs/${id}/page?system=${system}`)
      .then((p) => { if (active) { setPage(p); setError(null); } })
      .catch((e) => active && setError(errorMessage(e)));
    return () => {
      active = false;
    };
    // `me`: the page says what the signed-in player is in this team
  }, [id, system, me, errorMessage]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (!page) {
    return (
      <main className="mx-auto grid w-full max-w-4xl gap-4 p-4">
        {error ? <Alert variant="destructive">{error}</Alert> : <p className="text-muted-foreground">{t("loading")}</p>}
        <Link href="/teams" className="text-sm underline">{t("backToList")}</Link>
      </main>
    );
  }
  const owner = page.you === "OWNER";
  const roleLabel = (role: string) => t(role === "OWNER" ? "roleOwner" : role === "OFFICER" ? "roleOfficer" : "roleMember");

  return (
    <main className="mx-auto grid w-full max-w-4xl gap-4 p-4">
      <Link href="/teams" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" aria-hidden /> {t("backToList")}</Link>
      {error && <Alert variant="destructive">{error}</Alert>}

      <header className="grid gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="font-display text-3xl font-bold">{page.name}</h1>
          {page.you !== "NONE" && <span className="rounded bg-primary/15 px-2 py-0.5 text-xs text-primary">{t("yourTeam")} · {roleLabel(page.you)}</span>}
        </div>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {([
            [t("statPosition"), page.position ? `#${page.position}` : "–"],
            [t("colElo"), page.elo ?? "–"],
            [t("colMembers"), page.members.length],
            [t("statFounded"), format.dateTime(new Date(page.createdAt), { year: "numeric", month: "short", day: "numeric" })],
          ] as const).map(([label, value]) => (
            <div key={label} className="rounded-lg border bg-card px-3 py-2">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt>
              <dd className="font-display text-xl font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </header>

      <Card>
        <CardHeader><CardTitle>{t("membersTitle")}</CardTitle></CardHeader>
        <CardContent className="grid gap-2">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-1.5 pr-2 font-medium">{t("colPlayer")}</th>
                  <th className="py-1.5 pr-2 font-medium">{t("colRank")}</th>
                  <th className="py-1.5 pr-2 text-right font-medium">ELO</th>
                  <th className="py-1.5 pr-2 text-right font-medium">{t("colGames")}</th>
                  <th className="py-1.5 pr-2 font-medium">{t("colSince")}</th>
                  {owner && <th className="py-1.5 font-medium"><span className="sr-only">{t("colAction")}</span></th>}
                </tr>
              </thead>
              <tbody>
                {page.members.map((m) => (
                  <tr key={m.id} className="border-b align-top last:border-0">
                    <td className="py-1.5 pr-2">
                      <Link href={`/players/${m.id}`} className="font-medium hover:underline">{m.name}</Link>
                      {titleOf?.id === m.id ? (
                        <span className="mt-1 flex items-center gap-1">
                          <Input className="h-7 w-44 text-xs" maxLength={40} autoFocus value={titleOf.text} aria-label={t("titleLabel")} placeholder={t("titlePlaceholder")}
                            onChange={(e) => setTitleOf({ id: m.id, text: e.target.value })}
                            onKeyDown={(e) => { if (e.key === "Escape") setTitleOf(null); }} />
                          <Button size="icon" variant="ghost" className="size-7" disabled={busy} aria-label={t("save")}
                            onClick={() => void run(async () => { await api("PUT", `/api/clubs/${page.id}/members/${m.id}/title`, { title: titleOf.text }); setTitleOf(null); })}><Check aria-hidden /></Button>
                          <Button size="icon" variant="ghost" className="size-7" aria-label={t("cancel")} onClick={() => setTitleOf(null)}><X aria-hidden /></Button>
                        </span>
                      ) : (
                        (m.title || owner) && (
                          <span className="flex items-center gap-1 text-xs text-muted-foreground">
                            {m.title ?? t("noTitle")}
                            {owner && <button type="button" className="rounded p-0.5 hover:text-foreground" aria-label={t("editTitleOf", { name: m.name })} title={t("editTitle")} onClick={() => setTitleOf({ id: m.id, text: m.title ?? "" })}><Pencil className="size-3" aria-hidden /></button>}
                          </span>
                        )
                      )}
                    </td>
                    <td className="py-1.5 pr-2">
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${m.role === "OWNER" ? "border-primary text-primary" : m.role === "OFFICER" ? "border-foreground/40" : "text-muted-foreground"}`}>
                        {m.role === "OWNER" ? <Crown className="size-3" aria-hidden /> : m.role === "OFFICER" ? <Shield className="size-3" aria-hidden /> : null}
                        {roleLabel(m.role)}
                      </span>
                    </td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{m.elo ?? "–"}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{m.games}</td>
                    <td className="py-1.5 pr-2 whitespace-nowrap text-muted-foreground">{format.dateTime(new Date(m.since), { year: "numeric", month: "short", day: "numeric" })}</td>
                    {owner && (
                      <td className="py-1.5 text-right">
                        {m.role !== "OWNER" && (
                          <Button size="sm" variant="ghost" disabled={busy} title={t(m.role === "OFFICER" ? "demoteHint" : "promoteHint")}
                            onClick={() => void run(() => api("PUT", `/api/clubs/${page.id}/members/${m.id}/role`, { role: m.role === "OFFICER" ? "MEMBER" : "OFFICER" }))}>
                            <Shield aria-hidden /> {t(m.role === "OFFICER" ? "demote" : "promote")}
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">{t("ranksHint")}{page.you !== "NONE" && <> <Link href="/teams" className="underline">{t("manageLink")}</Link></>}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Trophy className="size-5" aria-hidden /> {t("achievementsTitle")}</CardTitle></CardHeader>
        <CardContent className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {page.achievements.map((a) => <AchievementCard key={a.code} a={a} t={t} />)}
          </div>
          <p className="text-xs text-muted-foreground">{t("achievementsHint")}</p>
        </CardContent>
      </Card>
    </main>
  );
}

type T = ReturnType<typeof useTranslations>;

/** One achievement: how far the team is towards its next level, and the players who brought it about. */
function AchievementCard({ a, t }: { a: TeamAchievement; t: T }) {
  const next = a.goals[a.level];
  const top = a.goals[a.goals.length - 1] ?? 1;
  const reached = a.level > 0;
  const done = a.level >= a.goals.length;
  const share = Math.min(100, Math.round((a.value / (next ?? top)) * 100));
  return (
    <section className={`grid content-start gap-2 rounded-lg border p-3 ${reached ? "border-primary/50 bg-primary/5" : ""}`}>
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold leading-tight">{t(`ach.${a.code}.name`)}</h3>
          <p className="text-xs text-muted-foreground">{t(`ach.${a.code}.text`)}</p>
        </div>
        <span className="flex shrink-0 gap-0.5" role="img" aria-label={t("achLevel", { n: a.level, of: a.goals.length })} title={t("achLevel", { n: a.level, of: a.goals.length })}>
          {a.goals.map((goal, i) => <span key={goal} className={`size-2.5 rounded-full ${i < a.level ? "bg-primary" : "bg-muted"}`} />)}
        </span>
      </header>
      <div>
        <div className="flex items-baseline justify-between text-xs">
          <span className="font-display text-lg font-bold tabular-nums">{a.value}</span>
          <span className="text-muted-foreground">{done ? t("achDone") : t("achNext", { goal: next ?? top })}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full rounded-full bg-primary" style={{ width: `${done ? 100 : share}%` }} />
        </div>
      </div>
      {a.contributors.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">{t("achWho", { n: a.contributors.length })}</summary>
          <ul className="mt-1 grid gap-0.5">
            {a.contributors.map((c) => (
              <li key={c.id} className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate">
                  <Link href={`/players/${c.id}`} className="hover:underline">{c.name}</Link>
                  {c.former && <span className="text-muted-foreground"> · {t("achFormer")}</span>}
                </span>
                <span className="tabular-nums text-muted-foreground">{c.value}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
