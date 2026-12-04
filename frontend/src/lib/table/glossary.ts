// Rules texts shown next to the cards of the online table: States, Classes, Skills, Traits and Combat Arts in
// the rulebook's own words (glossary.json, made by tools/make_glossary.py), and the Spells of a Spellcraft as
// the table knows them. A term on a card ("Charm II", "Survival (Forest)") finds its rule by its bare name.

import { SPELLS } from "@/lib/eld/spells.ts";
import data from "./glossary.json";

export type RuleKind = "state" | "class" | "skill" | "trait" | "art" | "spellcraft";
export interface Rule {
  id: string;
  key: string;
  kind: RuleKind;
  name: string;
  text: string;
  /** The text is the table's own short summary, not the rulebook's wording. */
  summary?: boolean;
}

const ROMAN = ["", "I", "II", "III", "IV", "V"];

/** "Charm II" / "Burn (2)" / "Survival (Difficult, Forest)" -> "charm" / "burn" / "survival". */
export const ruleKey = (term: string): string =>
  term.replace(/\s*\([^)]*\)/g, "").trim().replace(/\s+(?:I|II|III|IV|V)(?:\/(?:I|II|III|IV|V))*$/, "").trim().toLowerCase();

const ENTRIES: Rule[] = (data.entries as Rule[]).slice();
// A Spellcraft: its Spells, level by level (the table's summaries – the Spellbook has the full cards).
for (const school of [...new Set(SPELLS.map((s) => s.school))]) {
  const spells = SPELLS.filter((s) => s.school === school).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  ENTRIES.push({
    id: `spellcraft:${school.toLowerCase()}`,
    key: school.toLowerCase(),
    kind: "spellcraft",
    name: school,
    summary: true,
    text: spells.map((s) => `${ROMAN[s.level] ?? s.level} – ${s.name} (${s.element}, ${s.kind}): ${s.text}`).join("\n\n"),
  });
}

const BY_ID = new Map(ENTRIES.map((e) => [e.id, e]));
/** Which kind wins when a name is used by two (the card's own list says which it means, links guess). */
const ORDER: RuleKind[] = ["state", "trait", "skill", "class", "art", "spellcraft"];

export const ruleById = (id: string): Rule | undefined => BY_ID.get(id);

/** The rule a term of a card means. `kinds`: where to look first (a Skill list looks among Skills). */
export function ruleFor(term: string, kinds: RuleKind[] = ORDER): Rule | undefined {
  const key = ruleKey(term);
  for (const kind of [...kinds, ...ORDER]) {
    const hit = BY_ID.get(`${kind}:${key}`);
    if (hit) return hit;
  }
  return undefined;
}

export type RulePart = string | { id: string; label: string };

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Names a text may link to: as printed, capitalised, without their level; the longest first. */
const LINKABLE = ENTRIES.filter((e) => e.kind !== "spellcraft")
  .map((e) => ({ id: e.id, word: e.name.replace(/\s*\([^)]*\)/g, "").replace(/\s+(?:I|II|III|IV|V)(?:\/(?:I|II|III|IV|V))*$/, "").trim(), kind: e.kind }))
  .filter((x) => x.word.length >= 4)
  .sort((a, b) => b.word.length - a.word.length || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
const FIND = new RegExp(`(?<![A-Za-z-])(${[...new Set(LINKABLE.map((x) => escape(x.word)))].join("|")})(?![A-Za-z])`, "g");
const WORD = new Map<string, string>();
for (const x of LINKABLE) if (!WORD.has(x.word)) WORD.set(x.word, x.id);

/** A text cut into plain pieces and links to other rules (never to `self`). */
export function linkRules(text: string, self?: string): RulePart[] {
  const out: RulePart[] = [];
  let at = 0;
  for (const m of text.matchAll(FIND)) {
    const id = WORD.get(m[1]!);
    if (!id || id === self || m.index === undefined) continue;
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push({ id, label: m[1]! });
    at = m.index + m[1]!.length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
