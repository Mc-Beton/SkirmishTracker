"use client";

// The rules behind a card: click an Ability, a Trait or a State and its text opens; the terms inside it are
// links to their own rules (Burn, Bleeding, Crouched...), with a way back.

import { useEffect } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { linkRules, ruleById, ruleFor, type Rule, type RuleKind } from "@/lib/table/glossary";

type T = (key: string, values?: Record<string, string | number>) => string;

/** A text with its game terms as links. */
export function RuleText({ text, self, onOpen }: { text: string; self?: string; onOpen: (id: string) => void }) {
  return (
    <>
      {linkRules(text, self).map((part, i) => typeof part === "string"
        ? <span key={i}>{part}</span>
        : <button key={i} type="button" className="rounded-sm text-primary underline decoration-dotted underline-offset-2 hover:decoration-solid focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" onClick={() => onOpen(part.id)}>{part.label}</button>)}
    </>
  );
}

/** A term of a card as a chip: opens its rule when the table has one. */
export function RuleChip({ term, kinds, onOpen }: { term: string; kinds?: RuleKind[]; onOpen: (id: string) => void }) {
  const rule = ruleFor(term, kinds);
  if (!rule) return <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{term}</span>;
  return (
    <button type="button" className="rounded-full border px-2 py-0.5 text-xs transition-colors hover:border-primary hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" onClick={() => onOpen(rule.id)}>
      {term}
    </button>
  );
}

/** The name of a Spell or an Upgrade on a card: opens its full text when the table has it. */
export function RuleName({ name, rule, onOpen }: { name: string; rule: Rule | undefined; onOpen: (id: string) => void }) {
  if (!rule) return <>{name}</>;
  return (
    <button type="button" className="rounded-sm text-left font-[inherit] underline decoration-dotted underline-offset-2 hover:text-primary hover:decoration-solid focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" onClick={() => onOpen(rule.id)}>
      {name}
    </button>
  );
}

/** One window of the stack: a rule's text. Only the one on top takes clicks; the ones under it stay visible, dimmed. */
function RuleCard({ rule, depth, top, t, onOpen, onClose }: { rule: Rule; depth: number; top: boolean; t: T; onOpen: (id: string) => void; onClose: () => void }) {
  return (
    <div
      role="dialog" aria-modal={top} aria-label={rule.name} aria-hidden={!top} inert={!top}
      className={`absolute left-1/2 top-1/2 grid max-h-[80vh] w-[calc(100%-2rem)] max-w-xl grid-rows-[auto_1fr_auto] gap-3 rounded-2xl border-2 bg-card p-5 shadow-2xl transition-[filter] ${top ? "border-primary" : "pointer-events-none border-border brightness-50"}`}
      // Each window opened from another sits a little lower and to the right, so the one before it shows behind.
      style={{ transform: `translate(calc(-50% + ${depth * 22}px), calc(-50% + ${depth * 22}px))`, zIndex: depth }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t(`ruleKind.${rule.kind}`)}</p>
          <h3 className="font-display text-xl font-bold leading-tight">{rule.name}</h3>
        </div>
        <Button type="button" size="icon" variant="ghost" className="size-8 shrink-0" aria-label={t("rulesClose")} title={t("rulesClose")} onClick={onClose}><X aria-hidden /></Button>
      </div>
        <div className="grid auto-rows-max content-start gap-2 overflow-y-auto pr-1 text-sm leading-relaxed">
          {rule.sections
            ? rule.sections.map((sec, n) => (
              <section key={n} className="overflow-hidden rounded-lg border bg-background/50">
                {(sec.title || sec.sub) && (
                  <header className="flex flex-wrap items-baseline justify-between gap-x-3 border-b bg-muted/40 px-3 py-1.5">
                    {sec.title && <h4 className="font-display text-base font-bold leading-tight">{sec.title}</h4>}
                    {sec.sub && <span className="text-xs text-muted-foreground">{sec.sub}</span>}
                  </header>
                )}
                <div className="grid gap-1.5 px-3 py-2">
                  {sec.text.split("\n\n").map((para, i) => <p key={i} className={para.startsWith("•") ? "pl-3" : undefined}><RuleText text={para} self={rule.id} onOpen={onOpen} /></p>)}
                </div>
                {sec.stats && (
                  <dl className="flex flex-wrap border-t text-xs">
                    {sec.stats.map(([label, value]) => (
                      <div key={label} className={`border-r px-3 py-1.5 last:border-r-0 ${label === "Type" ? "min-w-[9rem] flex-[2]" : "flex-1"}`}>
                        <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt>
                        <dd className="font-medium">{value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </section>
            ))
            : rule.text.split("\n\n").map((para, i) => <p key={i} className={para.startsWith("•") ? "pl-3" : undefined}><RuleText text={para} self={rule.id} onOpen={onOpen} /></p>)}
        </div>
        <p className="text-[11px] text-muted-foreground">{rule.summary ? t("rulesSummaryNote") : rule.kind === "upgrade" ? t("rulesSourceUpgrades") : rule.kind === "spell" || rule.kind === "spellcraft" ? t("rulesSourceSpellbook") : t("rulesSourceNote")}</p>
    </div>
  );
}

/**
 * The rules opened from a card, one window over another: a term inside a rule opens its own window on top, and
 * closing that one (the cross, Escape, a click beside it) goes back to the window it was opened from.
 */
export function RulesDialog({ stack, t, onOpen, onBack, onClose }: { stack: string[]; t: T; onOpen: (id: string) => void; onBack: () => void; onClose: () => void }) {
  const rules = stack.map(ruleById).filter((r): r is Rule => r !== undefined);
  const open = rules.length > 0;
  const closeTop = stack.length > 1 ? onBack : onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      closeTop();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, closeTop]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] bg-background/70" onClick={closeTop}>
      {rules.map((rule, i) => <RuleCard key={`${i}:${rule.id}`} rule={rule} depth={i} top={i === rules.length - 1} t={t} onOpen={onOpen} onClose={closeTop} />)}
    </div>
  );
}
