"use client";

// Before the game: Scheme, Ready, roll-off, the two choices (side of the table / turn order), deployment in
// turns, Start. And during the game: which Phase of the turn it is. The engine keeps the order; this panel
// says whose move it is and offers the buttons.

import { useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { canStartGame, onShelfOf, prepChooser, snailDue } from "@/lib/eld/engine.ts";
import type { Command, Side, TableState, TurnStep } from "@/lib/eld/types.ts";
import { mayControl, type Viewer } from "@/lib/table/game-logic";
import { SIDE_TEXT } from "./colors";

type T = (key: string, values?: Record<string, string | number>) => string;

const STEPS = ["scheme", "ready", "rolloff", "choice", "deploy", "start"] as const;
type PrepStep = (typeof STEPS)[number];

/** Where the preparation stands. */
export function prepStep(st: TableState): PrepStep {
  if (st.prep) return st.prep.stage === "deploy" ? (canStartGame(st) ? "start" : "deploy") : "choice";
  if (st.initiative) return "rolloff";
  const needScheme = ([0, 1] as const).some((s) => st.quest && !st.schemes[s].kept && !st.ready[s]);
  return needScheme ? "scheme" : "ready";
}

export function PrepPanel({ st, viewer, t, sideName, send, placingSnail, onPlaceSnail }: { st: TableState; viewer: Viewer; t: T; sideName: (s: Side) => string; send: (cmd: Command) => void; placingSnail: boolean; onPlaceSnail: () => void }) {
  const [far, setFar] = useState(false);
  const [mode, setMode] = useState<"party" | "alternate">("party");
  const step = prepStep(st);
  const at = STEPS.indexOf(step);
  const p = st.prep;
  const mine = (side: Side): boolean => viewer.canAct && mayControl(viewer, side);
  const name = (side: Side) => <strong style={{ color: SIDE_TEXT[side] }}>{sideName(side)}</strong>;
  const other = (side: Side): Side => (side === 0 ? 1 : 0);

  let body: React.ReactNode = null;
  if (step === "scheme" || step === "ready") {
    const waiting = ([0, 1] as const).filter((s) => !st.ready[s]);
    body = (
      <div className="grid gap-1">
        {([0, 1] as const).map((s) => (
          <p key={s} className="text-xs">
            {name(s)}: {st.ready[s] ? t("ready") : st.quest && !st.schemes[s].kept ? t("prepSchemeMissing") : t("prepSchemeKept")}
          </p>
        ))}
        <p className="text-xs text-muted-foreground">{waiting.some((s) => mine(s) && st.quest && !st.schemes[s].kept) ? t("prepSchemeHint") : t("prepReadyHint")}</p>
      </div>
    );
  } else if (step === "rolloff") body = <p className="text-xs text-muted-foreground">{t("prepRolloffHint")}</p>;
  else if (p && p.stage === "choice") {
    body = mine(p.winner) ? (
      <div className="grid gap-2">
        <p className="text-xs">{t("prepWon", { name: sideName(p.winner) })}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => send({ type: "PREP_TAKE", take: "side" })}>{t("prepTakeSide")}</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => send({ type: "PREP_TAKE", take: "order" })}>{t("prepTakeOrder")}</Button>
        </div>
      </div>
    ) : <p className="text-xs text-muted-foreground">{t("prepWon", { name: sideName(p.winner) })} {t("prepWaitChoice", { name: sideName(p.winner) })}</p>;
  } else if (p && p.stage === "side") {
    const who = prepChooser(p, "side");
    body = mine(who) ? (
      <div className="grid gap-2">
        <p className="text-xs">{t("prepSideTitle", { name: sideName(who) })}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant={far ? "outline" : "default"} onClick={() => setFar(false)}>{t("prepSideKeep")}</Button>
          <Button type="button" size="sm" variant={far ? "default" : "outline"} onClick={() => setFar(true)}>{t("prepSideFar")}</Button>
        </div>
        <p className="text-xs text-muted-foreground">{t("prepModeLabel")}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant={mode === "party" ? "default" : "outline"} onClick={() => setMode("party")}>{t("prepModeParty")}</Button>
          <Button type="button" size="sm" variant={mode === "alternate" ? "default" : "outline"} onClick={() => setMode("alternate")}>{t("prepModeAlternate")}</Button>
        </div>
        <div><Button type="button" size="sm" onClick={() => send({ type: "PREP_SIDE", far, mode })}><Check aria-hidden /> {t("prepConfirm")}</Button></div>
      </div>
    ) : <p className="text-xs text-muted-foreground">{t("prepSideTitle", { name: sideName(who) })}. {t("prepWaitChoice", { name: sideName(who) })}</p>;
  } else if (p && p.stage === "first") {
    const who = prepChooser(p, "order");
    body = mine(who) ? (
      <div className="grid gap-2">
        <p className="text-xs">{t("prepFirstTitle", { name: sideName(who) })}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => send({ type: "PREP_FIRST", first: who })}>{t("prepFirstName", { name: sideName(who) })}</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => send({ type: "PREP_FIRST", first: other(who) })}>{t("prepFirstName", { name: sideName(other(who)) })}</Button>
        </div>
      </div>
    ) : <p className="text-xs text-muted-foreground">{t("prepFirstTitle", { name: sideName(who) })}. {t("prepWaitChoice", { name: sideName(who) })}</p>;
  } else if (p && step === "deploy" && snailDue(st) !== null) {
    // Snail Chase: the Ink Snails come before the models.
    const due = snailDue(st)!;
    const lying = st.markers.filter((k) => k.kind === "snail" && k.owner === due).length;
    body = (
      <div className="grid gap-2">
        <p className="text-xs">{t("prepSnails", { n: lying })} {name(due)}</p>
        {mine(due)
          ? <div><Button type="button" size="sm" variant={placingSnail ? "default" : "outline"} onClick={onPlaceSnail}>{placingSnail ? t("clickTable") : t("prepPlaceSnail")}</Button></div>
          : <p className="text-xs text-muted-foreground">{t("prepWaitChoice", { name: sideName(due) })}</p>}
      </div>
    );
  } else if (p && step === "deploy") {
    const turn = p.turn ?? st.first;
    const left = onShelfOf(st, turn).length;
    body = (
      <div className="grid gap-2">
        <p className="text-xs">
          {t("prepDeployTurn")} {name(turn)} · {p.mode === "party" ? t("prepModeParty") : t("prepModeAlternate")} · {t("prepOnShelf", { a: onShelfOf(st, 0).length, b: onShelfOf(st, 1).length })}
        </p>
        <p className="text-xs text-muted-foreground">{mine(turn) ? t("prepDeployHint") : t("prepWaitDeploy", { name: sideName(turn) })}</p>
        {p.mode === "party" && mine(turn) && !p.done?.[turn] && (
          <div><Button type="button" size="sm" disabled={left > 0} onClick={() => send({ type: "DEPLOY_DONE", side: turn })}>{t("prepDeployDone")}</Button></div>
        )}
      </div>
    );
  } else if (step === "start") body = <p className="text-xs">{t("prepAllDeployed")}</p>;

  return (
    <div className="pointer-events-auto absolute left-2 top-1/2 z-30 w-72 -translate-y-1/2 rounded-xl border border-primary/60 bg-card/95 p-3 shadow-xl" role="region" aria-label={t("prepTitle")}>
      <ol className="mb-2 flex flex-wrap items-center gap-x-1 gap-y-1 text-[11px] font-semibold uppercase tracking-wide">
        {STEPS.map((s, i) => (
          <li key={s} className={`flex items-center gap-1 rounded-full px-2 py-0.5 ${i === at ? "bg-primary text-primary-foreground" : i < at ? "text-primary" : "text-muted-foreground"}`}>
            {i < at ? <Check className="size-3" aria-hidden /> : <span>{i + 1}</span>} {t(`prepStep.${s}`)}
          </li>
        ))}
      </ol>
      {body}
    </div>
  );
}

const PHASES: { id: "strategic" | "upkeep" | "tactical" | "end"; key: string }[] = [
  { id: "strategic", key: "phaseStrategic" },
  { id: "upkeep", key: "phaseUpkeep" },
  { id: "tactical", key: "phaseTactical" },
  { id: "end", key: "phaseEnd" },
];

/** The four Phases of the Active Player's turn, the current one lit. The Upkeep passes in a moment: it is lit by a banner only. */
export function PhaseTrack({ step, upkeep, t }: { step: TurnStep | undefined; upkeep: boolean; t: T }) {
  if (!step) return null;
  const now = upkeep ? "upkeep" : step;
  const at = PHASES.findIndex((x) => x.id === now);
  return (
    <ol className="flex shrink-0 items-center gap-1 text-[11px] font-semibold uppercase tracking-wide" aria-label={t("phaseTrack")}>
      {PHASES.map((x, i) => (
        <li key={x.id} aria-current={i === at ? "step" : undefined} className={`rounded-full px-2 py-0.5 ${i === at ? "bg-primary text-primary-foreground" : i < at ? "text-primary/70" : "text-muted-foreground"}`}>{t(x.key)}</li>
      ))}
    </ol>
  );
}
