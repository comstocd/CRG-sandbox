#!/usr/bin/env python3
"""Build the Admit Builder test app.

Reads data/source/*.md (checklist cards), data/modifiers.json and data/rules.json,
validates them, embeds them with src/engine.js and src/app.js into src/template.html,
and writes index.html, sw.js and manifest.webmanifest at the repo root.

Usage:  python3 tools/build.py            build and validate
        python3 tools/build.py --check    validate only, write nothing
Exit code 1 on any validation failure.
"""
import hashlib
import json
import pathlib
import re
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
DATA = ROOT / "data"
BUILD = ROOT / "build"
EM_DASH = chr(0x2014)
RULE_TYPES = {"conflict", "info", "review"}

errors = []


def fail(msg):
    errors.append(msg)


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def norm(text):
    """Same normalization as engine.js norm()."""
    t = str(text or "").lower().replace("**", "")
    t = re.sub(r"[^a-z0-9%<>=+./ ]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


# ---------------------------------------------------------------- markdown parsing
def split_row(line):
    cells = line.strip()
    if cells.startswith("|"):
        cells = cells[1:]
    if cells.endswith("|"):
        cells = cells[:-1]
    return [c.strip() for c in cells.split("|")]


def parse_file(path):
    lines = path.read_text(encoding="utf-8").splitlines()
    system = ""
    cards = []
    card = None
    section = None
    group = ""
    table = None
    lst = None

    def close_table():
        nonlocal table
        if table is not None:
            rows = table
            if len(rows) < 2 or not re.match(r"^\s*\|?\s*:?-{3,}", rows[1]):
                fail(f"{path.name}: malformed table near '{rows[0][:60]}'")
            else:
                block = {"type": "table", "header": split_row(rows[0]), "rows": [split_row(r) for r in rows[2:]]}
                target_blocks().append(block)
            table = None

    def close_list():
        nonlocal lst
        if lst is not None:
            target_blocks().append({"type": "list", "group": group, "items": lst})
            lst = None

    def target_blocks():
        if section is None:
            fail(f"{path.name}: content before the first ### heading in '{card['title'] if card else '?'}'")
            return []
        return section["blocks"]

    for raw in lines:
        line = raw.rstrip()
        if line.startswith("|"):
            close_list()
            table = (table or []) + [line]
            continue
        close_table()
        if line.startswith("- "):
            lst = (lst or []) + [line[2:].strip()]
            continue
        close_list()
        s = line.strip()
        if not s or s == "---":
            continue
        if line.startswith("# "):
            system = re.sub(r"^Time-Critical Admission Checklists:\s*", "", line[2:].strip())
            continue
        if line.startswith("## "):
            title = line[3:].strip()
            card = {"id": slug(title), "title": title, "short": "", "system": system, "file": path.name,
                    "common": False, "scope": "", "intro": [], "source": "", "sections": []}
            cards.append(card)
            section = None
            group = ""
            continue
        if card is None:
            continue  # file-level notes above the first card
        m = re.match(r"^<!--\s*(.*?)\s*-->$", s)
        if m:
            for part in [p.strip() for p in m.group(1).split(";") if p.strip()]:
                if part == "common":
                    card["common"] = True
                elif part.startswith("id:"):
                    card["id"] = part[3:].strip()
                elif part.startswith("short:"):
                    card["short"] = part[6:].strip()
                else:
                    fail(f"{path.name}: unknown card directive '{part}'")
            continue
        if line.startswith("### "):
            section = {"heading": line[4:].strip(), "blocks": []}
            card["sections"].append(section)
            group = ""
            continue
        if re.match(r"^Sources?:\s", s):
            card["source"] = (card["source"] + " " + s).strip()
            continue
        if s.startswith("Scope:") and section is None:
            card["scope"] = s
            continue
        if section is None:
            card["intro"].append(s)
            continue
        if re.match(r"^\*\*[^*]+\*\*$", s):
            group = s[2:-2]
            section["blocks"].append({"type": "label", "text": s})
            continue
        section["blocks"].append({"type": "para", "group": group, "text": s,
                                  "source": s.startswith("Level-of-care source:")})
    close_table()
    close_list()
    return cards


SHORT = {"cap": "CAP", "copd-exacerbation": "COPD", "heart-failure": "HF", "af-rvr": "AF", "sepsis": "SEPSIS", "influenza": "FLU"}


def default_short(card):
    if card["id"] in SHORT:
        return SHORT[card["id"]]
    t = re.sub(r"\s*\(.*?\)\s*", " ", card["title"]).strip()
    return t if len(t) <= 22 else t[:21].rstrip() + "."


def item_texts(card):
    for sec in card["sections"]:
        for b in sec["blocks"]:
            if b["type"] == "table":
                for row in b["rows"]:
                    yield " ".join(row)
            elif b["type"] == "list":
                yield from b["items"]
            elif b["type"] in ("para", "label"):
                yield b["text"]


# ---------------------------------------------------------------- validation
def validate(cards, modifiers, rules):
    ids = [c["id"] for c in cards]
    for dup in sorted({i for i in ids if ids.count(i) > 1}):
        fail(f"duplicate card id '{dup}'")
    for c in cards:
        if not c["sections"]:
            fail(f"card '{c['id']}' has no sections")
        if not c["source"]:
            fail(f"card '{c['id']}' has no Source line")
        for sec in c["sections"]:
            for b in sec["blocks"]:
                if b["type"] == "table":
                    for r in b["rows"]:
                        if len(r) != len(b["header"]):
                            fail(f"card '{c['id']}' section '{sec['heading']}': row has {len(r)} cells, header has {len(b['header'])}: {r[0][:50]}")
    mod_ids = [m["id"] for m in modifiers]
    for dup in sorted({i for i in mod_ids if mod_ids.count(i) > 1}):
        fail(f"duplicate modifier id '{dup}'")
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", rules.get("rules_verified", "")):
        fail("rules.json: rules_verified must be YYYY-MM-DD")
    known = {"card:" + i for i in ids} | {"mod:" + i for i in mod_ids}
    card_by_id = {c["id"]: c for c in cards}
    rids = []
    for r in rules["rules"]:
        rid = r.get("id", "?")
        rids.append(rid)
        if r.get("type") not in RULE_TYPES:
            fail(f"rule '{rid}': type must be one of {sorted(RULE_TYPES)}")
        w = r.get("when", {})
        if not (w.get("all") or w.get("any")):
            fail(f"rule '{rid}': 'when' needs 'all' or 'any'")
        for key in ("all", "any", "none"):
            for t in w.get(key, []):
                if t not in known:
                    fail(f"rule '{rid}': unknown trigger '{t}'")
        for f in ("title", "text"):
            if not r.get(f):
                fail(f"rule '{rid}': missing {f}")
        if not r.get("sources"):
            fail(f"rule '{rid}': no sources")
        for s in r.get("sources", []):
            if not (s.get("name") and s.get("file") and s.get("locator")):
                fail(f"rule '{rid}': each source needs name, file and locator")
        if not re.match(r"^\d{4}-\d{2}-\d{2}$", r.get("verified", "")):
            fail(f"rule '{rid}': verified must be YYYY-MM-DD")
        for h in r.get("highlights", []):
            card = card_by_id.get(h.get("card"))
            if card is None:
                fail(f"rule '{rid}': highlight names unknown card '{h.get('card')}'")
                continue
            if not any(norm(h["match"]) in norm(t) for t in item_texts(card)):
                fail(f"rule '{rid}': highlight text not found in card '{card['id']}': {h['match']}")
    for dup in sorted({i for i in rids if rids.count(i) > 1}):
        fail(f"duplicate rule id '{dup}'")


def scan_text(path_label, text):
    if EM_DASH in text or "&mdash;" in text:
        fail(f"{path_label}: contains an em dash")


def node_check(label, code):
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as fh:
        fh.write(code)
        tmp = fh.name
    res = subprocess.run(["node", "--check", tmp], capture_output=True, text=True)
    if res.returncode != 0:
        fail(f"{label}: node --check failed: {res.stderr.strip()[:300]}")


# ---------------------------------------------------------------- main
def main():
    check_only = "--check" in sys.argv
    version = (ROOT / "VERSION").read_text().strip()

    cards = []
    for p in sorted((DATA / "source").rglob("*.md")):
        cards.extend(parse_file(p))
    for c in cards:
        if not c["short"]:
            c["short"] = default_short(c)
    modifiers = json.loads((DATA / "modifiers.json").read_text(encoding="utf-8"))
    rules = json.loads((DATA / "rules.json").read_text(encoding="utf-8"))

    validate(cards, modifiers, rules)
    for p in list((DATA).rglob("*.md")) + list(DATA.glob("*.json")) + list(SRC.glob("*")) + [ROOT / "README.md"]:
        scan_text(str(p.relative_to(ROOT)), p.read_text(encoding="utf-8"))

    engine = (SRC / "engine.js").read_text(encoding="utf-8")
    app = (SRC / "app.js").read_text(encoding="utf-8")
    node_check("src/engine.js", engine)
    node_check("src/app.js", app)

    meta = {"version": version, "rules_verified": rules["rules_verified"], "cards": len(cards), "rules": len(rules["rules"])}
    data = {"meta": meta, "cards": cards, "modifiers": modifiers, "rules": rules}
    data_json = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    stamp = f"TEST BUILD {version} · {len(cards)} cards · {len(rules['rules'])} rules · rules verified {rules['rules_verified']}"

    html = (SRC / "template.html").read_text(encoding="utf-8")
    for ph in ("__BUILD_STAMP__", "__ENGINE__", "__APP__", "__DATA__"):
        if html.count(ph) != 1:
            fail(f"template: placeholder {ph} must appear exactly once")
    html = html.replace("__BUILD_STAMP__", stamp).replace("__ENGINE__", engine).replace("__APP__", app).replace("__DATA__", data_json)

    if not html.rstrip().endswith("</html>"):
        fail("index.html does not end with </html>")
    if html.count("</body>") != 1:
        fail("index.html must have exactly one </body>")
    if len(re.findall(r"<script\b", html)) != html.count("</script>"):
        fail("index.html: <script> open and close tags differ")
    for i, block in enumerate(re.findall(r"<script>(.*?)</script>", html, flags=re.S)):
        node_check(f"index.html inline script {i + 1}", block)
    try:
        json.loads(re.search(r'<script id="admit-data" type="application/json">(.*?)</script>', html, flags=re.S).group(1).replace("<\\/", "</"))
    except Exception as exc:  # noqa: BLE001
        fail(f"embedded data does not parse: {exc}")
    scan_text("index.html", html)

    cache = f"admit-builder-test-{version}-{hashlib.sha256(html.encode('utf-8')).hexdigest()[:10]}"
    sw = (SRC / "sw.template.js").read_text(encoding="utf-8").replace("__CACHE__", cache)
    node_check("sw.js", sw)

    manifest = {
        "name": "Admit Builder (test)", "short_name": "Admit Builder", "start_url": "./", "scope": "./",
        "display": "standalone", "background_color": "#F4F6F8", "theme_color": "#0F3D3E",
        "icons": [{"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png"},
                  {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png"}]
    }

    if errors:
        print("BUILD FAILED")
        for e in errors:
            print("  - " + e)
        return 1

    if not check_only:
        (ROOT / "index.html").write_text(html, encoding="utf-8")
        (ROOT / "sw.js").write_text(sw, encoding="utf-8")
        (ROOT / "manifest.webmanifest").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        BUILD.mkdir(exist_ok=True)
        (BUILD / "data.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"BUILD PASS: {len(cards)} cards, {len(modifiers)} modifiers, {len(rules['rules'])} rules; cache {cache}"
          + (" (check only, nothing written)" if check_only else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
