#!/usr/bin/env python3
"""
Erzeugt die Kategorie-Übersichten (categories/*.md), die Übersicht
"Alle Rezepte" (categories/Alle-Rezepte.md) und aktualisiert das
Inhaltsverzeichnis in README.md - auf Basis der Frontmatter aller
Rezepte in recipes/*.md.

Optional (--json) wird zusaetzlich ein JSON-Index fuer die
GitHub-Pages-Webseite geschrieben.

Wird automatisch von .github/workflows/update-index.yml bei jedem Push
ausgeführt, der recipes/** betrifft. Lokaler Aufruf:

    python scripts/generate_indexes.py
    python scripts/generate_indexes.py --json _site/recipes.json
"""

import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path

import yaml  # PyYAML

ROOT = Path(__file__).resolve().parent.parent
RECIPES_DIR = ROOT / "recipes"
CATEGORIES_DIR = ROOT / "categories"
CONFIG_FILE = ROOT / "config" / "categories.yml"
README_FILE = ROOT / "README.md"

TOC_START = "<!-- TOC:START -->"
TOC_END = "<!-- TOC:END -->"

FRONTMATTER_RE = re.compile(r"^---\s*\n(.*?)\n---\s*\n", re.DOTALL)


def slugify(name: str) -> str:
    """Wandelt einen Kategorienamen in einen stabilen Dateinamen um."""
    replacements = {
        "ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss",
        "Ä": "Ae", "Ö": "Oe", "Ü": "Ue",
    }
    for src, dst in replacements.items():
        name = name.replace(src, dst)
    name = unicodedata.normalize("NFKD", name)
    name = name.encode("ascii", "ignore").decode("ascii")
    name = re.sub(r"[^a-zA-Z0-9]+", "-", name).strip("-")
    return name


def load_config():
    if not CONFIG_FILE.exists():
        return []
    with open(CONFIG_FILE, "r", encoding="utf-8") as f:
        data = yaml.safe_load(f) or {}
    return data.get("categories", []) or []


def save_config(categories):
    CONFIG_FILE.parent.mkdir(parents=True, exist_ok=True)
    header = (
        "# Kanonische Liste der Kategorien in der Reihenfolge, in der sie im\n"
        "# Inhaltsverzeichnis der README erscheinen sollen.\n"
        "#\n"
        "# Neue Kategorien musst du hier NICHT von Hand eintragen: taucht in einem\n"
        "# Rezept eine \"category\", die hier noch fehlt, wird sie beim naechsten\n"
        "# Durchlauf automatisch ans Ende dieser Liste angehaengt. Du kannst die\n"
        "# Reihenfolge danach jederzeit per Hand anpassen.\n"
    )
    with open(CONFIG_FILE, "w", encoding="utf-8") as f:
        f.write(header)
        yaml.safe_dump({"categories": categories}, f, allow_unicode=True, sort_keys=False)


def parse_recipe(path: Path):
    text = path.read_text(encoding="utf-8")
    match = FRONTMATTER_RE.match(text)
    if not match:
        print(f"WARNUNG: Kein Frontmatter in {path.name}, wird uebersprungen.")
        return None
    try:
        meta = yaml.safe_load(match.group(1)) or {}
    except yaml.YAMLError as e:
        print(f"WARNUNG: Fehler beim Parsen von {path.name}: {e}")
        return None

    if not meta.get("category"):
        print(f"WARNUNG: Keine 'category' in {path.name}, wird uebersprungen.")
        return None

    body = text[match.end():]
    return {
        "body": body,
        "file": path.name,
        "title": meta.get("title") or path.stem,
        "category": str(meta["category"]).strip(),
        "cuisine": meta.get("cuisine") or "-",
        "time": meta.get("time"),
        "servings": meta.get("servings"),
        "difficulty": meta.get("difficulty") or "-",
        "cost": meta.get("cost") or "-",
        "tags": meta.get("tags") or [],
    }


def collect_recipes():
    recipes = []
    if not RECIPES_DIR.exists():
        return recipes
    for path in sorted(RECIPES_DIR.glob("*.md")):
        if path.name.lower() == "template.md":
            continue
        parsed = parse_recipe(path)
        if parsed:
            recipes.append(parsed)
    return recipes


def format_time(minutes):
    if minutes is None:
        return "-"
    try:
        minutes = int(minutes)
    except (TypeError, ValueError):
        return str(minutes)
    if minutes < 60:
        return f"{minutes} min"
    h, m = divmod(minutes, 60)
    return f"{h} h {m} min" if m else f"{h} h"


