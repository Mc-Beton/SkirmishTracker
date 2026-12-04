#!/usr/bin/env python3
"""Rules texts for the online table: States, Classes, Skills, Traits and Combat Arts from the rulebook PDF,
Spells from the Spellbook PDF and Upgrades from the Upgrade cards PDF.

    python tools/make_glossary.py "<path>/EC SKIRMISH RULEBOOK 2025 - v1.6 Online Version.pdf" \
        ["<path>/Spellbook - skirmish 2026 FEB ERRATA.pdf" ["<path>/UPGRADES - EC SKIRMISH ERRATA 2026 FEB.pdf"]]

Writes frontend/src/lib/table/glossary.json. Needs `pdftotext` (poppler). The texts are the publisher's own
wording (the online rulebook, which already carries the errata); WarBracket shows them as a reference next to
the cards. The PDFs themselves never go into the repository.
"""
import html
import json
import re
import subprocess
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "frontend/src/lib/table/glossary.json"
SECTIONS = {"LIST OF STATES": "state", "LIST OF CLASSES": "class", "LIST OF SKILLS": "skill", "LIST OF TRAITS": "trait"}
HEADING = re.compile(r"^[A-Z][A-Z0-9 '’\-/&]+(?: ?\((?:X|[A-Z ,/]+)\))?(?: I(?:/II)?(?:/III)?)?$")
ROMAN = {"I", "II", "III", "IV", "V", "I/II", "I/II/III", "X"}
SMALL = {"AND", "OF", "THE", "TO", "IN"}
ARTS = ["ARCHERY", "ASSASSINATION", "BERSERK", "FENCING"]


def columns(lines):
    """A two-column page as its left and its right column (the gutter is the emptiest strip near the middle)."""
    width = max((len(l) for l in lines), default=0)
    if width < 60:
        return ["\n".join(lines)]
    full = sum(1 for l in lines if l.strip())
    best = max(((sum(1 for l in lines if l.strip() and (len(l) <= c or l[c:c + 3].strip() == "")), c) for c in range(int(width * 0.3), int(width * 0.7))), default=(0, 0))
    if best[0] < full * 0.9:
        return ["\n".join(lines)]
    c = best[1]
    return ["\n".join(l[:c].rstrip() for l in lines), "\n".join(l[c:].rstrip() for l in lines)]


def title(heading):
    def word(w, first):
        if w in ROMAN or w.startswith("("):
            return w
        if w in SMALL and not first:
            return w.lower()
        return "-".join(p.capitalize() for p in w.split("-"))
    words = heading.split(" ")
    out = " ".join(word(w, i == 0) for i, w in enumerate(words))
    return re.sub(r"\(([A-Z ,/]+)\)", lambda m: "(" + (m.group(1) if m.group(1) == "X" else m.group(1).capitalize()) + ")", out)


def tidy(lines):
    paras, buf = [], []
    for l in lines + [""]:
        if l == "":
            if buf:
                paras.append(" ".join(buf))
                buf = []
        else:
            buf.append(l)
    merged = []
    for p in paras:
        # A paragraph cut by the end of a column goes on in the next one.
        if merged and not re.search(r"[.!?:)”\"]$", merged[-1]):
            merged[-1] += " " + p
        else:
            merged.append(p)
    return "\n\n".join(merged)


def key(name):
    """What a card's term is looked up by: no level, no brackets, lower case ("Charm I/II" and "Charm II" -> "charm")."""
    base = re.sub(r"\s*\([^)]*\)", "", name)
    base = re.sub(r"\s+(?:I|II|III|IV|V)(?:/(?:I|II|III|IV|V))*$", "", base.strip())
    return base.strip().lower()


GAP = 4.0  # points between two lines of the Effect column that belong to different paragraphs or cells
LABELS = ["ELEMENT", "LVL", "NAME", "EFFECT", "PW", "TYPE", "RCH", "STK"]

