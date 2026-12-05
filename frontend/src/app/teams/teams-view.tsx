"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, Crown, LogOut, Trash2, UserPlus, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/components/auth/auth-provider";
import { useErrorMessage } from "@/components/auth/use-error-message";
import { PlayerSearch } from "@/components/table/player-search";
import { api } from "@/lib/api";
import type { ClubView, MyClubs, TeamRow } from "@/lib/clubs";
import { useGameSystem } from "@/components/game-system-provider";
import type { SearchHit } from "@/lib/players";

/** The player's team (or how to get one): found a team, join by a link, answer invitations, ask to join. */
export function TeamsView() {
  const t = useTranslations("teams");
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const invite = useSearchParams().get("invite");
  const { me, loading } = useAuth();
  const [mine, setMine] = useState<MyClubs | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const { system } = useGameSystem();
  const [pick, setPick] = useState<SearchHit | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [rename, setRename] = useState<string | null>(null);

  const load = useCallback(async () => setMine(await api<MyClubs>("GET", "/api/clubs/mine")), []);

  /** Runs a change, then reads the state again; an error is shown above the page. */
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

  useEffect(() => {
    if (loading) return;
    if (!me) return;
    let active = true;
    (async () => {
      try {
        // An invitation link: opening it while signed in joins the team.
        if (invite) await api<ClubView>("POST", "/api/clubs/join", { invite });
      } catch (e) {
        if (active) setError(errorMessage(e));
      }
      try {
        const m = await api<MyClubs>("GET", "/api/clubs/mine");
        if (active) setMine(m);
        if (invite) router.replace("/teams");
      } catch (e) {
        if (active) setError(errorMessage(e));
      }
    })();
    return () => {
      active = false;
    };
  }, [loading, me, invite, router, errorMessage]);

  // The list of teams: founded teams and names typed in by hand, with their size and mean rating in this game system.
  // Read again whenever the player's own state changes (a team was founded, joined or left).
  useEffect(() => {
    if (loading || (me && !mine)) return;
    let active = true;
    api<TeamRow[]>("GET", `/api/clubs/ranking?system=${system}`)
      .then((l) => active && setTeams(l))
      .catch(() => active && setTeams([]));
    return () => {
      active = false;
    };
  }, [loading, me, mine, system]);

  if (loading || (me && !mine)) return <p className="p-6 text-muted-foreground">{error ?? t("loading")}</p>;
  // A visitor who is not signed in sees the list of teams only.
  const guest = !me;
  const state: MyClubs = mine ?? { club: null, invitations: [], requests: [] };
  const club = state.club;
  const owner = club?.you === "OWNER";
  /** The owner and officers invite players and answer requests. */
  const manager = owner || club?.you === "OFFICER";
  const linkUrl = link ? `${window.location.origin}/teams?invite=${link}` : null;
  const needle = query.trim().toLocaleLowerCase();
  const shownTeams = needle ? teams.filter((r) => r.name.toLocaleLowerCase().includes(needle)) : teams;

  return (
    <main className="mx-auto grid w-full max-w-3xl gap-4 p-4">
      <h1 className="font-display text-2xl">{t("title")}</h1>
      {error && <Alert variant="destructive">{error}</Alert>}
      {guest && <Alert>{t(invite ? "loginToJoin" : "loginRequired")} <Link className="underline" href="/login">{t("login")}</Link></Alert>}

      {guest ? null : club ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              <Link href={`/teams/${club.id}`} className="hover:underline">{club.name}</Link>
              {owner && <span className="rounded bg-primary/15 px-2 py-0.5 text-xs font-normal text-primary">{t("youOwn")}</span>}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <p className="text-sm"><Link href={`/teams/${club.id}`} className="underline">{t("openPage")}</Link> <span className="text-muted-foreground">– {t("openPageHint")}</span></p>
            <ul className="grid gap-1">
              {club.members.map((m) => (
                <li key={m.id} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm">
                  <Link href={`/players/${m.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{m.name}</Link>
                  {m.id === club.ownerId && <span className="flex items-center gap-1 text-xs text-muted-foreground"><Crown className="size-3.5" aria-hidden /> {t("owner")}</span>}
                  {owner && m.id !== club.ownerId && (
                    <>
                      <Button size="sm" variant="ghost" disabled={busy}
                        onClick={() => { if (window.confirm(t("transferConfirm", { name: m.name }))) void run(() => api("POST", `/api/clubs/${club.id}/owner`, { userId: m.id })); }}>
                        <Crown aria-hidden /> {t("transfer")}
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy} aria-label={t("removeNamed", { name: m.name })}
                        onClick={() => { if (window.confirm(t("removeConfirm", { name: m.name }))) void run(() => api("DELETE", `/api/clubs/${club.id}/members/${m.id}`)); }}>
                        <X aria-hidden /> {t("remove")}
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ul>

            {manager && club.requests.length > 0 && (
              <section className="grid gap-1">
                <h2 className="text-sm font-semibold">{t("requestsTitle")}</h2>
                {club.requests.map((p) => (
                  <div key={p.id} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm">
                    <Link href={`/players/${p.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{p.name}</Link>
                    <Button size="sm" disabled={busy} onClick={() => void run(() => api("POST", `/api/clubs/${club.id}/requests/${p.id}/accept`))}><Check aria-hidden /> {t("accept")}</Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => api("POST", `/api/clubs/${club.id}/requests/${p.id}/decline`))}><X aria-hidden /> {t("decline")}</Button>
                  </div>
                ))}
              </section>
            )}

            {manager && (
              <section className="grid gap-2">
                <h2 className="text-sm font-semibold">{t("inviteTitle")}</h2>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-0 flex-1"><PlayerSearch id="team-invite" value={pick} onChange={setPick} disabled={busy} /></div>
                  <Button size="sm" disabled={busy || !pick}
                    onClick={() => void run(async () => { await api("POST", `/api/clubs/${club.id}/invitations`, { userId: pick!.id }); setPick(null); })}>
                    <UserPlus aria-hidden /> {t("invite")}
                  </Button>
                </div>
                {club.invitations.map((p) => (
                  <div key={p.id} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">{p.name} <span className="text-xs text-muted-foreground">· {t("invited")}</span></span>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => api("DELETE", `/api/clubs/${club.id}/invitations/${p.id}`))}><X aria-hidden /> {t("cancel")}</Button>
                  </div>
                ))}
                {owner && <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" disabled={busy}
                    onClick={() => void run(async () => { setLink((await api<{ invite: string }>("POST", `/api/clubs/${club.id}/link`)).invite); setCopied(false); })}>
                    {t(club.hasLink ? "newLink" : "makeLink")}
                  </Button>
                  {club.hasLink && (
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(async () => { await api("DELETE", `/api/clubs/${club.id}/link`); setLink(null); })}>{t("closeLink")}</Button>
                  )}
                </div>}
                {linkUrl && (
                  <div className="flex items-center gap-2">
                    <Input readOnly value={linkUrl} aria-label={t("linkLabel")} onFocus={(e) => e.currentTarget.select()} />
                    <Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(linkUrl).then(() => setCopied(true)).catch(() => undefined)}>
                      <Copy aria-hidden /> {t(copied ? "copied" : "copy")}
                    </Button>
                  </div>
                )}
                {owner && <p className="text-xs text-muted-foreground">{t("linkHint")}</p>}
              </section>
            )}

            {owner ? (
              <section className="grid gap-2 border-t pt-3">
                {rename === null ? (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => setRename(club.name)}>{t("rename")}</Button>
                    <Button size="sm" variant="ghost" disabled={busy}
                      onClick={() => { if (window.confirm(t("dissolveConfirm", { name: club.name }))) void run(() => api("DELETE", `/api/clubs/${club.id}`)); }}>
                      <Trash2 aria-hidden /> {t("dissolve")}
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="grid min-w-0 flex-1 gap-1">
                      <Label htmlFor="team-rename">{t("name")}</Label>
                      <Input id="team-rename" maxLength={80} value={rename} onChange={(e) => setRename(e.target.value)} />
                    </div>
                    <Button size="sm" disabled={busy || rename.trim().length < 3}
                      onClick={() => void run(async () => { await api("PATCH", `/api/clubs/${club.id}`, { name: rename.trim() }); setRename(null); })}>{t("save")}</Button>
                    <Button size="sm" variant="ghost" onClick={() => setRename(null)}>{t("cancel")}</Button>
                  </div>
                )}
                <p className="text-xs text-muted-foreground">{t("ownerHint")}</p>
              </section>
            ) : (
              <div className="border-t pt-3">
                <Button size="sm" variant="outline" disabled={busy}
                  onClick={() => { if (window.confirm(t("leaveConfirm", { name: club.name }))) void run(() => api("DELETE", `/api/clubs/${club.id}/members/${me!.id}`)); }}>
                  <LogOut aria-hidden /> {t("leave")}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          {state.invitations.length > 0 && (
            <Card>
              <CardHeader><CardTitle>{t("myInvitations")}</CardTitle></CardHeader>
              <CardContent className="grid gap-1">
                {state.invitations.map((c) => (
                  <div key={c.id} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm">
                    <span className="min-w-0 flex-1 truncate"><span className="font-medium">{c.name}</span> <span className="text-xs text-muted-foreground">· {t("ownerIs", { name: c.owner })}</span></span>
                    <Button size="sm" disabled={busy} onClick={() => void run(() => api("POST", `/api/clubs/${c.id}/invitations/accept`))}><Check aria-hidden /> {t("join")}</Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => api("POST", `/api/clubs/${c.id}/invitations/decline`))}><X aria-hidden /> {t("decline")}</Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader><CardTitle>{t("createTitle")}</CardTitle></CardHeader>
            <CardContent className="grid gap-2">
              <div className="flex flex-wrap items-end gap-2">
                <div className="grid min-w-0 flex-1 gap-1">
                  <Label htmlFor="team-name">{t("name")}</Label>
                  <Input id="team-name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <Button disabled={busy || name.trim().length < 3}
                  onClick={() => void run(async () => { await api("POST", "/api/clubs", { name: name.trim() }); setName(""); })}>{t("create")}</Button>
              </div>
              <p className="text-xs text-muted-foreground">{t("createHint")}</p>
            </CardContent>
          </Card>

        </>
      )}

      <Card>
        <CardHeader><CardTitle>{t(club || guest ? "listTitle" : "findTitle")}</CardTitle></CardHeader>
        <CardContent className="grid gap-2">
          <Input value={query} maxLength={80} placeholder={t("findPlaceholder")} aria-label={t("findPlaceholder")} onChange={(e) => setQuery(e.target.value)} />
          {shownTeams.length === 0 ? <p className="text-sm text-muted-foreground">{t(teams.length === 0 ? "noTeamsYet" : "noTeams")}</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="w-8 py-1.5 pr-2 font-medium">#</th>
                    <th className="py-1.5 pr-2 font-medium">{t("colTeam")}</th>
                    <th className="py-1.5 pr-2 text-right font-medium">{t("colMembers")}</th>
                    <th className="py-1.5 pr-2 text-right font-medium" title={t("colEloHint")}>{t("colElo")}</th>
                    <th className="py-1.5 pr-2 text-right font-medium">{t("colGames")}</th>
                    {!club && !guest && <th className="py-1.5 font-medium"><span className="sr-only">{t("colAction")}</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {shownTeams.map((r) => {
                    const asked = r.id !== null && state.requests.some((x) => x.id === r.id);
                    return (
                      <tr key={r.id ?? `typed:${r.name}`} className={`border-b last:border-0 ${club && r.id === club.id ? "bg-primary/10" : ""}`}>
                        <td className="py-1.5 pr-2 tabular-nums text-muted-foreground">{r.elo === null ? "–" : r.position}</td>
                        <td className="py-1.5 pr-2">
                          {r.id ? <Link href={`/teams/${r.id}`} className="font-medium hover:underline">{r.name}</Link> : <span className="font-medium">{r.name}</span>}
                          <span className="block text-xs text-muted-foreground">{r.owner ? t("ownerIs", { name: r.owner }) : t("typedIn")}</span>
                        </td>
                        <td className="py-1.5 pr-2 text-right tabular-nums">{r.members}</td>
                        <td className="py-1.5 pr-2 text-right tabular-nums">{r.elo ?? "–"}</td>
                        <td className="py-1.5 pr-2 text-right tabular-nums">{r.games}</td>
                        {!club && !guest && (
                          <td className="py-1.5 text-right">
                            {r.id === null ? (
                              <Button size="sm" variant="outline" disabled={busy} title={t("foundHint")}
                                onClick={() => { if (window.confirm(t("foundConfirm", { name: r.name }))) void run(() => api("POST", "/api/clubs", { name: r.name })); }}>{t("found")}</Button>
                            ) : asked ? (
                              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => api("DELETE", `/api/clubs/${r.id}/requests`))}><X aria-hidden /> {t("withdraw")}</Button>
                            ) : (
                              <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => api("POST", `/api/clubs/${r.id}/requests`))}>{t("ask")}</Button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-muted-foreground">{t("listHint")}{!club && !guest && ` ${t("askHint")}`}</p>
        </CardContent>
      </Card>
    </main>
  );
}
