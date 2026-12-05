"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Mail, Map as MapIcon, Swords, Trash2, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DeploymentPreview } from "@/components/table/deployment-preview";
import { NativeSelect } from "@/components/ui/native-select";
import { useAuth } from "@/components/auth/auth-provider";
import { useErrorMessage } from "@/components/auth/use-error-message";
import { MapPicker } from "@/components/table/map-picker";
import { InviteLink } from "@/components/table/invite-links";
import { PlayerSearch } from "@/components/table/player-search";
import type { SearchHit } from "@/lib/players";
import { api } from "@/lib/api";
import { listLabel, type ArmyListSummary } from "@/lib/army-lists";
import { fetchGameMaps, gameMapChoices, type GameMapChoice } from "@/lib/table/game-maps";
import {
  MEASURE_MODES, inviteLink, type CreatedTable, type InviteKind, type MapSummary, type MeasureMode, type TableInvitation,
  type TableMode, type TableSummary,
} from "@/lib/table/api";
import { useGameContent } from "@/lib/content";

/** "Online play": my tables, a new table (map + list → invitation link). */
export function TablesHome() {
  const t = useTranslations("table");
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const { me, loading } = useAuth();
  const [tables, setTables] = useState<TableSummary[] | null>(null);
  const [lists, setLists] = useState<ArmyListSummary[]>([]);
  const [map, setMap] = useState<MapSummary | null>(null);
  const [listId, setListId] = useState("");
  const [questCode, setQuestCode] = useState("");
  const content = useGameContent();
  const [measureMode, setMeasureMode] = useState<MeasureMode>("ASSISTED");
  const [withJudge, setWithJudge] = useState(false);
  const [withObservers, setWithObservers] = useState(false);
  const [opponent, setOpponent] = useState<SearchHit | null>(null);
  const [mode, setMode] = useState<TableMode>("STANDARD");
  // A standard table is 2D (a WarBracket map from above) or 3D (a map of the game, drawn with models).
  const [view, setView] = useState<"2D" | "3D">("2D");
  // Maps of the game (built-in and the admin's published ones): each is a pair, playable in 3D and in 2D.
  const [gameMaps, setGameMaps] = useState<GameMapChoice[]>(() => gameMapChoices([]));
  const [gameMap, setGameMap] = useState(() => gameMapChoices([])[0]?.id ?? "");
  // 2D table: "" = a map from the 2D library (picked below), otherwise the 2D version of a map of the game.
  const [flatGameMap, setFlatGameMap] = useState("");
  const [invitations, setInvitations] = useState<TableInvitation[]>([]);
  const [invite, setInvite] = useState<{ id: string; links: { kind: InviteKind; link: string }[]; invited: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && !me) router.replace("/login");
  }, [loading, me, router]);

  useEffect(() => {
    if (!me) return;
    api<TableSummary[]>("GET", "/api/tables/mine").then(setTables).catch((e) => setError(errorMessage(e)));
    api<ArmyListSummary[]>("GET", "/api/army-lists").then(setLists).catch(() => setLists([]));
    api<TableInvitation[]>("GET", "/api/tables/invitations").then(setInvitations).catch(() => setInvitations([]));
    fetchGameMaps().then((stored) => {
      const all = gameMapChoices(stored);
      setGameMaps(all);
      setGameMap((id) => (all.some((m) => m.id === id) ? id : (all[0]?.id ?? "")));
    }).catch(() => undefined);
  }, [me, errorMessage]);

  const create = async () => {
    const threeD = mode === "STANDARD" && view === "3D";
    const flat = mode === "STANDARD" && view === "2D" && flatGameMap !== "";
    if (mode === "STANDARD" && (!listId || (threeD ? !gameMap : !flat && !map))) return;
    setBusy(true);
    setError(null);
    try {
      const options = { questCode: questCode || null, measureMode, judge: mode !== "STANDARD" && withJudge, observers: withObservers, opponentId: opponent?.id ?? null };
      const res = mode === "SANDBOX"
        ? await api<CreatedTable>("POST", "/api/tables/sandbox", options)
        : await api<CreatedTable>("POST", "/api/tables", threeD ? { ...options, gameMap, viewMode: "3D", listId }
          : flat ? { ...options, gameMap: flatGameMap, viewMode: "2D", listId } : { ...options, mapId: map!.id, listId });
      const links: { kind: InviteKind; link: string }[] = [{ kind: "PLAYER", link: inviteLink("PLAYER", res.invite) }];
      if (res.judgeInvite) links.push({ kind: "JUDGE", link: inviteLink("JUDGE", res.judgeInvite) });
      if (res.watchInvite) links.push({ kind: "WATCH", link: inviteLink("WATCH", res.watchInvite) });
      setInvite({ id: res.id, links, invited: opponent?.displayName ?? null });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-5xl gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-2xl">{t("title")}</h1>
        <Button asChild variant="outline"><Link href="/maps"><MapIcon aria-hidden /> {t("mapsLink")}</Link></Button>
      </div>
      <p className="text-sm text-muted-foreground">{t("intro")}</p>
      {error && <Alert variant="destructive">{error}</Alert>}

      {invitations.length > 0 && (
        <Card className="border-primary/60">
          <CardHeader><CardTitle className="flex items-center gap-2"><Mail className="size-5" aria-hidden /> {t("invitationsTitle")}</CardTitle></CardHeader>
          <CardContent>
            <ul className="grid gap-2">
              {invitations.map((x) => (
                <li key={x.id}>
                  <Link href={`/tables/join?table=${x.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-2 hover:bg-accent">
                    <Swords className="size-4" aria-hidden />
                    <span className="font-medium">{x.mapName}</span>
                    <span className="text-sm text-muted-foreground">{t("invitedBy", { name: x.from.name })}</span>
                    <Badge className="ml-auto">{t("answerInvitation")}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>{t("myTables")}</CardTitle></CardHeader>
        <CardContent>
          {tables === null ? <p className="text-sm text-muted-foreground">{t("loading")}</p> : tables.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noTables")}</p>
          ) : (
            <ul className="grid gap-2">
              {tables.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center gap-2">
                  <Link href={`/tables/${x.id}`} className="flex min-w-0 flex-1 flex-wrap items-center gap-2 rounded-md border p-2 hover:bg-accent">
                    <Swords className="size-4" aria-hidden />
                    <span className="font-medium">{x.mode === "SANDBOX" ? t("freeGame") : x.mapName}</span>
                    <span className="text-sm text-muted-foreground">
                      {x.playerA.name} – {x.playerB?.name ?? (x.mode === "SANDBOX" ? t("soloShort") : t("waitingShort"))}
                    </span>
                    {x.role !== "PLAYER" && <Badge variant="secondary" className="ml-auto">{t(`role.${x.role}`)}</Badge>}
                    <Badge variant="outline" className={x.role !== "PLAYER" ? "" : "ml-auto"}>{t(`status.${x.status}`)}</Badge>
                  </Link>
                  {x.deletable && (() => {
                    // Alone at the table: removed at once. With an opponent: both have to agree.
                    const alone = !x.playerB || x.playerB.userId === x.playerA.userId;
                    const mine = x.deleteOk[x.yourSide] === true;
                    const theirs = !alone && x.deleteOk[x.yourSide === 0 ? 1 : 0] === true;
                    const ask = (agree: boolean) => {
                      if (agree && !window.confirm(t(alone ? "deleteConfirmAlone" : theirs ? "deleteConfirmBoth" : "deleteConfirmAsk"))) return;
                      setError(null);
                      api<{ deleted: boolean }>("POST", `/api/tables/${x.id}/delete`, { agree })
                        .then(() => api<TableSummary[]>("GET", "/api/tables/mine").then(setTables))
                        .catch((e) => setError(errorMessage(e)));
                    };
                    return (
                      <span className="flex items-center gap-2">
                        {theirs && !mine && <span className="text-xs text-amber-500">{t("deleteTheyAsk")}</span>}
                        {mine
                          ? <Button type="button" size="sm" variant="ghost" title={t("deleteWaiting")} onClick={() => ask(false)}><X aria-hidden /> {t("deleteWithdraw")}</Button>
                          : <Button type="button" size="sm" variant={theirs ? "default" : "ghost"} title={t(alone ? "deleteHintAlone" : "deleteHint")} onClick={() => ask(true)}><Trash2 aria-hidden /> {t(theirs ? "deleteAgree" : "deleteGame")}</Button>}
                      </span>
                    );
                  })()}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-muted-foreground">{t("staleHint")}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t("newTable")}</CardTitle></CardHeader>
        <CardContent className="grid gap-4">
          {invite ? (
            <div className="grid gap-2">
              <Alert variant="success">{t("inviteReady")}</Alert>
              {invite.invited && <Alert>{t("invitationSent", { name: invite.invited })}</Alert>}
              {invite.links.map((l) => <InviteLink key={l.kind} kind={l.kind} link={l.link} />)}
              <p className="text-xs text-muted-foreground">{t("linksOnce")}</p>
              <Button asChild><Link href={`/tables/${invite.id}`}>{t("openTable")}</Link></Button>
            </div>
          ) : (
            <>
              <section className="grid gap-2">
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={t("gameMode")}>
                  {(["STANDARD", "SANDBOX"] as const).map((m) => (
                    <label key={m} className={`flex cursor-pointer gap-2 rounded-lg border p-3 text-sm ${mode === m ? "border-primary bg-primary/5" : ""}`}>
                      <input type="radio" name="table-mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="mt-0.5" />
                      <span className="grid gap-0.5">
                        <span className="font-medium">{t(`modeName.${m}`)}</span>
                        <span className="text-xs text-muted-foreground">{t(`modeHelp.${m}`)}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </section>
              {mode === "STANDARD" && (<>
              <section className="grid gap-2">
                <h2 className="text-sm font-medium">{t("step1Map")}</h2>
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={t("viewMode")}>
                  {(["2D", "3D"] as const).map((v) => (
                    <label key={v} className={`flex cursor-pointer gap-2 rounded-lg border p-3 text-sm ${view === v ? "border-primary bg-primary/5" : ""}`}>
                      <input type="radio" name="table-view" value={v} checked={view === v} onChange={() => setView(v)} className="mt-0.5" />
                      <span className="grid gap-0.5">
                        <span className="font-medium">{t(`viewName.${v}`)}</span>
                        <span className="text-xs text-muted-foreground">{t(`viewHelp.${v}`)}</span>
                      </span>
                    </label>
                  ))}
                </div>
                {view === "2D" ? (<>
                  <NativeSelect value={flatGameMap} onChange={(e) => setFlatGameMap(e.target.value)} aria-label={t("mapSource")}>
                    <option value="">{t("mapFromLibrary")}</option>
                    {gameMaps.length > 0 && (
                      <optgroup label={t("officialMaps")}>
                        {gameMaps.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                      </optgroup>
                    )}
                  </NativeSelect>
                  {flatGameMap === "" && <MapPicker selected={map?.id} onSelect={setMap} />}
                </>) : gameMaps.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("noMaps3d")}</p>
                ) : (
                  <NativeSelect value={gameMap} onChange={(e) => setGameMap(e.target.value)} aria-label={t("map3d")}>
                    {gameMaps.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </NativeSelect>
                )}
              </section>
              <section className="grid gap-2">
                <h2 className="text-sm font-medium">{t("step2List")}</h2>
                {lists.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t.rich("noLists", { link: (c) => <Link className="underline" href="/lists">{c}</Link> })}</p>
                ) : (
                  <NativeSelect value={listId} onChange={(e) => setListId(e.target.value)} aria-label={t("step2List")}>
                    <option value="">{t("chooseList")}</option>
                    {lists.map((l) => <option key={l.id} value={l.id}>{listLabel(l)} · {l.totalPoints} pkt</option>)}
                  </NativeSelect>
                )}
              </section>
              </>)}
              <section className="grid gap-2">
                <h2 className="text-sm font-medium">{t("stepOpponent")}</h2>
                <PlayerSearch value={opponent} onChange={setOpponent} id="table-opponent" />
                <p className="text-xs text-muted-foreground">{t("opponentHelp")}</p>
              </section>
              <section className="grid gap-2">
                <h2 className="text-sm font-medium">{t("step3Quest")}</h2>
                <NativeSelect value={questCode} onChange={(e) => setQuestCode(e.target.value)} aria-label={t("step3Quest")}>
                  <option value="">{t("noQuest")}</option>
                  {(content?.quests ?? []).map((q) => <option key={q.code} value={q.code}>{q.name}</option>)}
                </NativeSelect>
                <DeploymentPreview quest={content?.quests.find((q) => q.code === questCode) ?? null} />
              </section>
              <section className="grid gap-2">
                <h2 className="text-sm font-medium">{t("step4Options")}</h2>
                {/* Standard tables play by the game engine: it measures by its own rules and has no judge yet. */}
                {mode === "STANDARD" && <p className="text-xs text-muted-foreground">{t("gameEngineNote")}</p>}
                {mode !== "STANDARD" && (
                  <label className="grid gap-1 text-sm">{t("measureMode")}
                    <NativeSelect value={measureMode} onChange={(e) => setMeasureMode(e.target.value as MeasureMode)}>
                      {MEASURE_MODES.map((m) => <option key={m} value={m}>{t(`measure.${m}`)}</option>)}
                    </NativeSelect>
                    <span className="text-xs text-muted-foreground">{t(`measureHelp.${measureMode}`)}</span>
                  </label>
                )}
                {mode !== "STANDARD" && (
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" checked={withJudge} onChange={(e) => setWithJudge(e.target.checked)} />
                    <span>{t("withJudge")}<span className="block text-xs text-muted-foreground">{t("judgeHelp")}</span></span>
                  </label>
                )}
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" checked={withObservers} onChange={(e) => setWithObservers(e.target.checked)} />
                  <span>{t("observersAllowed")}<span className="block text-xs text-muted-foreground">{t("observersHelp")}</span></span>
                </label>
              </section>
              <Button disabled={busy || (mode === "STANDARD" && (!listId || (view === "3D" ? !gameMap : flatGameMap === "" && !map)))} onClick={() => void create()}>
                {mode === "SANDBOX" ? t("createSandbox") : t("createTable")}
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
