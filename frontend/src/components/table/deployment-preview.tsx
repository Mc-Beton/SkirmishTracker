"use client";

import { useLocale, useTranslations } from "next-intl";
import type { Quest } from "@/lib/content";
import { deploymentZones, type Deployment } from "@/lib/table/deployment.ts";

const COLORS = ["217,180,90", "200,70,70"];

/** What a Quest puts on the table besides the Deployment Zones, on a 36″ × 36″ field (y runs down, player 1 at the bottom). */
type Mark =
  | { kind: "obelisk" | "intrigue" | "cache" | "hostile" | "stone" | "clue" | "snail" | "vine" | "avatar"; x: number; y: number; ring?: number }
  | { kind: "centerLine" }
  | { kind: "quarters" };

/** From the maps of the Competitive Quests, Season 2. Corner Quests: player 1 bottom right, player 2 top left. */
const QUEST_MARKS: Record<string, Mark[]> = {
  OPEN_HOSTILITIES: [],
  AWAITING_REINFORCEMENTS: [{ kind: "obelisk", x: 18, y: 18, ring: 7 }],
  TREASURE_HUNT: [{ kind: "centerLine" }, { kind: "intrigue", x: 9, y: 18 }, { kind: "intrigue", x: 27, y: 18 }],
  SUPPLY_RUN: [
    { kind: "centerLine" },
    { kind: "intrigue", x: 9, y: 18 }, { kind: "intrigue", x: 27, y: 18 },
    { kind: "hostile", x: 6.3, y: 18 }, { kind: "hostile", x: 29.7, y: 18 },
    { kind: "cache", x: 18, y: 27.2 }, { kind: "cache", x: 18, y: 8.8 },
  ],
  MAGIC_STONES: [{ kind: "centerLine" }, { kind: "stone", x: 9, y: 18 }, { kind: "stone", x: 18, y: 18 }, { kind: "stone", x: 27, y: 18 }],
  QUARTER_WAR: [{ kind: "quarters" }],
  CLUE_TRAIL: [{ kind: "centerLine" }, { kind: "clue", x: 6, y: 18 }, { kind: "clue", x: 14, y: 18 }, { kind: "clue", x: 22, y: 18 }, { kind: "clue", x: 30, y: 18 }],
  SNAIL_CHASE: [{ kind: "centerLine" }, { kind: "snail", x: 12, y: 32 }, { kind: "snail", x: 24, y: 32 }, { kind: "snail", x: 12, y: 4 }, { kind: "snail", x: 24, y: 4 }],
  TOXIC_INFESTATION: [{ kind: "vine", x: 31, y: 5, ring: 2 }, { kind: "vine", x: 5, y: 31, ring: 2 }, { kind: "avatar", x: 18, y: 18 }],
};

const HUE: Record<string, string> = {
  obelisk: "#e879f9", intrigue: "#22d3ee", cache: "#f472b6", hostile: "#ef4444", stone: "#e879f9", clue: "#e879f9", snail: "#a78bfa", vine: "#4ade80", avatar: "#ef4444",
};

/** One shape per kind, so the sketch reads without its colours. */
function Glyph({ kind, x, y, s = 1.5 }: { kind: string; x: number; y: number; s?: number }) {
  const fill = HUE[kind] ?? "currentColor";
  const common = { fill, stroke: "rgba(0,0,0,.65)", strokeWidth: 0.25 };
  if (kind === "obelisk" || kind === "stone" || kind === "clue") return <polygon points={`${x},${y - s} ${x + s * 0.75},${y} ${x},${y + s} ${x - s * 0.75},${y}`} {...common} />;
  if (kind === "intrigue" || kind === "cache") return <rect x={x - s * 0.8} y={y - s * 0.8} width={s * 1.6} height={s * 1.6} rx={kind === "cache" ? 0 : 0.5} {...common} fill={kind === "cache" ? "none" : fill} stroke={kind === "cache" ? fill : common.stroke} strokeWidth={kind === "cache" ? 0.55 : 0.25} />;
  if (kind === "hostile" || kind === "avatar") return <polygon points={`${x},${y - s} ${x + s},${y + s * 0.8} ${x - s},${y + s * 0.8}`} {...common} />;
  if (kind === "snail") return <circle cx={x} cy={y} r={s * 0.8} fill="none" stroke={fill} strokeWidth={0.55} />;
  return <circle cx={x} cy={y} r={s * 0.8} {...common} />;
}

