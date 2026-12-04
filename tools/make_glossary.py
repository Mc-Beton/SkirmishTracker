#!/usr/bin/env python3
"""Rules texts for the online table: States, Classes, Skills, Traits and Combat Arts from the rulebook PDF.

    python tools/make_glossary.py "<path>/EC SKIRMISH RULEBOOK 2025 - v1.6 Online Version.pdf"

Writes frontend/src/lib/table/glossary.json. Needs `pdftotext` (poppler). The texts are the publisher's own
wording (the online rulebook, which already carries the errata); WarBracket shows them as a reference next to
the cards. The PDF itself never goes into the repository.
"""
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
    OUT.write_text(json.dumps({"source": "Eldfall Chronicles Skirmish – Core Rules v1.6 (online version). Rules text © Freecompany d.o.o.", "entries": out}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    kinds = {}
    for e in out:
        kinds[e["kind"]] = kinds.get(e["kind"], 0) + 1
    print(f"{len(out)} entries -> {OUT}: {kinds}")


if __name__ == "__main__":
    main()
