/* AdamCook – statische Rezeptseite für GitHub Pages.
 * Keine Datenbank: Rezepte sind Markdown-Dateien in recipes/,
 * der Index (recipes.json) wird von der GitHub Action erzeugt.
 */
"use strict";

const OWNER = "AdamSalato";
const REPO = "AdamCook";
const BRANCH = "main";
const GH = `https://github.com/${OWNER}/${REPO}`;
const TOKEN_KEY = "adamcook-token";
const DRAFT_KEY = "adamcook-draft";

const app = document.getElementById("app");
const state = { data: null, q: "", cat: "" };

/* ---------- Hilfsfunktionen ---------- */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s ?? "").toLowerCase();
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} },
};

function fmtTime(min) {
  if (min === null || min === undefined || min === "") return "";
  const n = parseInt(min, 10);
  if (isNaN(n)) return String(min);
  if (n < 60) return `${n} min`;
  const h = Math.floor(n / 60), m = n % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

function slugify(s) {
  return String(s)
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "rezept";
}

function renderMd(md) {
  if (window.marked) return window.marked.parse(md);
  return `<pre>${esc(md)}</pre>`;
}

function b64utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

async function loadData() {
  if (state.data) return state.data;
  try {
    const res = await fetch("recipes.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(res.status);
    state.data = await res.json();
  } catch {
    state.data = { categories: [], recipes: [] };
  }
  return state.data;
}

/* ---------- Übersicht ---------- */
function matches(r) {
  if (state.cat && r.category !== state.cat) return false;
  const words = norm(state.q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = norm([r.title, r.category, r.cuisine, (r.tags || []).join(" "), r.text].join(" "));
  return words.every((w) => hay.includes(w));
}

function cardHtml(r) {
  const meta = [fmtTime(r.time) && `⏱ ${fmtTime(r.time)}`, r.servings && `🍽 ${r.servings}`, r.difficulty && `📊 ${r.difficulty}`]
    .filter(Boolean).map((m) => `<span>${esc(m)}</span>`).join("");
  const tags = (r.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join("");
  return `<a class="card" href="#/r/${encodeURIComponent(r.file)}">
    <span class="cat">${esc(r.category)}</span>
    <h3>${esc(r.title)}</h3>
    ${r.description ? `<p>${esc(r.description)}</p>` : ""}
    ${tags ? `<div class="tags">${tags}</div>` : ""}
    <div class="meta">${meta}</div>
  </a>`;
}

async function viewHome() {
  const data = await loadData();
  const counts = {};
  data.recipes.forEach((r) => { counts[r.category] = (counts[r.category] || 0) + 1; });
  const cats = data.categories.filter((c) => counts[c]);

  app.innerHTML = `
    <section class="hero">
      <h1>Rezepte</h1>
      <div class="muted">${data.recipes.length} Rezepte in ${cats.length} Kategorien</div>
      <div class="search"><input id="q" type="search" placeholder="Suchen: Titel, Zutat, Tag …" value="${esc(state.q)}" autocomplete="off"></div>
      <div class="chips" id="chips">
        <button class="chip" data-cat="" aria-pressed="${!state.cat}">Alle</button>
        ${cats.map((c) => `<button class="chip" data-cat="${esc(c)}" aria-pressed="${state.cat === c}">${esc(c)}<span class="n">${counts[c]}</span></button>`).join("")}
      </div>
    </section>
    <section class="grid" id="grid"></section>`;

  const grid = document.getElementById("grid");
  const draw = () => {
    const list = data.recipes.filter(matches);
    grid.innerHTML = list.length
      ? list.map(cardHtml).join("")
      : `<div class="empty">Nichts gefunden. <a href="#/neu">Neues Rezept anlegen?</a></div>`;
  };
  draw();

  const q = document.getElementById("q");
  q.addEventListener("input", () => { state.q = q.value; draw(); });
  document.getElementById("chips").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    state.cat = b.dataset.cat;
    document.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", c === b));
    draw();
  });
}

/* ---------- Rezeptansicht ---------- */
const FM_RE = /^---\s*\n([\s\S]*?)\n---\s*\n/;

function parseFrontmatter(text) {
  const m = text.match(FM_RE);
  const meta = {};
  if (m) {
    for (const line of m[1].split("\n")) {
      const kv = line.match(/^([a-zA-Z_]+):\s*(.*)$/);
      if (kv) meta[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
    }
  }
  return { meta, body: m ? text.slice(m[0].length) : text };
}

function cleanBody(body) {
  let md = body
    .replace(/^#\s.*$\n?/m, "")                                   // erster Titel (steht schon oben)
    .replace(/^\*\*(⏱|🍽|📊|💰)[^\n]*\n?/gmu, "")                 // doppelte Meta-Zeilen
    .replace(/^>\s*Kurze Beschreibung des Gerichts\.\s*$\n?/m, ""); // Platzhalter
  // leere Abschnitte (nur "- ") ausblenden
  return md.split(/^(?=## )/m)
    .filter((p) => !p.startsWith("## ") || p.replace(/^## .*$/m, "").replace(/[-\s]/g, "").length > 0)
    .join("");
}

async function viewRecipe(file) {
  app.innerHTML = `<p class="muted">Lade Rezept …</p>`;
  const data = await loadData();
  let text;
  try {
    const res = await fetch(`recipes/${encodeURIComponent(file)}`, { cache: "no-cache" });
    if (!res.ok) throw new Error(res.status);
    text = await res.text();
  } catch {
    app.innerHTML = `<div class="recipe"><a class="back" href="#/">← Alle Rezepte</a><p>Rezept nicht gefunden.</p></div>`;
    return;
  }
  const { meta, body } = parseFrontmatter(text);
  const r = data.recipes.find((x) => x.file === file) || {
    title: meta.title || file.replace(/\.md$/, ""), category: meta.category, cuisine: meta.cuisine,
    time: meta.time, servings: meta.servings, difficulty: meta.difficulty, cost: meta.cost, tags: [],
  };
  document.title = `${r.title} · AdamCook`;

  const facts = [
    ["Zeit", fmtTime(r.time)], ["Portionen", r.servings], ["Schwierigkeit", r.difficulty],
    ["Kosten", r.cost], ["Küche", r.cuisine],
  ].filter(([, v]) => v).map(([k, v]) => `<div class="fact"><b>${k}</b>${esc(v)}</div>`).join("");
  const tags = (r.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join("");

  app.innerHTML = `
    <article class="recipe">
      <a class="back" href="#/">← Alle Rezepte</a>
      <div class="card-cat cat muted">${esc(r.category || "")}</div>
      <h1>${esc(r.title)}</h1>
      ${tags ? `<div class="tags">${tags}</div>` : ""}
      <div class="facts">${facts}</div>
      <div class="actions">
        <a href="${GH}/edit/${BRANCH}/recipes/${encodeURIComponent(file)}" target="_blank" rel="noopener">✎ Auf GitHub bearbeiten</a>
        <a href="#" id="print">⎙ Drucken</a>
      </div>
      <div class="md">${renderMd(cleanBody(body))}</div>
    </article>`;
  document.getElementById("print").addEventListener("click", (e) => { e.preventDefault(); window.print(); });
  window.scrollTo(0, 0);
}

/* ---------- Neues Rezept ---------- */
const FIELDS = ["title", "category", "cuisine", "time", "servings", "difficulty", "cost", "tags",
  "description", "ingredients", "steps", "notes", "variants", "source"];

function listMd(text, numbered) {
  let n = 0;
  return String(text || "").split("\n").filter((l) => l.trim()).map((line) => {
    const sub = /^(\s{2,}|\t)/.test(line);
    const clean = line.trim().replace(/^([-*•]|\d+[.)])\s*/, "");
    if (sub) return `${numbered ? "   " : "  "}- ${clean}`;
    return numbered ? `${++n}. ${clean}` : `- ${clean}`;
  }).join("\n");
}

const BR = "  "; // Markdown-Zeilenumbruch
const yq = (s) => JSON.stringify(String(s ?? "").trim()); // JSON-String = gültiger YAML-String

function buildMarkdown(v) {
  const title = v.title.trim() || "Rezeptname";
  const tags = v.tags.split(",").map((t) => t.trim()).filter(Boolean);
  const num = (x) => (String(x).trim() && !isNaN(+x) ? String(+x) : "");
  const time = num(v.time), servings = num(v.servings);
  const section = (h, t) => `## ${h}\n\n${listMd(t) || "- "}\n`;

  return `---
title: ${yq(title)}

tags:${tags.length ? "\n" + tags.map((t) => `  - ${yq(t)}`).join("\n") : " []"}

category: ${yq(v.category || "Sonstiges")}
cuisine: ${yq(v.cuisine)}

time: ${time}
servings: ${servings}
difficulty: ${v.difficulty}
cost: ${v.cost}

---

# ${title}

> ${v.description.trim() || "Kurze Beschreibung des Gerichts."}

**⏱ Zeit:** ${time ? fmtTime(time) : "-"}${BR}
**🍽 Portionen:** ${servings || "-"}${BR}
**📊 Schwierigkeit:** ${v.difficulty}${BR}
**💰 Kosten:** ${v.cost}

## Zutaten & Zubereitung

${listMd(v.ingredients) || "- "}

---

${listMd(v.steps, true) || "1. "}


${section("Hinweise", v.notes)}
${section("Varianten", v.variants)}
${section("Quelle", v.source)}`;
}

async function viewNew() {
  const data = await loadData();
  document.title = "Neues Rezept · AdamCook";
  let draft = {};
  try { draft = JSON.parse(store.get(DRAFT_KEY) || "{}"); } catch {}
  const d = (k, def = "") => esc(draft[k] ?? def);
  const opt = (k, list, def) => list.map((o) => `<option${(draft[k] ?? def) === o ? " selected" : ""}>${o}</option>`).join("");

  app.innerHTML = `
  <section class="form-page">
    <a class="back" href="#/">← Alle Rezepte</a>
    <h1>Neues Rezept</h1>
    <div class="muted">Wird als Markdown-Datei in <code>recipes/</code> im Repo gespeichert – genau wie bisher.</div>
    <div class="form-grid">
      <form class="fields" id="f" autocomplete="off">
        <div><label for="title">Titel *</label><input id="title" required value="${d("title")}" placeholder="z. B. Pizza Margherita"></div>
        <div class="row2">
          <div><label for="category">Kategorie *</label><input id="category" list="cats" value="${d("category")}" placeholder="auswählen oder neu"></div>
          <div><label for="cuisine">Küche</label><input id="cuisine" value="${d("cuisine")}" placeholder="z. B. italienisch"></div>
        </div>
        <datalist id="cats">${data.categories.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>
        <div class="row">
          <div><label for="time">Zeit (min)</label><input id="time" type="number" min="0" value="${d("time", "30")}"></div>
          <div><label for="servings">Portionen</label><input id="servings" type="number" min="1" value="${d("servings", "4")}"></div>
          <div><label for="difficulty">Schwierigkeit</label><select id="difficulty">${opt("difficulty", ["einfach", "mittel", "anspruchsvoll"], "einfach")}</select></div>
        </div>
        <div class="row2">
          <div><label for="cost">Kosten</label><select id="cost">${opt("cost", ["günstig", "mittel", "teuer"], "günstig")}</select></div>
          <div><label for="tags">Tags</label><input id="tags" value="${d("tags")}" placeholder="schnell, vegan"></div>
        </div>
        <div><label for="description">Kurzbeschreibung</label><input id="description" value="${d("description")}"></div>
        <div><label for="ingredients">Zutaten</label><textarea id="ingredients" rows="7" placeholder="500 g Hackfleisch&#10;1 Zwiebel (gewürfelt)&#10;Gewürze:&#10;  1 TL Paprika">${d("ingredients")}</textarea>
          <div class="hint">Eine Zutat pro Zeile. Mit zwei Leerzeichen einrücken = Unterpunkt.</div></div>
        <div><label for="steps">Zubereitung</label><textarea id="steps" rows="7" placeholder="Zwiebel andünsten&#10;Hackfleisch krümelig anbraten">${d("steps")}</textarea>
          <div class="hint">Ein Schritt pro Zeile – wird automatisch nummeriert.</div></div>
        <div><label for="notes">Hinweise</label><textarea id="notes" rows="3">${d("notes")}</textarea></div>
        <div><label for="variants">Varianten</label><textarea id="variants" rows="2">${d("variants")}</textarea></div>
        <div><label for="source">Quelle</label><input id="source" value="${d("source")}"></div>
        <div><label for="filename">Dateiname</label><input id="filename" readonly></div>

        <div class="save-bar">
          <button type="button" class="btn" id="save-api">Direkt ins Repo speichern</button>
          <button type="button" class="btn btn-ghost" id="save-gh">Auf GitHub anlegen</button>
          <button type="button" class="btn btn-ghost" id="dl">.md herunterladen</button>
        </div>
        <div class="status" id="status"></div>
        <details class="token">
          <summary>GitHub-Zugang für „Direkt speichern“</summary>
          <p class="hint">Fine-grained Token (GitHub → Settings → Developer settings → Fine-grained tokens), nur für das Repo <b>${REPO}</b>,
          Berechtigung <b>Contents: Read and write</b>. Wird nur in diesem Browser gespeichert.
          Ohne Token: „Auf GitHub anlegen“ öffnet den GitHub-Editor mit fertig ausgefülltem Rezept.</p>
          <input id="token" type="password" placeholder="github_pat_…" value="${esc(store.get(TOKEN_KEY) || "")}">
          <div class="save-bar"><button type="button" class="btn btn-small btn-ghost" id="token-clear">Token entfernen</button></div>
        </details>
        <button type="button" class="btn btn-small btn-ghost" id="reset">Formular leeren</button>
      </form>
      <aside class="preview"><div class="label">Vorschau</div><div class="md" id="pv"></div></aside>
    </div>
  </section>`;

  const $ = (id) => document.getElementById(id);
  const values = () => Object.fromEntries(FIELDS.map((k) => [k, $(k).value]));
  const fileName = () => `${slugify($("title").value || "rezept")}.md`;
  const status = (msg, cls = "") => { $("status").className = `status ${cls}`; $("status").innerHTML = msg; };

  const update = () => {
    const v = values();
    store.set(DRAFT_KEY, JSON.stringify(v));
    $("filename").value = `recipes/${fileName()}`;
    $("pv").innerHTML = `<h1 style="margin-top:8px">${esc(v.title || "Rezeptname")}</h1>` +
      renderMd(cleanBody(parseFrontmatter(buildMarkdown(v)).body));
  };
  $("f").addEventListener("input", update);
  update();

  const valid = () => {
    if (!$("title").value.trim() || !$("category").value.trim()) {
      status("Bitte mindestens Titel und Kategorie ausfüllen.", "err");
      return false;
    }
    if (data.recipes.some((r) => r.file.toLowerCase() === fileName())) {
      status(`Es gibt schon <b>${esc(fileName())}</b> – bitte anderen Titel wählen.`, "err");
      return false;
    }
    return true;
  };

  $("save-gh").addEventListener("click", () => {
    if (!valid()) return;
    const url = `${GH}/new/${BRANCH}/recipes?filename=${encodeURIComponent(fileName())}&value=${encodeURIComponent(buildMarkdown(values()))}`;
    window.open(url, "_blank", "noopener");
    status("GitHub-Editor geöffnet – dort unten auf „Commit changes“ klicken.", "ok");
  });

  $("dl").addEventListener("click", () => {
    const blob = new Blob([buildMarkdown(values())], { type: "text/markdown" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: fileName() });
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $("token").addEventListener("change", () => store.set(TOKEN_KEY, $("token").value.trim() || null));
  $("token-clear").addEventListener("click", () => { $("token").value = ""; store.set(TOKEN_KEY, null); });
  $("reset").addEventListener("click", () => {
    if (!confirm("Formular wirklich leeren?")) return;
    store.set(DRAFT_KEY, null);
    viewNew();
  });

  $("save-api").addEventListener("click", async () => {
    if (!valid()) return;
    const token = $("token").value.trim();
    if (!token) {
      $("token").closest("details").open = true;
      status("Für „Direkt speichern“ bitte einen Token hinterlegen – oder „Auf GitHub anlegen“ nutzen.", "err");
      return;
    }
    store.set(TOKEN_KEY, token);
    const path = `recipes/${fileName()}`;
    const api = `https://api.github.com/repos/${OWNER}/${REPO}/contents/${path}`;
    const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" };
    $("save-api").disabled = true;
    status("Speichere …");
    try {
      const exists = await fetch(`${api}?ref=${BRANCH}`, { headers });
      if (exists.ok) throw new Error(`${path} existiert bereits.`);
      const res = await fetch(api, {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `Rezept hinzugefügt: ${$("title").value.trim()}`,
          content: b64utf8(buildMarkdown(values())),
          branch: BRANCH,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(res.status === 401 || res.status === 403
          ? "Token ungültig oder ohne Schreibrecht auf das Repo."
          : err.message || `Fehler ${res.status}`);
      }
      store.set(DRAFT_KEY, null);
      status(`✓ Gespeichert als <a href="${GH}/blob/${BRANCH}/${path}" target="_blank" rel="noopener">${esc(path)}</a>.
        Die Seite aktualisiert sich in ca. 1–2 Minuten (<a href="${GH}/actions" target="_blank" rel="noopener">Status</a>).`, "ok");
    } catch (e) {
      status(esc(e.message), "err");
    } finally {
      $("save-api").disabled = false;
    }
  });
}

/* ---------- Router ---------- */
function route() {
  const h = location.hash.replace(/^#\/?/, "");
  document.title = "AdamCook";
  if (h.startsWith("r/")) return viewRecipe(decodeURIComponent(h.slice(2)));
  if (h === "neu") return viewNew();
  return viewHome();
}

document.getElementById("repo-link").href = GH;
window.addEventListener("hashchange", route);
route();