def page_lines(pdf):
    """Every page as its lines of text with their boxes (small capitals come as two words: joined again)."""
    out = subprocess.run(["pdftotext", "-bbox-layout", pdf, "-"], capture_output=True, text=True, check=True).stdout
    pages = []
    for page in out.split("<page ")[1:]:
        lines = []
        for lm in re.finditer(r"<line [^>]*>(.*?)</line>", page, re.S):
            words = [(float(a), float(b), float(c), float(d), html.unescape(t)) for a, b, c, d, t in re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', lm.group(1))]
            if not words:
                continue
            # A heading in large type is one piece; the lines of a table are cut into their cells.
            lines += [piece(words)] if words[0][3] - words[0][1] > 20 else segments(words)
        pages.append(lines)
    return pages

def piece(words):
    text = ""
    for i, w in enumerate(words):
        text += ("" if i == 0 or w[0] - words[i - 1][2] < 0.6 else " ") + w[4]
    return {"t": text, "w": words, "x0": min(w[0] for w in words), "x1": max(w[2] for w in words), "y0": min(w[1] for w in words), "y1": max(w[3] for w in words), "h": words[0][3] - words[0][1]}


def segments(words, gap=9.0):
    """A line of the page cut where a wide gap shows that two cells of a table were read as one line."""
    out, cur = [], [words[0]]
    for w in words[1:]:
        if w[0] - cur[-1][2] > gap:
            out.append(piece(cur))
            cur = [w]
        else:
            cur.append(w)
    out.append(piece(cur))
    return out


def tables(lines):
    heads = sorted([l for l in lines if l["t"] == "ELEMENT"], key=lambda l: l["y0"])
    out = []
    for n, h in enumerate(heads):
        y = (h["y0"] + h["y1"]) / 2
        cols = {}
        for l in lines:
            if l["t"] in LABELS and abs((l["y0"] + l["y1"]) / 2 - y) < 9:
                cols[l["t"]] = (l["x0"] + l["x1"]) / 2
        big = [l for l in lines if l["h"] > 20 and l["y1"] <= h["y0"] + 2 and (n == 0 or l["y0"] > heads[n - 1]["y1"])]
        title = max(big, key=lambda l: l["y0"])["t"] if big else ""
        end = min([l["y0"] for l in lines if l["h"] > 20 and l["y0"] > h["y1"]] + [heads[n + 1]["y0"] - 30 if n + 1 < len(heads) else 1e9])
        body = [l for l in lines if l["y0"] > h["y1"] + 1 and l["y1"] < end and l["h"] <= 20 and not (re.fullmatch(r"\d{1,3}", l["t"]) and l["y0"] > 740)]
        out.append((title, cols, body))
    return out

def rows(cols, body):
    ec = cols["EFFECT"]
    wide = [l for l in body if l["x0"] < ec < l["x1"]]
    if not wide:
        return []
    starts = [round(l["x0"]) for l in wide]
    left = max(set(starts), key=starts.count) - 2
    right = max(l["x1"] for l in wide if round(l["x0"]) >= left) + 2
    # A name and the Effect's first words read as one line: cut at the Effect's left edge.
    cut = []
    for l in body:
        a = [w for w in l["w"] if w[0] < left - 1]
        b = [w for w in l["w"] if w[0] >= left - 1]
        cut += [piece(x) for x in ([a, b] if a and b and l["x1"] <= right else [l["w"]])]
    body = cut
    cells = {k: [] for k in LABELS}
    for l in body:
        c = (l["x0"] + l["x1"]) / 2
        if l["x0"] >= left and l["x1"] <= right:
            cells["EFFECT"].append(l)
        else:
            cells[min((k for k in LABELS if k != "EFFECT" and k in cols), key=lambda k: abs(cols[k] - c))].append(l)
    els = sorted(cells["ELEMENT"], key=lambda l: l["y0"])
    centres = [(l["y0"] + l["y1"]) / 2 for l in els]
    if not centres:
        return []
    out = [{k: [] for k in LABELS} for _ in centres]
    near = lambda y: min(range(len(centres)), key=lambda i: abs(centres[i] - y))
    for k in LABELS:
        if k == "EFFECT":
            continue
        for l in sorted(cells[k], key=lambda l: (round(l["y0"]), l["x0"])):
            out[near((l["y0"] + l["y1"]) / 2)][k].append(l["t"])
    eff = sorted(cells["EFFECT"], key=lambda l: (l["y0"], l["x0"]))
    groups = []
    for l in eff:
        if groups and l["y0"] - groups[-1][-1]["y1"] < GAP:
            groups[-1].append(l)
        else:
            groups.append([l])
    for g in groups:
        y0, y1 = g[0]["y0"], max(l["y1"] for l in g)
        inside = [i for i, c in enumerate(centres) if y0 - 1 <= c <= y1 + 1]
        i = inside[0] if len(inside) == 1 else min(range(len(centres)), key=lambda i: 0 if y0 <= centres[i] <= y1 else min(abs(centres[i] - y0), abs(centres[i] - y1)))
        out[i]["EFFECT"].append(flow([l["t"] for l in g]))
    return out


def flow(lines):
    """Lines of a card as paragraphs: a bullet, a bracket note or "Name:" begins a new one."""
    out = []
    for l in lines:
        l = l.strip()
        if not l:
            continue
        fresh = not out or l.startswith(("•", "[")) or out[-1].endswith("]") or (re.search(r"[.!?:]$", out[-1]) and not out[-1].startswith("•") and re.match(r"^[A-Z][A-Za-z' -]{2,30}:", l))
        if fresh and not (out and out[-1] == "•"):
            out.append(l)
        else:
            out[-1] += " " + l
    return "\n\n".join(out)


def spells(pdf):
    """The Spellbook: one entry a Spell – its Effect as printed, and the numbers of its line."""
    out = []
    for lines in page_lines(pdf):
        for school, cols, body in tables(lines):
            if any(k not in cols for k in LABELS):
                continue
            for r in rows(cols, body):
                one = {k: " ".join(v) for k, v in r.items() if k != "EFFECT"}
                effect = "\n\n".join(x for x in r["EFFECT"] if x and x != "-")
                out.append({"school": school, "element": one["ELEMENT"], "level": one["LVL"], "name": one["NAME"], "effect": effect, "pw": one["PW"], "type": one["TYPE"].replace("/ ", "/"), "rch": one["RCH"], "stk": one["STK"]})
    return out


# The Upgrade cards carry their names as artwork: which page is which Upgrade of upgrades.ts (pages left out repeat
# another faction's card). `item`: the line of the Item on the card, set out by hand – the PDF gives it as a table.
UPGRADE_PAGES = {
    1: (["sog-yari-tsukai"], "Lance – Melee, Weapon. QTY 1, WGT 2. Effect: Throwing, Two-Handed. PW T+2, RCH 2, STK STA."),
    2: (["sog-nagamaki-tsukai"], "Longhilted Sword – Melee, Weapon. QTY 1, WGT 2. Effect: Bleed, Sweep I, Two-Handed. PW T+2, RCH 1, STK STA."),
    3: (["sog-daikyuu-tsukai"], "War Bow – Ranged, Weapon. QTY 1, WGT 2. Effect: Stun, Two-Handed. PW T+4, RCH 0-24: 0 / 25-48: -6, STK STA -1."),
    4: (["sog-kanabou-tsukai"], "Heavy Bludgeon – Melee, Weapon. QTY 1, WGT 3. Effect: Armor-Piercing, Stagger, Stun, Two-Handed. PW T+4, RCH 1, STK STA -1."),
    5: (["sog-bujutsu-expertise"], None), 6: (["sog-kyujutsu-expertise"], None), 7: (["sog-lucky-charm"], None), 8: (["sog-traveling-duelist"], None),
    9: (["sog-seasoned-combatant", "hel-seasoned-combatant"], None), 11: (["the-poisoned-weapons"], None), 12: (["the-muffled-movement"], None),
    13: (["the-climbing-expertise"], None),
    15: (["the-fangs-of-tiamat"], "War Darts – Consumable. QTY 1, WGT 1. Effect: Bleeding. Targetless. User gains +3 ACC. PW 8, RCH T, AOE: Circular L, STK 1."),
    17: (["the-concealed-approach"], None), 18: (["the-devotion-tiamat"], None), 19: (["the-devotion-anras"], None), 20: (["the-devotion-paimon"], None),
    21: (["san-arcane-tome"], None), 23: (["san-personal-guard"], None),
    24: (["san-casting-amplifier"], "Casting Amplifier – Accessory. QTY 1, WGT 0. Effect: Wearer has +4 RCH when casting Spells."),
    26: (["san-elemental-lineage"], None),
    27: (["san-flying-carpet"], "Flying Carpet – Accessory. QTY 1, WGT 0. Effect: Wearer may use Flight Skill."),
    28: (["san-conjured-retinue"], None), 29: (["san-mana-catalyst"], None), 31: (["hel-tactical-expertise"], None), 32: (["hel-companion-of-hairon"], None),
    34: (["hel-adept-shaper"], None), 36: (["hel-reduce-weight-item", "hel-reduce-weight-armor"], None), 37: (["hel-hyperias-providence"], None),
    38: (["hel-double-time"], None), 39: (["hel-surge-order"], None), 40: (["hel-gift-of-longevity"], None), 41: (["neu-pouch"], None),
    43: (["neu-first-aid"], None), 45: (["neu-camaraderie"], None), 46: (["neu-additional-protection"], None),
    47: (["neu-imported-casting-amplifier"], "Casting Amplifier – Accessory. QTY 1, WGT 0. Effect: Wearer has +4 RCH when casting Spells."),
    48: (["neu-imported-crossbow"], "Crossbow – Ranged, Weapon. QTY 1, WGT 2. Effect: Two-Handed. PW 13, RCH 0-24: +3 / 25-48: -3, STK 1."),
    49: (["neu-utility-tool"], "Dagger – Melee, Weapon. QTY 1, WGT 0. Effect: Throwing. +1 STK when used against a model in Crouched State. PW T-3, RCH 0, STK STA."),
    50: (["neu-smokescreen"], "Haze Bomb – Ranged, Consumable. QTY 1, WGT 0. Effect: Targetless. When using this Item, the model may reroll up to 1 failed roll. AOE becomes Hazy Environment until users' next Strategic Phase. PW 0, RCH T, AOE: Circular L, STK 1."),
    51: (["neu-king-of-the-battlefield"], "Spear – Melee, Weapon. QTY 1, WGT 2. Effect: Throwing. PW T, RCH 2, STK STA."),
    52: (["neu-expedition-leader"], None), 53: (["neu-raid-leader"], None),
}
CARD_KINDS = {"COMBAT ART, CLASS", "PERK", "TRAIT", "SKILL", "CLASS", "STRATAGEM"}


def upgrades(pdf):
    """The Upgrade cards: one page a card – its cost line, its kind, and its text as printed."""
    text = subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True, text=True, check=True).stdout
    out = []
    for n, page in enumerate(text.split("\f"), 1):
        if n not in UPGRADE_PAGES:
            continue
        ids, item = UPGRADE_PAGES[n]
        lines = [re.sub(r"\s+", " ", l).strip() for l in page.split("\n") if l.strip()]
        head = re.match(r"^(-|\d+) (\d+) PTS$", lines[0])
        limit, cost = (head.group(1), head.group(2)) if head else ("-", "?")
        body = lines[1:]
        kind = body.pop(0) if body and body[0] in CARD_KINDS else "ITEM"
        if item:
            # What stands between the Item's own line and its table is the card's text.
            body = [l for l in body[1:] if not l.startswith("EFFECT PW")]
            cut = next((k for k, l in enumerate(lines[2:]) if l.startswith("EFFECT PW")), len(body))
            body = body[:cut]
        # A chart of a Combat Art's level on the card: "I" stands in front of its second line.
        fixed = []
        for l in body:
            lvl = re.match(r"^(I|II|III) (.+)$", l)
            if l in ("FENCING", "ARCHERY"):
                fixed.append(l.capitalize() + ":")
            elif lvl and fixed and kind == "COMBAT ART, CLASS":
                fixed[-1] = f"{lvl.group(1)} – {fixed[-1]}"
                fixed.append(lvl.group(2))
            else:
                fixed.append(l)
        parts = [f"{kind.title() if kind != 'ITEM' else 'Item'} · {cost} PTS · Limit: {limit if limit != '-' else 'none'}", flow(fixed)]
        if item:
            parts.append(item)
        for uid in ids:
            out.append({"id": uid, "text": "\n\n".join(x for x in parts if x)})
    return out


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    text = subprocess.run(["pdftotext", "-layout", sys.argv[1], "-"], capture_output=True, text=True, check=True).stdout
    pages = text.split("\f")
    entries = []
    for page in pages:
        kind = next((v for k, v in SECTIONS.items() if k in page), None)
        if not kind:
            continue
        lines = [re.sub(r"LIST OF (STATES|CLASSES|SKILLS|TRAITS)", "", l) for l in page.split("\n")]
        lines = [l for l in lines if not re.fullmatch(r"\s*\d{1,3}\s*", l)]
        cur = None
        for col in columns(lines):
            for raw in col.split("\n"):
                line = raw.strip()
                if HEADING.match(line) and len(line) >= 3 and line not in ("STATES", "CLASSES", "SKILLS", "TRAITS"):
                    cur = {"kind": kind, "name": title(line), "lines": []}
                    entries.append(cur)
                elif cur is not None:
                    cur["lines"].append(line)
    # Combat Arts: one page of charts – a heading, a sentence, then the levels.
    page = next((p for p in pages if re.search(r"^\s*COMBAT ARTS\s*$", p, re.M) and "ARCHERY" in p and "FENCING" in p), "")
    cur = None
    for raw in page.split("\n"):
        line = raw.strip()
        if line in ARTS:
            cur = {"kind": "art", "name": title(line), "lines": []}
            entries.append(cur)
        elif line in ("COMBAT ARTS", "ENVIRONMENTS") or re.fullmatch(r"\d{1,3}", line):
            if line == "ENVIRONMENTS":
                cur = None
        elif cur is not None and line:
            level = re.match(r"^(I|II|III|IV|V)\s{2,}(.*)$", line)
            if level:
                cur["lines"] += ["", f"{level.group(1)} – {level.group(2)}"]
            else:
                cur["lines"].append(line)
    out, seen = [], set()
    for e in entries:
        body = tidy(e["lines"])
        k = key(e["name"])
        if not body or (e["kind"], k) in seen:
            continue
        seen.add((e["kind"], k))
        out.append({"id": f"{e['kind']}:{k}", "key": k, "kind": e["kind"], "name": e["name"], "text": body})
    # Spells: by Spellcraft and name (some Spells stand in two Spellcrafts with different numbers).
    for sp in spells(sys.argv[2]) if len(sys.argv) > 2 else []:
        name = title(sp["name"])
        school = title(sp["school"])
        k = name.lower()
        sid = f"spell:{school.lower()}:{k}"
        if sid in seen or not name:
            continue
        seen.add(sid)
        head = f"Spellcraft: {school} · Element: {sp['element'].capitalize()}" + ("" if sp["level"] in ("-", "") else f" · Level {sp['level']}")
        numbers = " · ".join(f"{label} {sp[key2]}" for label, key2 in (("PW", "pw"), ("Type:", "type"), ("RCH", "rch"), ("STK", "stk")) if sp[key2])
        out.append({"id": sid, "key": k, "kind": "spell", "name": name, "school": school, "text": "\n\n".join(x for x in [head, sp["effect"], numbers] if x)})
    for up in upgrades(sys.argv[3]) if len(sys.argv) > 3 else []:
        out.append({"id": f"upgrade:{up['id']}", "key": up["id"], "kind": "upgrade", "name": up["id"], "text": up["text"]})
    OUT.write_text(json.dumps({"source": "Eldfall Chronicles Skirmish – Core Rules v1.6 (online version). Rules text © Freecompany d.o.o.", "entries": out}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    kinds = {}
    for e in out:
        kinds[e["kind"]] = kinds.get(e["kind"], 0) + 1
    print(f"{len(out)} entries -> {OUT}: {kinds}")


if __name__ == "__main__":
    main()
