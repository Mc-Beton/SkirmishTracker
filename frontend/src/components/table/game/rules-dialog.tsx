"use client";

// The rules behind a card: click an Ability, a Trait or a State and its text opens; the terms inside it are
// links to their own rules (Burn, Bleeding, Crouched...), with a way back.

import { useEffect } from "react";
import { ArrowLeft, X } from "lucide-react";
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

export function RulesDialog({ stack, t, onOpen, onBack, onClose }: { stack: string[]; t: T; onOpen: (id: string) => void; onBack: () => void; onClose: () => void }) {
  const rule: Rule | undefined = stack.length ? ruleById(stack[stack.length - 1]!) : undefined;
  useEffect(() => {
    if (!rule) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [rule, onClose]);
  if (!rule) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-background/70 p-4" role="dialog" aria-modal="true" aria-label={rule.name} onClick={onClose}>
      <div className="grid max-h-[80vh] w-full max-w-xl grid-rows-[auto_1fr_auto] gap-3 rounded-2xl border-2 border-primary bg-card p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-2">
          {stack.length > 1 && <Button type="button" size="icon" variant="ghost" className="size-8 shrink-0" aria-label={t("rulesBack")} title={t("rulesBack")} onClick={onBack}><ArrowLeft aria-hidden /></Button>}
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t(`ruleKind.${rule.kind}`)}</p>
            <h3 className="font-display text-xl font-bold leading-tight">{rule.name}</h3>
          </div>
          <Button type="button" size="icon" variant="ghost" className="size-8 shrink-0" aria-label={t("rulesClose")} title={t("rulesClose")} onClick={onClose}><X aria-hidden /></Button>
        </div>
        <div className="grid content-start gap-2 overflow-y-auto pr-1 text-sm leading-relaxed">
          {rule.text.split("\n\n").map((para, i) => <p key={i}><RuleText text={para} self={rule.id} onOpen={onOpen} /></p>)}
        </div>
        <p className="text-[11px] text-muted-foreground">{rule.summary ? t("rulesSummaryNote") : rule.kind === "upgrade" ? t("rulesSourceUpgrades") : rule.kind === "spell" || rule.kind === "spellcraft" ? t("rulesSourceSpellbook") : t("rulesSourceNote")}</p>
      </div>
    </div>
  );
}