/** A small sketch of the Quest's table (36″ × 36″): Deployment Zones, tokens, markers and Hostiles, with a legend. */
export function DeploymentPreview({ quest, size = 88 }: { quest: Quest | null; size?: number }) {
  const t = useTranslations("table");
  const locale = useLocale();
  const kind: Deployment = quest?.deploymentType ?? "STANDARD";
  const zones = deploymentZones(36, 36, kind);
  const text = quest ? (locale === "pl" ? quest.deployment.pl : quest.deployment.en) : t("deploymentKind.STANDARD");
  const marks = (quest && QUEST_MARKS[quest.code]) || [];
  const legend = [...new Set(marks.map((m) => m.kind))];
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground">
      <svg viewBox="0 0 36 36" width={size} height={size} role="img" aria-label={`${t(`deploymentKind.${kind}`)}${legend.length ? `: ${legend.map((k) => t(`sketch.${k}`)).join(", ")}` : ""}`}
        className="shrink-0 rounded-sm border bg-muted/40">
        {zones.map((z) => (
          <polygon key={z.side} points={z.points.map((p) => `${p.x},${p.y}`).join(" ")}
            fill={`rgba(${COLORS[z.side]},.35)`} stroke={`rgba(${COLORS[z.side]},.9)`} strokeWidth={0.4} strokeDasharray="1 1" />
        ))}
        {marks.map((m, i) => {
          if (m.kind === "centerLine") return <line key={i} x1={0} y1={18} x2={36} y2={18} stroke="currentColor" strokeOpacity={0.45} strokeWidth={0.3} strokeDasharray="1.2 1.2" />;
          if (m.kind === "quarters") return (
            <g key={i} stroke="currentColor" strokeOpacity={0.7} strokeWidth={0.45}>
              <line x1={18} y1={0} x2={18} y2={36} />
              <line x1={0} y1={18} x2={36} y2={18} />
              {[[9, 9, "1"], [27, 9, "2"], [27, 27, "3"], [9, 27, "4"]].map(([x, y, n]) => <text key={n} x={x} y={Number(y) + 1.2} textAnchor="middle" fontSize={3.4} stroke="none" fill="currentColor" fillOpacity={0.7}>{n}</text>)}
            </g>
          );
          return (
            <g key={i}>
              {m.ring && <circle cx={m.x} cy={m.y} r={m.ring} fill={HUE[m.kind]} fillOpacity={0.12} stroke={HUE[m.kind]} strokeWidth={0.3} strokeDasharray="1 0.8" />}
              <Glyph kind={m.kind} x={m.x} y={m.y} />
            </g>
          );
        })}
        <text x={kind === "CORNER" ? 32.5 : 18} y={kind === "CORNER" ? 33.5 : 34.5} textAnchor="middle" fontSize={3} fill="currentColor">1</text>
        <text x={kind === "CORNER" ? 3.5 : 18} y={kind === "CORNER" ? 4.5 : 4} textAnchor="middle" fontSize={3} fill="currentColor">2</text>
      </svg>
      <span>
        <span className="font-medium text-foreground">{t(`deploymentKind.${kind}`)}</span>
        <br />
        {text}
        {legend.length > 0 && (
          <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
            {legend.map((k) => (
              <span key={k} className="inline-flex items-center gap-1">
                {k === "centerLine" || k === "quarters"
                  ? <svg viewBox="0 0 4 4" width={12} height={12} aria-hidden><line x1={0} y1={2} x2={4} y2={2} stroke="currentColor" strokeWidth={0.5} strokeDasharray={k === "centerLine" ? "1 0.8" : undefined} /></svg>
                  : <svg viewBox="-2 -2 4 4" width={12} height={12} aria-hidden><Glyph kind={k} x={0} y={0} s={1.6} /></svg>}
                {t(`sketch.${k}`)}
              </span>
            ))}
          </span>
        )}
      </span>
    </div>
  );
}
