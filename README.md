# 🍳 AdamCook

Meine Sammlung an Kochrezepten, Grundtechniken und Saucen.

## Inhaltsverzeichnis

<!-- TOC:START -->
- [Alle Rezepte](categories/Alle-Rezepte.md)

- [Grundtechniken](categories/Grundtechniken.md)
- [Grundsaucen](categories/Grundsaucen.md)
- [Saucen und Fonds](categories/Saucen-und-Fonds.md)
- [Vorspeisen](categories/Vorspeisen.md)
- [Salate](categories/Salate.md)
- [Pizza](categories/Pizza.md)
- [Pasta](categories/Pasta.md)
- [Fleisch und BBQ](categories/Fleisch-und-BBQ.md)
- [Linsen](categories/Linsen.md)
- [Suppen](categories/Suppen.md)
- [Cocktails und Drinks](categories/Cocktails-und-Drinks.md)
- [Backen](categories/Backen.md)
- [Brot](categories/Brot.md)
<!-- TOC:END -->

## Neues Rezept hinzufügen

1. Kopiere [`recipes/Template.md`](recipes/Template.md) und benenne die Kopie sinnvoll, z. B. `recipes/margherita-pizza.md`.
2. Fülle die Frontmatter (`title`, `category`, `cuisine`, `time`, `servings`, `difficulty`, `cost`, `tags`) sowie den Inhalt aus.
   - `category` sollte idealerweise einem Eintrag aus [`config/categories.yml`](config/categories.yml) entsprechen. Eine neue Kategorie wird beim nächsten Push automatisch dort ergänzt und bekommt eine eigene Übersichtsseite.
3. Committen & auf `main` pushen.

Eine GitHub Action ([`.github/workflows/update-index.yml`](.github/workflows/update-index.yml)) aktualisiert danach automatisch:

- die Tabellen in `categories/*.md`
- `categories/Alle-Rezepte.md`
- das Inhaltsverzeichnis oben in dieser README

Du musst nichts manuell nachpflegen.