def build_table(recipes):
    if not recipes:
        return "_Noch keine Rezepte in dieser Kategorie._\n"

    lines = [
        "| Rezept | Kueche | Zeit | Portionen | Schwierigkeit | Kosten | Tags |",
        "|---|---|---|---|---|---|---|",
    ]
    for r in sorted(recipes, key=lambda r: r["title"].lower()):
        tags = ", ".join(r["tags"]) if r["tags"] else "-"
        link = f"[{r['title']}](../recipes/{r['file']})"
        lines.append(
            f"| {link} | {r['cuisine']} | {format_time(r['time'])} | "
            f"{r['servings'] or '-'} | {r['difficulty']} | {r['cost']} | {tags} |"
        )
    return "\n".join(lines) + "\n"


def write_category_file(category_name, recipes):
    CATEGORIES_DIR.mkdir(parents=True, exist_ok=True)
    slug = slugify(category_name)
    path = CATEGORIES_DIR / f"{slug}.md"
    content = (
        f"# {category_name}\n\n"
        f"[Zurueck zum Inhaltsverzeichnis](../README.md)\n\n"
        f"{build_table(recipes)}"
    )
    path.write_text(content, encoding="utf-8")
    return slug


def write_all_recipes_file(recipes):
    CATEGORIES_DIR.mkdir(parents=True, exist_ok=True)
    path = CATEGORIES_DIR / "Alle-Rezepte.md"
    content = (
        "# Alle Rezepte\n\n"
        "[Zurueck zum Inhaltsverzeichnis](../README.md)\n\n"
        f"{build_table(recipes)}"
    )
    path.write_text(content, encoding="utf-8")


def search_text(body: str) -> str:
    """Reduziert den Rezepttext auf Klartext fuer die Volltextsuche der Webseite."""
    t = re.sub(r"<[^>]+>", " ", body)
    t = re.sub(r"&[a-z]+;", " ", t)
    t = re.sub(r"[#*>`|_\-]+", " ", t)
    t = re.sub(r"\s+", " ", t).strip().lower()
    return t[:5000]


def description_of(body: str) -> str:
    m = re.search(r"^>\s*(.+)$", body, re.MULTILINE)
    if not m:
        return ""
    d = m.group(1).strip()
    return "" if d == "Kurze Beschreibung des Gerichts." else d


def write_json(path: Path, recipes, categories):
    """Schreibt den Index fuer die GitHub-Pages-Seite (keine Datenbank noetig)."""
    data = {
        "categories": categories,
        "recipes": [
            {
                "file": r["file"],
                "title": str(r["title"]),
                "category": r["category"],
                "cuisine": "" if r["cuisine"] == "-" else str(r["cuisine"]),
                "time": r["time"],
                "servings": r["servings"],
                "difficulty": "" if r["difficulty"] == "-" else str(r["difficulty"]),
                "cost": "" if r["cost"] == "-" else str(r["cost"]),
                "tags": [str(t) for t in r["tags"]],
                "description": description_of(r["body"]),
                "text": search_text(r["body"]),
            }
            for r in sorted(recipes, key=lambda r: str(r["title"]).lower())
        ],
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"JSON-Index geschrieben: {path}")


def update_readme_toc(categories):
    if not README_FILE.exists():
        print("WARNUNG: README.md nicht gefunden, TOC wird nicht aktualisiert.")
        return

    text = README_FILE.read_text(encoding="utf-8")
    if TOC_START not in text or TOC_END not in text:
        print(f"WARNUNG: Marker {TOC_START} / {TOC_END} nicht in README.md gefunden.")
        return

    lines = ["- [Alle Rezepte](categories/Alle-Rezepte.md)", ""]
    for cat, slug in categories:
        lines.append(f"- [{cat}](categories/{slug}.md)")
    toc_block = "\n".join(lines)

    pattern = re.compile(re.escape(TOC_START) + r".*?" + re.escape(TOC_END), re.DOTALL)
    new_text = pattern.sub(f"{TOC_START}\n{toc_block}\n{TOC_END}", text)
    README_FILE.write_text(new_text, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--json", help="zusaetzlich recipes.json fuer die Webseite schreiben (Pfad)")
    args = parser.parse_args()

    recipes = collect_recipes()

    configured = load_config()
    found_categories = {r["category"] for r in recipes}

    new_ones = [c for c in sorted(found_categories) if c not in configured]
    if new_ones:
        print(f"INFO: Neue Kategorien gefunden, werden ergaenzt: {', '.join(new_ones)}")
        configured = configured + new_ones
        save_config(configured)

    by_category = {}
    for r in recipes:
        by_category.setdefault(r["category"], []).append(r)

    category_slugs = []
    for cat in configured:
        slug = write_category_file(cat, by_category.get(cat, []))
        category_slugs.append((cat, slug))

    write_all_recipes_file(recipes)
    update_readme_toc(category_slugs)

    if args.json:
        write_json(Path(args.json), recipes, configured)

    print(f"Fertig: {len(recipes)} Rezepte in {len(configured)} Kategorien verarbeitet.")


if __name__ == "__main__":
    sys.exit(main())
