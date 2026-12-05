// Rules texts shown next to the cards of the online table: States, Classes, Skills, Traits and Combat Arts in
// the rulebook's own words, Spells in the Spellbook's and Upgrades in the words of their cards (glossary.json,
// made by tools/make_glossary.py). A term on a card ("Charm II", "Survival (Forest)") finds its rule by its bare name.

import { SPELLS } from "@/lib/eld/spells.ts";
import { upgradeById } from "@/lib/eld/upgrades.ts";
import data from "./glossary.json";

export type RuleKind = "state" | "class" | "skill" | "trait" | "art" | "spellcraft" | "spell" | "upgrade";
export interface Rule {
  id: string;
  key: string;
  kind: RuleKind;
  name: string;
  text: string;
  /** The text is the table's own short summary, not the rulebook's wording. */
  summary?: boolean;
  /** A Spell: the Spellcraft it is printed under in the Spellbook. */
  school?: string;
  /** The text set out as cards (a Spell with its numbers, the Spells of a Spellcraft, the levels of a Combat Art). */
  sections?: RuleSection[];
}

/** One card of a rule: a heading, its text, and the numbers of its line as a small table. */
export interface RuleSection {
  title?: string;
  sub?: string;
  text: string;
  stats?: [label: string, value: string][];
}

/** "PW 11 · Type: Spell, Sorcery, Ranged · RCH 16 · STK 3" as the cells of a table. */
function spellStats(line: string): [string, string][] | null {
  const m = /^(?:PW (.+?) · )?Type: (.+?)(?: · RCH (.+?))?(?: · STK (.+))?$/.exec(line);
  if (!m) return null;
  return [["PW", m[1] ?? "–"], ["Type", m[2]!], ["RCH", m[3] ?? "–"], ["STK", m[4] ?? "–"]];
}

/** A Spell's entry as a card: its Effect, and its numbers under it. */
function spellSection(rule: Rule, title?: string, sub?: string): RuleSection {
  const paras = rule.text.split("\n\n");
  const stats = spellStats(paras[paras.length - 1] ?? "");
  const body = paras.slice(1, stats ? -1 : undefined).join("\n\n");
  return { ...(title ? { title } : {}), sub: sub ?? paras[0]!, text: body || "–", ...(stats ? { stats } : {}) };
}

const ROMAN = ["", "I", "II", "III", "IV", "V"];

/** "Charm II" / "Burn (2)" / "Survival (Difficult, Forest)" -> "charm" / "burn" / "survival". */
export const ruleKey = (term: string): string =>
  term.replace(/\s*\([^)]*\)/g, "").trim().replace(/\s+(?:I|II|III|IV|V)(?:\/(?:I|II|III|IV|V))*$/, "").trim().toLowerCase();

// An Upgrade is named on its card by artwork: the name comes from the table's own list.
const ENTRIES: Rule[] = (data.entries as Rule[]).map((e) => {
  if (e.kind === "upgrade") {
    // "Perk · 3 PTS · Limit: 2" on the first line: the kind of the card, its cost and its limit.
    const [head, ...rest] = e.text.split("\n\n");
    const m = /^(.+?) · (\d+|\?) PTS · Limit: (.+)$/.exec(head ?? "");
    return { ...e, name: upgradeById(e.key)?.name ?? e.name, ...(m ? { sections: [{ text: rest.join("\n\n") || "–", stats: [["Card", m[1]!], ["Cost", `${m[2]} PTS`], ["Limit", m[3]!]] as [string, string][] }] } : {}) };
  }
  if (e.kind === "spell") return { ...e, sections: [spellSection(e)] };
  if (e.kind === "art") {
    // A Combat Art: a sentence, then its levels – one card a level.
    const paras = e.text.split("\n\n");
    const levels = paras.filter((p) => /^(I|II|III|IV|V) – /.test(p));
    const intro = paras.filter((p) => !levels.includes(p)).join("\n\n");
    if (levels.length > 0) {
      return { ...e, sections: [...(intro ? [{ text: intro }] : []), ...levels.map((p) => ({ title: `${e.name} ${p.slice(0, p.indexOf(" – "))}`, text: p.slice(p.indexOf(" – ") + 3) }))] };
    }
  }
  return e;
});

/** The Spellcrafts whose heading in the Spellbook differs from the name on the cards. */
const SCHOOL_IN_BOOK: Record<string, string> = {
  "Art of Conjuration": "conjuration",
  "Art of Enchanting": "enchanting",
  "Art of Sorcery": "sorcery",
  "Everlasting Rain Invocations": "invocations",
  Shamanism: "incantation/shamanism",
};
const SPELL_RULES = ENTRIES.filter((e) => e.kind === "spell");

/** A Spell's card in the Spellbook's words: the one of its Spellcraft (a few Spells stand in two, with other numbers). */
export function spellRule(school: string, name: string): Rule | undefined {
  const key = name.toLowerCase();
  const book = SCHOOL_IN_BOOK[school] ?? school.toLowerCase();
  return SPELL_RULES.find((e) => e.key === key && e.school?.toLowerCase() === book) ?? SPELL_RULES.find((e) => e.key === key);
}

/** An Upgrade's card. */
export const upgradeRule = (id: string): Rule | undefined => BY_ID.get(`upgrade:${id}`);

// A Spellcraft: its Spells, level by level – each as the Spellbook has it (the table's summary where it has no card).
for (const school of [...new Set(SPELLS.map((s) => s.school))]) {
  const spells = SPELLS.filter((s) => s.school === school).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  const cards = spells.map((s) => ({ s, rule: spellRule(school, s.name) }));
  ENTRIES.push({
    id: `spellcraft:${school.toLowerCase()}`,
    key: school.toLowerCase(),
    kind: "spellcraft",
    name: school,
    ...(cards.every((x) => x.rule) ? {} : { summary: true }),
    text: cards.map(({ s, rule }) => `${ROMAN[s.level] ?? s.level} – ${s.name} (${s.element}, ${s.kind})\n\n${rule ? rule.text.split("\n\n").slice(1).join("\n\n") : s.text}`).join("\n\n"),
    sections: cards.map(({ s, rule }) => {
      const title = `${ROMAN[s.level] ?? s.level} · ${s.name}`;
      const sub = `${s.element} · ${s.kind}`;
      return rule ? spellSection(rule, title, sub) : { title, sub, text: s.text };
    }),
  });
}

const BY_ID = new Map(ENTRIES.map((e) => [e.id, e]));
/** Which kind wins when a name is used by two (the card's own list says which it means, links guess). */
const ORDER: RuleKind[] = ["state", "trait", "skill", "class", "art", "spellcraft"];
/** Spells and Upgrades are opened from their own lines on a card, never guessed from a word in a text. */
const OWN: RuleKind[] = ["spellcraft", "spell", "upgrade"];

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
const LINKABLE = ENTRIES.filter((e) => !OWN.includes(e.kind))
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
