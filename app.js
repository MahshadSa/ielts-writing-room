/* IELTS Writing Room: single-page app, all data stays in this browser (IndexedDB). */
(function () {
"use strict";

// ---------- storage ----------
const DB_NAME = "ielts-writing-room", STORE = "kv";
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
const MEM = {}; let noIdb = false;
async function idbGet(key) {
  if (noIdb) return MEM[key];
  try { return await idbGet0(key); } catch (e) { noIdb = true; console.warn("IndexedDB unavailable, keeping data in memory", e); return MEM[key]; }
}
async function idbSet(key, val) {
  if (noIdb) { MEM[key] = val; return; }
  try { return await idbSet0(key, val); } catch (e) { noIdb = true; MEM[key] = val; }
}
async function idbGet0(key) {
  const db = await idb();
  return new Promise((res, rej) => { const t = db.transaction(STORE).objectStore(STORE).get(key); t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error); });
}
async function idbSet0(key, val) {
  const db = await idb();
  return new Promise((res, rej) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).put(val, key); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
}

const DEFAULT_STATE = () => ({ version: 1, settings: { markRules: "", examDate: "", targetBand: "7.0", mauve: "#9b7a95" }, activity: {}, writings: [] });
let S = DEFAULT_STATE();
let saveTimer = null;
function save(now) {
  clearTimeout(saveTimer);
  const go = () => idbSet("state", S).then(() => { if (window.Sync) Sync.changed(); }).catch(e => toast("Save failed: " + e.message));
  if (now) return go();
  saveTimer = setTimeout(go, 400);
}

// ---------- helpers ----------
// two-click confirm (browser confirm dialogs are blocked in some embeds)
function armed(btn, label) {
  if (btn.dataset.armed) return true;
  const old = btn.textContent; btn.dataset.armed = "1"; btn.textContent = label;
  setTimeout(() => { delete btn.dataset.armed; btn.textContent = old; }, 4000);
  return false;
}
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const dayKey = (d = new Date()) => { const z = n => String(n).padStart(2, "0"); return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()); };
const words = t => (t.trim().match(/\S+/g) || []).length;
const fmtDate = iso => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2200); }
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast("Copied"); }
  catch (e) { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); toast("Copied"); }
}
const TYPES2 = { "opinion": "Opinion (agree/disagree)", "discussion": "Discuss both views", "problem-solution": "Problem/cause and solution", "adv-disadv": "Advantages and disadvantages", "two-part": "Two-part question" };
const TYPES1 = { "line": "Line graph", "bar": "Bar chart", "pie": "Pie chart", "table": "Table", "map": "Map", "process": "Process diagram", "mixed": "Mixed charts" };
const CRIT = { 1: [["TA", "Task Achievement"], ["CC", "Coherence and Cohesion"], ["LR", "Lexical Resource"], ["GRA", "Grammatical Range and Accuracy"]],
               2: [["TR", "Task Response"], ["CC", "Coherence and Cohesion"], ["LR", "Lexical Resource"], ["GRA", "Grammatical Range and Accuracy"]] };
const getW = id => S.writings.find(w => w.id === id);
// Private Cambridge prompt bank: loaded from the private data repo (or an imported file), never shipped with the app.
let CAM = { items: [], images: {} };
const camVisible = it => S.settings.unlockLate || !(it.book >= 18);
const camFind = (book, test, task) => CAM.items.find(it => it.book == book && it.test == test && it.task == task && camVisible(it));
const camById = id => CAM.items.find(it => it.id === id);
const camImg = it => it && (it.imageData || CAM.images[it.image] || "");
const cite = it => it ? `Cambridge IELTS ${it.book} Academic, Test ${it.test}, Writing Task ${it.task}${it.page ? ", p. " + it.page : ""}` : "";
const latest = w => w.versions[w.versions.length - 1];
function lastMark(w) { for (let i = w.versions.length - 1; i >= 0; i--) { const v = w.versions[i]; if (v.recheck && v.recheck.parsed && v.recheck.parsed.overall) return v.recheck.parsed; if (v.mark && v.mark.parsed) return v.mark.parsed; } return null; }
function firstMark(w) { for (const v of w.versions) if (v.mark && v.mark.parsed) return v.mark.parsed; return null; }

// ---------- router ----------
let cleanup = null;
function route() {
  if (cleanup) { cleanup(); cleanup = null; }
  const [view, id] = (location.hash.slice(1) || "today").split("/");
  $$("#nav a").forEach(a => a.classList.toggle("on", a.dataset.v === view));
  const app = $("#app");
  const views = { today: viewToday, write: viewWrite, mark: viewMark, library: viewLibrary, resources: viewResources, criteria: viewCriteria, setup: viewSettings };
  (views[view] || viewToday)(app, id);
  window.scrollTo(0, 0);
}

// ---------- Today ----------
function streak() {
  let n = 0; const d = new Date();
  if (!S.activity[dayKey(d)]) d.setDate(d.getDate() - 1); // today not done yet does not break the streak
  while (S.activity[dayKey(d)] > 0) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function heatmap() {
  const end = new Date(); const start = new Date(); start.setDate(end.getDate() - 7 * 26 + 1);
  const offset = (start.getDay() + 6) % 7; start.setDate(start.getDate() - offset); // start on Monday
  let html = ""; const d = new Date(start); const today = dayKey();
  while (d <= end) {
    const k = dayKey(d), m = S.activity[k] || 0;
    const l = m === 0 ? "" : m <= 15 ? "l1" : m <= 30 ? "l2" : m <= 45 ? "l3" : "l4";
    html += `<div class="${l}${k === today ? " today" : ""}" title="${k}: ${Math.round(m)} min"></div>`;
    d.setDate(d.getDate() + 1);
  }
  return `<div class="heat">${html}</div>`;
}
function latestFocus() {
  const ws = S.writings.filter(w => firstMark(w) && firstMark(w).focus).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return ws.length ? { focus: firstMark(ws[0]).focus, w: ws[0] } : null;
}
function topPatterns(n = 5) {
  const c = {};
  S.writings.forEach(w => w.versions.forEach(v => ((v.mark && v.mark.parsed && v.mark.parsed.error_log) || []).forEach(r => {
    if (!r.tag) return; const k = r.tag.toLowerCase(); (c[k] = c[k] || { tag: r.tag, n: 0, ex: r }).n++; c[k].ex = r;
  })));
  return Object.values(c).sort((a, b) => b.n - a.n).slice(0, n);
}
function nextStep() {
  const recent = S.writings.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const draft = recent.find(w => !firstMark(w) && words(latest(w).text) > 0);
  if (draft) return { label: `Continue your Task ${draft.task} draft`, sub: `${words(latest(draft).text)} words so far${draft.topic ? ", " + draft.topic : ""}`, go: () => location.hash = "write/" + draft.id };
  const toRecheck = recent.find(w => w.versions.length > 1 && !(latest(w).recheck && latest(w).recheck.parsed) && words(latest(w).text) > 0);
  if (toRecheck) return { label: "Finish your rewrite and RECHECK", sub: `Task ${toRecheck.task}${toRecheck.topic ? ", " + toRecheck.topic : ""}`, go: () => location.hash = "write/" + toRecheck.id };
  const unrevised = recent.find(w => firstMark(w) && w.versions.length === 1 && (Date.now() - new Date(w.updatedAt)) < 2 * 864e5);
  if (unrevised) return { label: "Rewrite the flagged parts into v2", sub: `Task ${unrevised.task}${unrevised.topic ? ", " + unrevised.topic : ""}, marked ${fmtDate(unrevised.updatedAt)}`, go: () => location.hash = "mark/" + unrevised.id };
  const t1 = S.writings.filter(w => w.task === 1).length, t2 = S.writings.filter(w => w.task === 2).length;
  const task = t1 <= t2 / 1.5 ? 1 : 2;
  return { label: `Start Task ${task}, prompt picked for you`, sub: task === 1 ? "20 minutes, at least 150 words" : "40 minutes, at least 250 words", go: () => newWriting(task, true) };
}
function viewToday(app) {
  const total = Object.values(S.activity).reduce((a, b) => a + b, 0);
  const marked = S.writings.filter(w => firstMark(w));
  const recent = S.writings.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const withCard = recent.find(w => firstMark(w) && (firstMark(w).focus || firstMark(w).extras));
  const drafts = recent.filter(w => !firstMark(w)).slice(0, 3);
  let examLine = "";
  if (S.settings.examDate) { const days = Math.ceil((new Date(S.settings.examDate) - new Date()) / 864e5); examLine = days >= 0 ? `<span class="pill mauve">${days} days to exam</span>` : ""; }
  const ns = nextStep(), lf = latestFocus(), tp = topPatterns();
  app.innerHTML = `
  <h1>Today ${examLine}</h1>
  <div class="card next"><div class="small muted">Your next step</div>
    <button class="primary big" id="next">${esc(ns.label)} &rarr;</button>
    <div class="muted small" style="margin-top:6px">${esc(ns.sub)}</div>
    ${lf ? `<div class="focusline">Focus for this task: <b>${esc(lf.focus.fix)}</b></div>` : ""}
    <div class="small" style="margin-top:10px">Or choose: <a href="#" id="s1">Task 1</a> &middot; <a href="#" id="s2">Task 2</a></div></div>
  ${tp.length ? `<div class="card"><h2>Warm-up: your top ${tp.length} error patterns <span class="muted small">read them aloud</span></h2>
    ${tp.map(p => `<div class="pat"><span class="pill mauve">${esc(p.tag)}</span> <span class="muted small">&times;${p.n}</span><div class="small"><s class="muted">${esc(p.ex.wrote)}</s> &rarr; <b>${esc(p.ex.better)}</b></div></div>`).join("")}</div>` : ""}
  <div class="row">
    <div class="card grow">
      <div class="row" style="gap:40px">
        <div><div class="stat">${streak()}</div><div class="muted small">day streak</div></div>
        <div><div class="stat">${Math.round(total / 60 * 10) / 10}</div><div class="muted small">hours written</div></div>
        <div><div class="stat">${marked.length}</div><div class="muted small">writings marked</div></div>
      </div>
      <h3 style="margin-top:16px">Last 6 months</h3>
      ${heatmap()}
      <div class="muted small">Minutes of active writing per day. Darker is more.</div>
    </div>
    ${drafts.length > 1 ? `<div class="card" style="min-width:260px"><h3>Other unfinished</h3>` + drafts.slice(1).map(w => `<div class="small"><a href="#write/${esc(w.id)}">Task ${w.task}: ${esc((w.prompt || "Untitled").slice(0, 50))}...</a></div>`).join("") + `</div>` : ""}
  </div>
  ${withCard ? studyCardHtml(firstMark(withCard), withCard, true) : `<div class="card muted">Your latest study card appears here after your first marked writing.</div>`}`;
  $("#next").onclick = ns.go;
  $("#s1").onclick = e => { e.preventDefault(); newWriting(1, true); }; $("#s2").onclick = e => { e.preventDefault(); newWriting(2, true); };
}
function pickPrompt(task) {
  // next Cambridge test in book order (if the private bank is loaded), else an unused starter prompt on a fresh topic
  const usedCam = new Set(S.writings.map(x => x.camId)), usedBank = new Set(S.writings.map(x => x.bankId));
  const cam = CAM.items.filter(it => it.task === task && camVisible(it) && !usedCam.has(it.id)).sort((a, b) => a.book - b.book || a.test - b.test)[0];
  if (cam) return { source: "cambridge", camId: cam.id, book: String(cam.book), test: String(cam.test), prompt: cam.text, type: cam.type || "", topic: cam.topic || "", cite: cite(cam) };
  const recentTopics = S.writings.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8).map(x => (x.topic || "").toLowerCase());
  const list = BANK["task" + task];
  let pool = list.filter(b => !usedBank.has(b.id) && !recentTopics.includes(b.topic));
  if (!pool.length) pool = list.filter(b => !usedBank.has(b.id)); if (!pool.length) pool = list;
  const b = pool[Math.floor(Math.random() * pool.length)];
  return { source: "bank", bankId: b.id, prompt: b.text, type: b.type, topic: b.topic };
}
function newWriting(task, autoPick) {
  const w = { id: uid(), task, source: "cambridge", book: "", test: "", bankId: "", type: "", topic: "", prompt: "", image: "", plan: "",
              versions: [{ text: "", createdAt: new Date().toISOString() }], minutes: 0, timerMode: "exam", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  if (autoPick) Object.assign(w, pickPrompt(task));
  S.writings.push(w); save();
  location.hash = "write/" + w.id;
}

// ---------- chart rendering for bank prompts ----------
const PALETTE = ["#779970", "#9b7a95", "#475569", "#c08a3e", "#5b8fb9", "#a3a3a3"];
function chartSvg(c) {
  if (!c) return "";
  if (c.kind === "table") return `<table class="data"><tr>${c.head.map(h => `<th>${esc(h)}</th>`).join("")}</tr>${c.rows.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</table>`;
  if (c.kind === "mixed") return c.parts.map(pt => `<div style="margin-bottom:12px">${pt.title ? `<div class="small" style="font-weight:600;margin-bottom:4px">${esc(pt.title)}</div>` : ""}${chartSvg(pt)}</div>`).join("");
  if (c.kind === "map") return `<div style="display:flex;flex-wrap:wrap;gap:8px">${c.maps.map(mapSvg).join("")}</div>${c.key ? `<div class="small muted">${esc(c.key)}</div>` : ""}`;
  if (c.kind === "process" && c.cycle) return chartSvg(Object.assign({}, c, { cycle: false })) + `<div class="small muted" style="margin-top:4px">&#8635; The cycle then returns to step 1.</div>`;
  if (c.kind === "process") return `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px">${c.steps.map((s, i) => `<div style="border:1px solid var(--s300);border-radius:6px;padding:6px 10px;background:#fff;max-width:160px;font-size:13px"><b>${i + 1}</b> ${esc(s)}</div>${i < c.steps.length - 1 ? '<span style="color:var(--s500)">&rarr;</span>' : ""}`).join("")}</div>`;
  const W = 520, H = 280, L = 50, R = 10, T = 14, B = 40, pw = W - L - R, ph = H - T - B;
  let g = "";
  if (c.kind === "pie") {
    const out = c.pies.map(p => {
      const tot = p.data.reduce((a, d) => a + d[1], 0); let a0 = -Math.PI / 2, s = "", leg = "";
      p.data.forEach((d, i) => {
        const a1 = a0 + d[1] / tot * 2 * Math.PI, r = 80, cx = 90, cy = 100;
        const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0), x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
        s += `<path d="M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1},${y1} Z" fill="${PALETTE[i % 6]}" stroke="#fff"/>`;
        const am = (a0 + a1) / 2; s += `<text x="${cx + 55 * Math.cos(am)}" y="${cy + 55 * Math.sin(am) + 4}" font-size="11" fill="#fff" text-anchor="middle">${d[1]}%</text>`;
        leg += `<rect x="190" y="${30 + i * 20}" width="12" height="12" fill="${PALETTE[i % 6]}"/><text x="208" y="${40 + i * 20}" font-size="12">${esc(d[0])}</text>`;
        a0 = a1;
      });
      return `<svg viewBox="0 0 320 200" width="320" height="200"><text x="90" y="12" font-size="13" text-anchor="middle" font-weight="600">${esc(p.title)}</text><g transform="translate(0,6)">${s}</g>${leg}</svg>`;
    });
    return `<div style="display:flex;flex-wrap:wrap;gap:8px">${out.join("")}</div>`;
  }
  const yMax = c.yMax, y = v => T + ph - v / yMax * ph;
  for (let i = 0; i <= 4; i++) { const v = yMax * i / 4; g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#e2e8f0"/><text x="${L - 6}" y="${y(v) + 4}" font-size="11" text-anchor="end" fill="#64748b">${v}</text>`; }
  g += `<text x="12" y="${T + ph / 2}" font-size="11" fill="#64748b" transform="rotate(-90 12 ${T + ph / 2})" text-anchor="middle">${esc(c.unit)}</text>`;
  const n = c.x.length;
  if (c.kind === "line") {
    const x = i => L + pw * i / (n - 1);
    c.x.forEach((lab, i) => g += `<text x="${x(i)}" y="${H - B + 16}" font-size="11" text-anchor="middle" fill="#334155">${esc(lab)}</text>`);
    c.series.forEach((s, si) => { g += `<polyline fill="none" stroke="${PALETTE[si]}" stroke-width="2.5" points="${s.data.map((v, i) => x(i) + "," + y(v)).join(" ")}"/>` + s.data.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3" fill="${PALETTE[si]}"/>`).join(""); });
  } else {
    const gw = pw / n, bw = gw * 0.7 / c.series.length;
    c.x.forEach((lab, i) => {
      g += `<text x="${L + gw * i + gw / 2}" y="${H - B + 16}" font-size="11" text-anchor="middle" fill="#334155">${esc(lab)}</text>`;
      c.series.forEach((s, si) => { const v = s.data[i]; g += `<rect x="${L + gw * i + gw * 0.15 + bw * si}" y="${y(v)}" width="${bw - 2}" height="${T + ph - y(v)}" fill="${PALETTE[si]}"><title>${esc(s.name)}: ${v}</title></rect>`; });
    });
  }
  const leg = c.series.map((s, i) => `<span style="margin-right:12px;font-size:12px"><span style="display:inline-block;width:10px;height:10px;background:${PALETTE[i]};margin-right:4px"></span>${esc(s.name)}</span>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" style="max-width:100%;height:auto">${g}</svg><div>${leg}</div>`;
}

const MAPC = { green: "#cfe0c8", water: "#bfd7ea", road: "#cbd5e1", building: "#d9cfd6", sand: "#efe3c8", field: "#e6efd9", car: "#e2e8f0" };
function mapSvg(m) {
  let g = `<rect x="1" y="1" width="318" height="228" fill="#fbfbf8" stroke="#94a3b8"/>`;
  (m.items || []).forEach(it => {
    const fill = MAPC[it.c] || MAPC.building;
    if (it.s === "road") g += `<line x1="${it.x1}" y1="${it.y1}" x2="${it.x2}" y2="${it.y2}" stroke="${MAPC.road}" stroke-width="${it.w || 10}" stroke-linecap="round"/>` + (it.label ? `<text x="${(it.x1 + it.x2) / 2}" y="${(it.y1 + it.y2) / 2 + 4}" font-size="10" text-anchor="middle" fill="#334155">${esc(it.label)}</text>` : "");
    else if (it.s === "circle") g += `<circle cx="${it.x}" cy="${it.y}" r="${it.r}" fill="${fill}" stroke="#94a3b8"/><text x="${it.x}" y="${it.y + 4}" font-size="10" text-anchor="middle" fill="#1e293b">${esc(it.label || "")}</text>`;
    else g += `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" rx="3" fill="${fill}" stroke="#94a3b8"/>` + (it.label ? `<text x="${it.x + it.w / 2}" y="${it.y + it.h / 2 + 4}" font-size="10" text-anchor="middle" fill="#1e293b">${esc(it.label)}</text>` : "");
  });
  g += `<text x="300" y="22" font-size="11" text-anchor="middle" fill="#475569">N</text><line x1="300" y1="40" x2="300" y2="26" stroke="#475569" marker-end=""/><path d="M296 30 L300 24 L304 30" fill="none" stroke="#475569"/>`;
  return `<div><div class="small" style="font-weight:600;text-align:center">${esc(m.title)}</div><svg viewBox="0 0 320 230" width="320" style="max-width:100%;height:auto">${g}</svg></div>`;
}

// ---------- Writing room ----------
function viewWrite(app, id) {
  const w = getW(id);
  if (!w) { app.innerHTML = `<div class="card">Writing not found. <a href="#today">Back to Today</a></div>`; return; }
  const v = latest(w); const task = w.task; const minW = task === 1 ? 150 : 250; const examMin = task === 1 ? 20 : 40;
  const vNum = w.versions.length;
  const bankList = BANK["task" + task];
  const types = task === 1 ? TYPES1 : TYPES2;
  const isRevision = vNum > 1;
  app.innerHTML = `
  <h1>Task ${task} writing room ${isRevision ? `<span class="pill mauve">v${vNum} revision</span>` : ""}</h1>
  ${(() => { const lf = latestFocus(); return lf && lf.w.id !== w.id ? `<div class="focusline" style="margin:-6px 0 12px">Focus for this task: <b>${esc(lf.focus.fix)}</b></div>` : isRevision && findMarkFor(w, vNum - 2) ? `<div class="focusline" style="margin:-6px 0 12px">Fix in this rewrite: ${(findMarkFor(w, vNum - 2).fixes || []).map(f => `<span class="num" style="width:20px;height:20px;line-height:20px;font-size:12px">${f.n}</span>${esc(f.problem)}`).join(" &nbsp; ")}</div>` : ""; })()}
  <div class="row">
    <div class="grow side" style="max-width:480px">
      <div class="card">
        <h2>Prompt</h2>
        <div class="field"><label>Source</label>
          <select id="src"><option value="cambridge">Cambridge book</option><option value="bank">Starter bank</option><option value="other">Other (BC, IDP, teacher)</option></select>
        </div>
        <div id="srcExtra"></div>
        <div class="field"><label>Prompt text</label><textarea id="prompt" rows="6" placeholder="Type or paste the question here">${esc(w.prompt)}</textarea></div>
        <div class="row" style="gap:10px">
          <div class="field"><label>${task === 1 ? "Chart type" : "Essay type"}</label><select id="type"><option value="">Choose</option>${Object.entries(types).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></div>
          <div class="field"><label>Topic</label><input id="topic" value="${esc(w.topic)}" placeholder="e.g. education" size="14"></div>
        </div>
        ${task === 1 ? `<div class="field"><label>Chart photo (optional)</label><input type="file" id="img" accept="image/*"> ${w.image ? '<button id="imgDel" class="small">Remove</button>' : ""}</div>` : ""}
        <div class="chart" id="chart"></div>
      </div>
      <div class="card"><h2>Plan</h2><textarea id="plan" rows="6" placeholder="Position, main ideas, examples, overview...">${esc(w.plan)}</textarea></div>
    </div>
    <div class="grow">
      <div class="card">
        <details class="fprompt" open><summary class="small"><b>Prompt</b> (click to hide)</summary><div class="prompt-text small" style="margin-top:6px">${esc(w.prompt)}</div><div class="chart fchart"></div></details>
        <div class="bar">
          <button id="focusBtn" title="Hide everything except the prompt and editor (Esc to leave)">Focus mode</button>
          <select id="tmode"><option value="exam">Exam mode (${examMin} min, locks at zero)</option><option value="free">Free mode</option></select>
          <button id="tstart">Start timer</button>
          <span class="timer" id="timer">${task === 1 ? "20:00" : "40:00"}</span>
          <span style="flex:1"></span>
          <span class="wc" id="wc"></span>
        </div>
        <div class="pbar" title="time"><div id="tbar"></div></div>
        <div class="pbar" title="words"><div id="wbar"></div></div>
        <textarea id="ed" class="editor" spellcheck="false" autocorrect="off" autocapitalize="off" autocomplete="off" data-gramm="false" placeholder="Start writing...">${esc(v.text)}</textarea>
        <div class="bar">
          <span class="muted small" id="saved">Autosaves as you type.</span>
          <span style="flex:1"></span>
          <button id="del">Delete</button>
          <button class="primary" id="done">${isRevision ? "Go to recheck" : "Finish and mark"}</button>
        </div>
      </div>
    </div>
  </div>`;
  const ed = $("#ed");
  $("#src").value = w.source; $("#type").value = w.type; $("#tmode").value = w.timerMode || "exam";

  function touch() { w.updatedAt = new Date().toISOString(); save(); $("#saved").textContent = "Saved " + new Date().toLocaleTimeString(); }
  function renderSrc() {
    const s = w.source; let h = "";
    if (s === "cambridge") {
      const avail = CAM.items.filter(it => it.task === task && camVisible(it));
      const byBook = {}; avail.forEach(it => (byBook[it.book] = byBook[it.book] || []).push(it.test));
      const used = new Set(S.writings.filter(x => x.id !== w.id).map(x => x.camId));
      h = `<div class="row" style="gap:10px"><div class="field"><label>Book</label><input id="book" type="number" min="1" max="20" value="${esc(w.book)}" placeholder="11-19" style="width:80px"></div><div class="field"><label>Test</label><input id="test" type="number" min="1" max="4" value="${esc(w.test)}" style="width:80px"></div></div>
      ${avail.length ? `<div class="field small"><label>In your prompt bank</label>${Object.keys(byBook).sort((a, b) => a - b).map(b => `<div style="margin-bottom:4px">Book ${b}: ${byBook[b].sort().map(t => { const it = camFind(b, t, task); return `<button class="small camPick" data-id="${esc(it.id)}" style="padding:2px 9px;margin:0 2px 2px 0${used.has(it.id) ? ";opacity:.55" : ""}" title="${used.has(it.id) ? "already written" : ""}">Test ${t}</button>`; }).join("")}</div>`).join("")}<span class="muted">Faded tests are ones you've already written.</span></div>`
        : `<div class="muted small field">${CAM.items.length ? "No Task " + task + " prompts in your bank yet." : "Your Cambridge prompt bank loads from your private data repo once this device is connected (Settings)."} You can also type the prompt${task === 1 ? " and add a photo of the chart" : ""}.</div>`}`;
    }
    if (s === "bank") h = `<div class="field"><label>Pick a prompt</label><select id="bank" style="width:100%"><option value="">Choose</option>${bankList.map(b => `<option value="${b.id}">${esc((types[b.type] || b.type) + " / " + b.topic + ": " + b.text.slice(0, 60))}...</option>`).join("")}</select></div><div class="field"><button id="surprise" class="accent">Surprise me</button> <span class="muted small">avoids topics you used recently</span></div>`;
    if (s === "other") h = `<div class="muted small field">Free official practice: <a href="https://takeielts.britishcouncil.org/prepare/free-practice-tests" target="_blank">British Council tests</a>, <a href="https://takeielts.britishcouncil.org/take-ielts/prepare/computer-delivered-ielts/familiarisation-test" target="_blank">computer familiarisation test</a>, <a href="https://ielts.idp.com/about/ielts-familiarisation-tests" target="_blank">IDP familiarisation</a>. More on the <a href="#resources">Resources</a> page.</div>`;
    $("#srcExtra").innerHTML = h;
    if ($("#book")) {
      const tryCam = () => { const it = camFind(w.book, w.test, task); if (it && w.camId !== it.id && (!w.prompt.trim() || w.camId)) applyCam(it); };
      $("#book").oninput = e => { w.book = e.target.value; touch(); tryCam(); }; $("#test").oninput = e => { w.test = e.target.value; touch(); tryCam(); };
      $$(".camPick").forEach(b => b.onclick = () => applyCam(camById(b.dataset.id)));
    }
    if ($("#bank")) { $("#bank").value = w.bankId; $("#bank").onchange = e => applyBank(e.target.value); $("#surprise").onclick = surprise; }
  }
  function applyCam(it) {
    if (!it) return;
    Object.assign(w, { camId: it.id, book: String(it.book), test: String(it.test), prompt: it.text, type: it.type || w.type, topic: it.topic || w.topic, cite: cite(it) });
    $("#prompt").value = w.prompt; $("#type").value = w.type; $("#topic").value = w.topic;
    if ($("#book")) { $("#book").value = w.book; $("#test").value = w.test; }
    renderChart(); touch();
  }
  function applyBank(bid) {
    const b = bankList.find(x => x.id === bid); w.bankId = bid;
    if (b) { w.prompt = b.text; w.type = b.type; w.topic = b.topic; $("#prompt").value = b.text; $("#type").value = b.type; $("#topic").value = b.topic; }
    renderChart(); touch();
  }
  function surprise() {
    const recentTopics = S.writings.filter(x => x.id !== w.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8).map(x => (x.topic || "").toLowerCase());
    const usedIds = new Set(S.writings.map(x => x.bankId));
    let pool = bankList.filter(b => !usedIds.has(b.id) && !recentTopics.includes(b.topic));
    if (!pool.length) pool = bankList.filter(b => !recentTopics.includes(b.topic));
    if (!pool.length) pool = bankList;
    const b = pool[Math.floor(Math.random() * pool.length)];
    $("#bank").value = b.id; applyBank(b.id);
  }
  function renderChart() {
    let h = "";
    const b = w.source === "bank" && bankList.find(x => x.id === w.bankId);
    if (b && b.chart) h += chartSvg(b.chart);
    const ci = w.source === "cambridge" && w.camId && camById(w.camId);
    if (ci && camImg(ci)) h += `<img src="${esc(camImg(ci))}" alt="Task 1 figure">`;
    if (w.cite && w.source === "cambridge") h += `<div class="muted small" style="margin-top:6px">Source: ${esc(w.cite)}</div>`;
    if (w.image) h += `<img src="${esc(w.image)}" alt="chart photo">`;
    $("#chart").innerHTML = h;
  }
  renderSrc(); renderChart();
  $("#src").onchange = e => { w.source = e.target.value; renderSrc(); renderChart(); touch(); };
  $("#prompt").addEventListener("input", () => { if (w.camId && w.prompt !== (camById(w.camId) || {}).text) { /* edited by hand: keep citation, it is still that task */ } });
  $("#prompt").oninput = e => { w.prompt = e.target.value; touch(); };
  $("#type").onchange = e => { w.type = e.target.value; touch(); };
  $("#topic").oninput = e => { w.topic = e.target.value.trim(); touch(); };
  $("#plan").oninput = e => { w.plan = e.target.value; touch(); };
  if ($("#img")) $("#img").onchange = async e => { const f = e.target.files[0]; if (!f) return; w.image = await shrinkImage(f); renderChart(); touch(); route(); };
  if ($("#imgDel")) $("#imgDel").onclick = () => { w.image = ""; touch(); route(); };

  // word count
  const wc = () => { const n = words(ed.value); const el = $("#wc"); el.textContent = n + " words" + (n < minW ? ` (${minW - n} to go)` : " \u2713"); el.classList.toggle("low", n < minW);
    const wb = $("#wbar"); wb.style.width = Math.min(100, n / minW * 100) + "%"; wb.className = n >= minW ? "ok" : ""; };
  const setFocus = on => { document.body.classList.toggle("focus", on); $("#focusBtn").textContent = on ? "Leave focus" : "Focus mode"; if (on) { $(".fchart").innerHTML = $("#chart").innerHTML; $(".fprompt .prompt-text").textContent = w.prompt; } };
  $("#focusBtn").onclick = () => setFocus(!document.body.classList.contains("focus"));
  const onEsc = e => { if (e.key === "Escape") setFocus(false); };
  document.addEventListener("keydown", onEsc);
  wc();
  // active-minutes tracking: count time while a key was pressed in the last 90 s (pauses to think count)
  let lastKey = 0, pending = 0;
  ed.addEventListener("input", () => { v.text = ed.value; lastKey = Date.now(); wc(); touch(); });
  const activeTick = setInterval(() => {
    if (Date.now() - lastKey < 90000) { pending += 5; }
    if (pending >= 30) { const m = pending / 60; S.activity[dayKey()] = (S.activity[dayKey()] || 0) + m; w.minutes = (w.minutes || 0) + m; pending = 0; save(); }
  }, 5000);

  // timer
  let tInt = null, tStart = 0;
  const tEl = $("#timer");
  const fmt = s => { s = Math.max(0, Math.round(s)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };
  const tbar = $("#tbar");
  const resetT = () => { clearInterval(tInt); tInt = null; tEl.classList.remove("done"); ed.readOnly = false; tbar.style.width = "0"; tbar.className = ""; tEl.textContent = w.timerMode === "exam" ? fmt(examMin * 60) : "00:00"; $("#tstart").textContent = "Start timer"; };
  resetT();
  $("#tmode").onchange = e => { w.timerMode = e.target.value; touch(); resetT(); };
  $("#tstart").onclick = () => {
    if (tInt) { resetT(); return; }
    tStart = Date.now(); $("#tstart").textContent = "Stop"; setFocus(true);
    tInt = setInterval(() => {
      const el = (Date.now() - tStart) / 1000;
      if (w.timerMode === "exam") {
        const left = examMin * 60 - el; tEl.textContent = fmt(left);
        tbar.style.width = Math.min(100, el / (examMin * 60) * 100) + "%"; tbar.className = left <= 300 ? "late" : left <= examMin * 30 ? "half" : "";
        if (left <= 0) { clearInterval(tInt); tInt = null; tEl.classList.add("done"); ed.readOnly = true; $("#tstart").textContent = "Reset"; toast("Time is up. The editor is locked."); w.timedWords = words(ed.value); touch(); }
      } else tEl.textContent = fmt(el);
    }, 250);
    ed.focus();
  };
  $("#done").onclick = () => {
    if (!ed.value.trim()) return toast("Write something first");
    setFocus(false); save(true);
    toast(`Done: ${words(ed.value)} words${w.minutes ? ` in ${Math.max(1, Math.round(w.minutes))} min` : ""}. ${streak() > 1 ? streak() + "-day streak." : "Day 1 of your streak."}`);
    location.hash = "mark/" + w.id;
  };
  $("#del").onclick = e => { if (armed(e.currentTarget, "Click again to delete")) { S.writings = S.writings.filter(x => x.id !== w.id); save(true); location.hash = "today"; } };
  cleanup = () => { document.body.classList.remove("focus"); document.removeEventListener("keydown", onEsc); clearInterval(activeTick); clearInterval(tInt); if (pending > 0) { const m = pending / 60; S.activity[dayKey()] = (S.activity[dayKey()] || 0) + m; w.minutes = (w.minutes || 0) + m; } save(true); };
}
function figOf(w) { const ci = w.camId && camById(w.camId); return (ci && camImg(ci)) || w.image || ""; }
function toPng(blob) { return new Promise((res, rej) => { const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; c.getContext("2d").drawImage(img, 0, 0); c.toBlob(res, "image/png"); }; img.onerror = rej; img.src = URL.createObjectURL(blob); }); }
function shrinkImage(file) {
  return new Promise((res) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const max = 1400, k = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = img.width * k; c.height = img.height * k; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL("image/jpeg", 0.85)); };
    img.src = url;
  });
}

// ---------- prompts for Claude (match the MARK and RECHECK commands in the IELTS Claude Project) ----------
const DEFAULT_RULES = `MARK does five things:
1. A band for each criterion. Rate all four criteria against the official band descriptors and quote one short phrase from my text as evidence for each band.
2. An overall range. Estimate my overall band as a half-band range (for example 6.5 to 7) and say how confident you are.
3. Top 3 fixes only, ordered by how much they affect my band. Each fix shows the exact sentence, what's wrong and the rule, with at most one short example of a better version.
4. One focus fix for my next task, plus the grammar or vocabulary topic to look up in my Cambridge books. Don't guess unit numbers.
5. Error Log rows for any new error patterns, in the format Date | Skill | What I wrote | Better version | Pattern tag.
General rules: mark strictly like a real examiner, don't inflate bands, and never rewrite my full essay.`;

function bookContents() {
  if (!window.BOOKS) return "";
  const B = window.BOOKS;
  return `MY BOOKS (contents, so you can name exact units instead of guessing)
${B.grammar.title}: ${B.grammar.units.map(u => `${u[0]} ${u[1]} (${u[2]})`).join("; ")}
${B.vocabulary.title}: ${B.vocabulary.units.map(u => `${u[0]} ${u[1]} (${u[2]})`).join("; ")}
${B.collocations.title}: ${B.collocations.units.slice(5).map(u => `${u[0]} ${u[1]}`).join("; ")}
Collins Writing for IELTS: name the task type only, no unit numbers.`;
}
function unitInfo(book, n) {
  const b = window.BOOKS && window.BOOKS[book]; if (!b) return null;
  const u = b.units.find(x => x[0] === Number(n)); if (!u) return null;
  return { book: b.short, title: u[1], n: u[0], topics: u[2], page: u[3] };
}
function unitLine(book, n, why) {
  const u = unitInfo(book, n); if (!u) return "";
  return `<div class="small" style="margin-bottom:4px"><span class="pill sage">${esc(u.book)} ${u.n}</span> <b>${esc(u.title)}</b>${u.page ? ` <span class="muted">p. ${u.page}</span>` : ""}${why ? ` <span class="muted">(${esc(why)})</span>` : ""}</div>`;
}
function topicUnits(w) {
  if (!w || !window.TOPIC_UNITS) return null;
  const t = (w.topic || "").toLowerCase().trim(); if (!t) return null;
  const key = Object.keys(TOPIC_UNITS).find(k => t === k) || Object.keys(TOPIC_UNITS).find(k => t.includes(k) || k.includes(t));
  return key ? TOPIC_UNITS[key] : null;
}
function knownTags() {
  const t = new Set();
  S.writings.forEach(w => w.versions.forEach(v => ((v.mark && v.mark.parsed && v.mark.parsed.error_log) || []).forEach(r => r.tag && t.add(r.tag))));
  return Array.from(t);
}

function markPrompt(w, vi) {
  const v = w.versions[vi]; const crit = CRIT[w.task];
  const rules = (S.settings.markRules || "").trim() || DEFAULT_RULES;
  const tags = knownTags();
  const extras = S.settings.studyExtras !== false;
  return `MARK

${rules}

IELTS Academic Writing Task ${w.task}${w.type ? " (" + ((w.task === 1 ? TYPES1 : TYPES2)[w.type] || w.type) + ")" : ""}${w.task === 1 ? ". The chart or diagram is attached as an image, or described in the prompt." : ""}

PROMPT${w.cite ? " (" + w.cite + ")" : ""}
${w.prompt || "(no prompt given)"}

MY ${w.task === 1 ? "REPORT" : "ESSAY"} (${words(v.text)} words${w.timedWords != null ? ", written under exam timing" : ""})
"""
${v.text}
"""

${bookContents()}

${tags.length ? `Pattern tags already in my Error Log (only add rows for patterns not in this list, unless it is clearly the same pattern under a better tag): ${tags.join(", ")}\n\n` : ""}OUTPUT FORMAT
Give the MARK result ONLY as one JSON code block, no other text, so my app can read it:
\`\`\`json
{
  "criteria": [
${crit.map(([c, n]) => `    {"code": "${c}", "name": "${n}", "band": 6.0, "evidence": "one short phrase quoted from my text"}`).join(",\n")}
  ],
  "overall": {"low": 6.5, "high": 7.0, "confidence": "low | medium | high", "note": "one sentence on why"},
  "fixes": [
    {"n": 1, "criterion": "GRA", "quote": "the exact sentence from my text, copied character for character", "problem": "what's wrong", "rule": "the rule", "example": "at most one short better version, or empty"}
  ],
  "focus": {"fix": "one focus fix for my next task", "look_up": "the grammar or vocabulary topic to look up", "units": [{"book": "grammar | vocabulary | collocations", "unit": 11, "why": "a few words"}]},
  "error_log": [
    {"skill": "W${w.task}-GRA", "wrote": "what I wrote", "better": "better version", "tag": "pattern tag"}
  ]${extras ? `,
  "extras": {"topic": "the subject behind the prompt, to read about", "search_terms": ["3 to 5 search terms"], "vocabulary": [{"item": "topic word or collocation", "note": "meaning or correct use; say if I misused it"}]}` : ""}
}
\`\`\`
JSON rules: exactly 3 fixes, ordered by band impact; focus.units has 1 to 3 units taken only from MY BOOKS above, matched to my top error (never a unit that is not listed); bands are numbers in steps of 0.5; every "quote" must appear exactly in my text so the app can highlight it; error_log holds only new error patterns and can be empty${extras ? "; extras has 5 to 8 vocabulary items and does not change the marking" : ""}.`;
}

function recheckPrompt(w, vi) {
  const prev = w.versions[vi - 1], cur = w.versions[vi];
  const pm = findMarkFor(w, vi - 1);
  return `RECHECK

RECHECK is the partner command to MARK: say whether each fix landed, what still limits my band, and whether the estimate moves. Mark strictly like a real examiner, don't inflate bands, and never rewrite my full essay.

IELTS Academic Writing Task ${w.task}

PROMPT
${w.prompt}

PREVIOUS VERSION (v${vi})
"""
${prev.text}
"""

PREVIOUS MARK
Bands: ${pm ? (pm.criteria || []).map(c => c.code + " " + c.band).join(", ") + "; overall " + (pm.overall || {}).low + " to " + (pm.overall || {}).high : "(none)"}
Fixes:
${pm ? (pm.fixes || []).map(f => `${f.n}. [${f.criterion}] "${f.quote}": ${f.problem}${f.rule ? " Rule: " + f.rule : ""}`).join("\n") : "(none)"}

REWRITTEN VERSION (v${vi + 1}, ${words(cur.text)} words)
"""
${cur.text}
"""

Give the RECHECK result ONLY as one JSON code block:
\`\`\`json
{
  "fixes": [{"n": 1, "landed": "yes | partly | no", "comment": "one sentence"}],
  "still_limits": [{"n": 1, "criterion": "LR", "quote": "exact text from v${vi + 1}", "problem": "what still limits my band", "rule": "the rule", "example": "at most one short example, or empty"}],
  "criteria": [${CRIT[w.task].map(([c]) => `{"code": "${c}", "band": 6.0, "evidence": "short phrase from v${vi + 1}"}`).join(", ")}],
  "overall": {"low": 6.5, "high": 7.0, "confidence": "low | medium | high", "note": "one sentence"},
  "band_moves": "does the estimate move, and why, in one or two sentences"
}
\`\`\`
At most 3 still_limits, ordered by band impact; every "quote" must appear exactly in v${vi + 1}.`;
}
function findMarkFor(w, vi) { const v = w.versions[vi]; if (!v) return null; if (v.recheck && v.recheck.parsed) { const r = v.recheck.parsed; return { criteria: r.criteria || [], overall: r.overall || {}, fixes: r.still_limits || r.new_fixes || [] }; } return v.mark && v.mark.parsed; }

function parseReply(raw) {
  let s = raw.trim();
  const m = s.match(/```(?:json)?\s*([\s\S]*?)```/); if (m) s = m[1];
  const a = s.indexOf("{"), b = s.lastIndexOf("}"); if (a < 0 || b < 0) throw new Error("No JSON object found. Paste Claude's whole reply.");
  s = s.slice(a, b + 1).replace(/[\u201c\u201d]/g, '"');
  return JSON.parse(s);
}

// ---------- Mark and revise ----------
function highlight(text, fixes) {
  const norm = s => s.replace(/\s+/g, " ").trim();
  const ranges = [];
  (fixes || []).forEach(f => {
    if (!f.quote) return;
    let i = text.indexOf(f.quote);
    if (i < 0) { // try loose match ignoring whitespace differences and case
      const q = norm(f.quote).toLowerCase(); const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+"), "i"); const mm = re.exec(text); if (mm) { i = mm.index; ranges.push([i, i + mm[0].length, f.n]); return; }
      const short = q.slice(0, 40); const re2 = new RegExp(short.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+"), "i"); const m2 = re2.exec(text); if (m2) ranges.push([m2.index, m2.index + m2[0].length, f.n]);
      return;
    }
    ranges.push([i, i + f.quote.length, f.n]);
  });
  ranges.sort((a, b) => a[0] - b[0]);
  let out = "", pos = 0;
  ranges.forEach(([a, b, n]) => { if (a < pos) return; out += esc(text.slice(pos, a)) + `<mark class="fix" data-n="${n}">${esc(text.slice(a, b))}<sup>${n}</sup></mark>`; pos = b; });
  return out + esc(text.slice(pos));
}
function wordDiff(a, b) {
  const A = a.split(/(\s+)/), B = b.split(/(\s+)/), n = A.length, m = B.length;
  if (n * m > 4e6) return esc(b);
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  let i = 0, j = 0, out = "";
  while (i < n && j < m) { if (A[i] === B[j]) { out += esc(A[i]); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) { out += `<del>${esc(A[i])}</del>`; i++; } else { out += `<ins>${esc(B[j])}</ins>`; j++; } }
  while (i < n) out += `<del>${esc(A[i++])}</del>`; while (j < m) out += `<ins>${esc(B[j++])}</ins>`;
  return out;
}
function studyCardHtml(p, w, showFrom) {
  if (!p || !(p.focus || p.extras)) return "";
  const f = p.focus || {}, x = p.extras || {};
  const fu = (f.units || []).map(u => unitLine(String(u.book || "").toLowerCase(), u.unit, u.why)).join("");
  const tu = topicUnits(w), ku = w && window.TASK_UNITS && TASK_UNITS[w.task];
  const topicHtml = tu ? [...(tu.vocabulary || []).map(n => unitLine("vocabulary", n)), ...(tu.collocations || []).map(n => unitLine("collocations", n))].join("") : "";
  const taskHtml = ku ? [...ku.grammar.map(n => unitLine("grammar", n)), ...ku.vocabulary.map(n => unitLine("vocabulary", n))].join("") : "";
  return `<div class="card"><h2>Study card ${w && showFrom ? `<span class="muted small">from <a href="#mark/${esc(w.id)}">Task ${w.task}${w.topic ? ", " + esc(w.topic) : ""}</a></span>` : ""}</h2>
    <div class="row">
      <div class="grow">${f.fix ? `<h3>Focus fix for your next task</h3><p><b>${esc(f.fix)}</b></p>` : ""}
        ${f.look_up ? `<h3>Look up</h3><p>${esc(f.look_up)}${f.books ? `<br><span class="muted small">${esc(f.books)}</span>` : ""}</p>` : ""}
        ${fu ? `<div style="margin-bottom:12px">${fu}</div>` : ""}
        ${x.topic ? `<h3>Topic to read</h3><p>${esc(x.topic)}</p><p class="small">${(x.search_terms || []).map(t => `<span class="pill">${esc(t)}</span>`).join(" ")}</p>` : ""}</div>
      <div class="grow">${(x.vocabulary || []).length ? `<h3>Vocabulary</h3>${x.vocabulary.map(v => `<div class="small" style="margin-bottom:4px"><b>${esc(v.item)}</b>: ${esc(v.note)}</div>`).join("")}` : ""}
        ${topicHtml ? `<h3 style="margin-top:12px">Topic units${w.topic ? ": " + esc(w.topic) : ""}</h3>${topicHtml}` : ""}
        ${taskHtml ? `<h3 style="margin-top:12px">Always useful for Task ${w.task}</h3>${taskHtml}` : ""}</div>
    </div></div>`;
}
const mdCell = x => String(x || "").replace(/\r?\n/g, " ").replace(/\|/g, "\\|").trim();
function errorLogRows(rows, date) { return (rows || []).map(r => `| ${date} | ${mdCell(r.skill)} | ${mdCell(r.wrote)} | ${mdCell(r.better)} | ${mdCell(r.tag)} |`).join("\n"); }
function errorLogTsv(rows, date) { return (rows || []).map(r => [date, r.skill, r.wrote, r.better, r.tag].map(x => String(x || "").replace(/\t|\n/g, " ")).join("\t")).join("\n"); }

function viewMark(app, id) {
  const w = getW(id);
  if (!w) { app.innerHTML = `<div class="card">Writing not found.</div>`; return; }
  let vi = w.versions.length - 1;
  if (location.hash.split("/")[2]) vi = Math.min(+location.hash.split("/")[2], vi);
  const v = w.versions[vi];
  const isRecheck = vi > 0;
  const result = isRecheck ? v.recheck : v.mark;
  const parsed = result && result.parsed;
  const vTabs = w.versions.length > 1 ? `<div class="tabs">${w.versions.map((x, i) => `<button data-vi="${i}" class="${i === vi ? "on" : ""}">v${i + 1}</button>`).join("")}</div>` : "";
  const prevMark = isRecheck ? findMarkFor(w, vi - 1) : null;
  const fixesToShow = parsed ? (isRecheck ? (parsed.still_limits || parsed.new_fixes || []) : parsed.fixes) : [];

  let left = `<div class="card"><h2>Your ${w.task === 1 ? "report" : "essay"}, v${vi + 1} <span class="muted small">${words(v.text)} words</span></h2>
    <div class="prompt-text small" style="margin-bottom:12px">${esc(w.prompt)}${w.cite ? `<div class="muted" style="margin-top:6px">Source: ${esc(w.cite)}</div>` : ""}</div>
    ${figOf(w) ? `<img src="${esc(figOf(w))}" alt="Task 1 figure" style="max-width:100%;border:1px solid var(--s200);border-radius:6px;margin-bottom:12px">` : ""}
    <div class="essay-view" id="essay">${highlight(v.text, fixesToShow)}</div></div>`;
  if (isRecheck) left += `<div class="card"><h2>Changes v${vi} to v${vi + 1}</h2><div class="essay-view diff">${wordDiff(w.versions[vi - 1].text, v.text)}</div></div>`;

  let right = "";
  if (!parsed) {
    right = `<div class="card"><h2>${isRecheck ? "Recheck" : "Mark"} with Claude</h2>
      <p><b>1.</b> Copy the ${isRecheck ? "recheck" : "marking"} prompt and paste it into your IELTS Claude Project.${w.task === 1 && !isRecheck ? " Attach your chart photo too." : ""}</p>
      <p><button class="primary" id="cp">Copy ${isRecheck ? "recheck" : "marking"} prompt</button>${w.task === 1 && figOf(w) && !isRecheck ? ` <button id="cpFig">Copy figure</button>` : ""}</p>
      <p><b>2.</b> Paste Claude's whole reply here.</p>
      <textarea id="reply" rows="8" placeholder="Paste the reply with the JSON block">${esc(result && result.raw || "")}</textarea>
      <p><button class="primary" id="show">Show ${isRecheck ? "recheck" : "marking"}</button> <span class="muted small">or just paste: it opens by itself</span></p>
      <div class="err" id="err"></div></div>`;
  } else {
    const crit = parsed.criteria || [];
    if (isRecheck) {
      right += `<div class="card"><h2>Did the fixes land?</h2>${(parsed.fixes || []).map(f => { const pf = prevMark && (prevMark.fixes || []).find(x => x.n === f.n); return `<div class="small" style="margin-bottom:6px"><span class="num">${f.n}</span><span class="landed-${esc((f.landed || "").split(" ")[0])}">${esc(f.landed)}</span>${pf ? ` <span class="muted">(${esc(pf.criterion)}: ${esc(pf.problem)})</span>` : ""}<br>${esc(f.comment)}</div>`; }).join("")}
        <h3>Band movement</h3><p>${esc(parsed.band_moves)}</p></div>`;
    }
    right += `<div class="card"><h2>Overall <span class="band">${parsed.overall ? esc(parsed.overall.low) + (parsed.overall.high != parsed.overall.low ? " to " + esc(parsed.overall.high) : "") : ""}</span></h2>
      <p class="small"><span class="pill ${parsed.overall && parsed.overall.confidence === "high" ? "sage" : "mauve"}">${esc(parsed.overall && parsed.overall.confidence)} confidence</span> ${esc(parsed.overall && parsed.overall.note)}</p>
    </div>`;
    right += `<div class="card"><h2>${isRecheck ? "What still limits your band" : "Top 3 fixes"}</h2>${fixesToShow.map(f => `<div class="fixcard" data-n="${f.n}"><span class="num">${f.n}</span><span class="pill">${esc(f.criterion)}</span> ${esc(f.problem)}${f.rule || f.how ? `<div class="small" style="margin-top:4px"><b>Rule:</b> ${esc(f.rule || f.how)}</div>` : ""}${f.example ? `<div class="small muted" style="margin-top:4px">Better: ${esc(f.example)}</div>` : ""}</div>`).join("") || '<p class="muted">None.</p>'}</div>
    <div class="card"><button class="primary" id="revise">Revise into v${w.versions.length + 1}</button> <button id="redo">Paste a different reply</button></div>
    <details class="card"><summary><b>Criteria detail</b> <span class="muted small">${crit.map(c => esc(c.code) + " " + esc(c.band)).join(" &middot; ")}</span></summary><div style="margin-top:10px">
      ${crit.map(c => { const before = prevMark && (prevMark.criteria || []).find(x => x.code === c.code); return `<div class="crit"><span class="band">${esc(c.band)}${before && before.band != c.band ? ` <span class="small muted">(was ${esc(before.band)})</span>` : ""}</span><b>${esc(c.name || (CRIT[w.task].find(x => x[0] === c.code) || [, c.code])[1])}</b>
        ${c.evidence ? `<div class="quote small">"${esc(c.evidence)}"</div>` : ""}
        ${c.means ? `<div class="small" style="margin-top:4px">${esc(c.means)}</div>` : ""}
        ${c.next_band ? `<div class="small muted" style="margin-top:4px"><b>Next band up:</b> ${esc(c.next_band)}</div>` : ""}</div>`; }).join("")}
    </div></details>
`;
  }

  const firstParsed = !isRecheck && parsed;
  const elRows = (parsed && parsed.error_log) || [], elDate = dayKey(new Date(v.createdAt));
  const below = firstParsed ? studyCardHtml(parsed, w) + `<div class="card"><h2>Error Log rows <span class="muted small">new patterns only</span></h2>
      ${elRows.length ? `<div style="overflow-x:auto"><table class="lib errlog"><tr><th>Date</th><th>Skill</th><th>What I wrote</th><th>Better version</th><th>Pattern tag</th></tr>
      ${elRows.map(r => `<tr><td style="white-space:nowrap">${esc(elDate)}</td><td style="white-space:nowrap">${esc(r.skill)}</td><td>${esc(r.wrote)}</td><td>${esc(r.better)}</td><td><span class="pill mauve">${esc(r.tag)}</span></td></tr>`).join("")}</table></div>
      <p style="margin-top:12px"><button class="primary" id="cpLog">Copy rows for Obsidian</button> <button id="cpLogH">Copy as new Obsidian table</button> <button id="cpTsv">Copy for a spreadsheet</button></p>
      <p class="muted small">"Copy rows" pastes straight under the existing table in your Error Log note. "New table" includes the header.</p>`
      : `<p class="muted">No new error patterns this time.</p>`}</div>` : "";

  app.innerHTML = `<h1>Mark and revise <span class="pill">Task ${w.task}</span> ${w.type ? `<span class="pill sage">${esc((w.task === 1 ? TYPES1 : TYPES2)[w.type] || w.type)}</span>` : ""}</h1>
    ${vTabs}<div class="row"><div class="grow">${left}</div><div class="grow">${right}</div></div>${below}`;

  $$(".tabs button").forEach(b => b.onclick = () => { location.hash = `mark/${esc(w.id)}/${b.dataset.vi}`; });
  if ($("#cpFig")) $("#cpFig").onclick = async () => {
    try { const blob = await (await fetch(figOf(w))).blob(); const png = blob.type === "image/png" ? blob : await toPng(blob); await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]); toast("Figure copied. Paste it into Claude with the prompt."); }
    catch (e) { toast("Your browser blocked copying the image. Right-click the figure and copy it."); }
  };
  if ($("#cp")) $("#cp").onclick = () => copy(isRecheck ? recheckPrompt(w, vi) : markPrompt(w, vi));
  if ($("#show")) $("#show").onclick = () => {
    const raw = $("#reply").value;
    try {
      const p = parseReply(raw);
      if (!isRecheck && (!p.criteria || !p.fixes)) throw new Error("The JSON is missing \"criteria\" or \"fixes\".");
      if (isRecheck && !p.fixes) throw new Error("The JSON is missing \"fixes\".");
      if (isRecheck) v.recheck = { raw, parsed: p, at: new Date().toISOString() }; else v.mark = { raw, parsed: p, at: new Date().toISOString() };
      w.updatedAt = new Date().toISOString(); save(true); viewMark(app, id);
    } catch (e) { $("#err").textContent = "Could not read the reply: " + e.message; if (isRecheck) v.recheck = { raw }; else v.mark = { raw }; save(); }
  };
  if ($("#reply")) $("#reply").addEventListener("paste", () => setTimeout(() => { if (/\{[\s\S]*\}/.test($("#reply").value)) $("#show").click(); }, 50));
  if ($("#redo")) $("#redo").onclick = () => { if (isRecheck) v.recheck = { raw: v.recheck.raw }; else v.mark = { raw: v.mark.raw }; save(); viewMark(app, id); };
  if ($("#revise")) $("#revise").onclick = () => {
    if (vi !== w.versions.length - 1) { location.hash = "write/" + w.id; return; }
    w.versions.push({ text: v.text, createdAt: new Date().toISOString() }); w.updatedAt = new Date().toISOString(); save(true);
    location.hash = "write/" + w.id;
  };
  $$(".fixcard").forEach(c => c.onclick = () => { const m = $(`mark.fix[data-n="${c.dataset.n}"]`); if (!m) return toast("That quote was not found in the text"); m.scrollIntoView({ behavior: "smooth", block: "center" }); m.classList.add("flash"); setTimeout(() => m.classList.remove("flash"), 1200); });
  $$("mark.fix").forEach(m => m.onclick = () => { const c = $(`.fixcard[data-n="${m.dataset.n}"]`); if (c) c.scrollIntoView({ behavior: "smooth", block: "center" }); });
  if ($("#cpLog")) {
    $("#cpLog").onclick = () => copy(errorLogRows(elRows, elDate));
    $("#cpLogH").onclick = () => copy("| Date | Skill | What I wrote | Better version | Pattern tag |\n| --- | --- | --- | --- | --- |\n" + errorLogRows(elRows, elDate));
    $("#cpTsv").onclick = () => copy(errorLogTsv(elRows, elDate));
  }
}

// ---------- Library ----------
function viewLibrary(app) {
  const f = viewLibrary.f || (viewLibrary.f = { task: "", type: "", q: "" });
  const list = S.writings.filter(w => (!f.task || String(w.task) === f.task) && (!f.type || w.type === f.type) &&
    (!f.q || (w.topic + " " + w.prompt).toLowerCase().includes(f.q.toLowerCase()))).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const allTypes = Object.assign({}, TYPES1, TYPES2);
  app.innerHTML = `<h1>Library <span class="muted small">${S.writings.length} writings</span></h1>
  <div class="card"><div class="bar">
    <select id="fTask"><option value="">All tasks</option><option value="1">Task 1</option><option value="2">Task 2</option></select>
    <select id="fType"><option value="">All types</option>${Object.entries(allTypes).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select>
    <input id="fQ" placeholder="Search topic or prompt" value="${esc(f.q)}">
  </div>
  <table class="lib"><tr><th>Date</th><th>Task</th><th>Type / topic</th><th>Prompt</th><th>Words</th><th>Versions</th><th>Band</th></tr>
  ${list.map(w => { const fm = firstMark(w), lm = lastMark(w); const b = o => o && o.overall ? (o.overall.low == o.overall.high ? o.overall.low : o.overall.low + "-" + o.overall.high) : ""; return `<tr data-id="${esc(w.id)}" data-m="${fm ? 1 : 0}"><td>${fmtDate(w.createdAt)}</td><td>${w.task}</td><td class="small">${esc(allTypes[w.type] || "")}<br><span class="muted">${esc(w.topic)}</span></td><td class="small">${esc((w.prompt || "").slice(0, 90))}</td><td>${words(latest(w).text)}</td><td>${w.versions.length}</td><td>${fm ? `<b>${b(fm)}</b>${lm !== fm ? ` &rarr; <b>${b(lm)}</b>` : ""}` : '<span class="muted">draft</span>'}</td></tr>`; }).join("") || `<tr><td colspan="7" class="muted">Nothing yet.</td></tr>`}
  </table></div>`;
  $("#fTask").value = f.task; $("#fType").value = f.type;
  $("#fTask").onchange = e => { f.task = e.target.value; viewLibrary(app); };
  $("#fType").onchange = e => { f.type = e.target.value; viewLibrary(app); };
  $("#fQ").onchange = e => { f.q = e.target.value; viewLibrary(app); };
  $$("tr[data-id]").forEach(r => r.onclick = () => { location.hash = (r.dataset.m === "1" ? "mark/" : "write/") + r.dataset.id; });
}

// ---------- Criteria ----------
function viewCriteria(app) {
  const C = [
    ["Task Response (T2) / Task Achievement (T1)", [
      ["5", "Addresses the task only partly. Position or overview may be unclear; ideas limited, not well developed, some irrelevant detail."],
      ["6", "Addresses all parts, but some more fully than others. Relevant position (T2) or an overview with appropriate data (T1), but conclusions may be unclear or repetitive; some ideas underdeveloped."],
      ["7", "Addresses all parts. Clear position throughout (T2) or a clear overview of main trends (T1). Main ideas extended and supported, though some may over-generalise or lack focus."],
      ["8", "Sufficiently addresses all parts. Well-developed response with relevant, extended and supported ideas; only occasional lapses in content or detail."]]],
    ["Coherence and Cohesion", [
      ["5", "Some organisation but no clear progression. Linking devices inadequate, inaccurate or overused; paragraphing may be missing or illogical."],
      ["6", "Arranges information coherently with overall progression. Cohesive devices used, but some mechanical or faulty; referencing not always clear; paragraphing not always logical."],
      ["7", "Logically organised with clear progression. A range of cohesive devices, with some under- or over-use. Each paragraph has a clear central topic."],
      ["8", "Sequences information and ideas logically. Manages all aspects of cohesion well; paragraphing used sufficiently and appropriately."]]],
    ["Lexical Resource", [
      ["5", "Limited range, minimally adequate. Noticeable errors in spelling and word formation that may cause difficulty for the reader."],
      ["6", "Adequate range for the task. Attempts less common words, with some inaccuracy. Some spelling or word formation errors that do not impede communication."],
      ["7", "Enough range for some flexibility and precision. Uses less common items with some awareness of style and collocation. Occasional errors in word choice, spelling or formation."],
      ["8", "Wide range used fluently and flexibly to convey precise meanings. Skilful use of uncommon items, with occasional inaccuracies in word choice and collocation. Rare spelling errors."]]],
    ["Grammatical Range and Accuracy", [
      ["5", "Limited range of structures. Attempts complex sentences, but these are less accurate than simple ones. Frequent errors; punctuation may be faulty."],
      ["6", "Mix of simple and complex forms. Some errors in grammar and punctuation, but they rarely reduce communication."],
      ["7", "Variety of complex structures. Frequent error-free sentences. Good control, though a few errors remain."],
      ["8", "Wide range of structures. Most sentences error-free. Only very occasional errors or inappropriacies."]]]];
  app.innerHTML = `<h1>Criteria at bands 5 to 8</h1>
  <p class="muted">Short summaries in plain words, for quick reference. The official wording is in the <a href="https://ielts.org/cdn/ielts-downloadable-assets/ielts-guidance-and-support/ielts-guides/ielts-writing-band-descriptors.pdf" target="_blank">IELTS Writing band descriptors (PDF)</a>. Each criterion is 25% of the band, and Task 2 counts twice as much as Task 1.</p>
  ${C.map(([n, rows]) => `<div class="card"><h2>${n}</h2>${rows.map(([b, t]) => `<div class="crit"><span class="band">${b}</span>${esc(t)}</div>`).join("")}</div>`).join("")}`;
}

// ---------- Resources ----------
function viewResources(app) {
  const B = window.BOOKS || {};
  const links = [
    ["Marking", [["IELTS Writing band descriptors (official PDF, May 2023)", "https://ielts.org/cdn/ielts-downloadable-assets/ielts-guidance-and-support/ielts-guides/ielts-writing-band-descriptors.pdf"]]],
    ["Practice tests", [["British Council free practice tests", "https://takeielts.britishcouncil.org/prepare/free-practice-tests"],
      ["Computer-delivered familiarisation test (real test screens, timed)", "https://takeielts.britishcouncil.org/take-ielts/prepare/computer-delivered-ielts/familiarisation-test"],
      ["IDP familiarisation tests (untimed)", "https://ielts.idp.com/about/ielts-familiarisation-tests"],
      ["British Council IELTS Ready (free sign-up, mocks)", "https://takeielts.britishcouncil.org/prepare/free-practice-tests"]]],
    ["Second-opinion marker", [["Write & Improve, IELTS test zone (Cambridge)", "https://writeandimprove.com/exam-ielts"]]]
  ];
  const tableFor = (key, withPage) => { const b = B[key]; if (!b) return ""; return `<details class="card"><summary><b>${esc(b.title)}</b> <span class="muted small">${b.units.length} units</span></summary>
    <table class="lib" style="margin-top:8px"><tr><th>Unit</th><th>Title</th><th>${key === "collocations" ? "Examples" : "Covers"}</th>${withPage ? "<th>Page</th>" : ""}${b.units[0][4] ? "<th>Test practice</th>" : ""}</tr>
    ${b.units.map(u => `<tr><td>${u[0]}</td><td>${esc(u[1])}</td><td class="small">${esc(u[2])}</td>${withPage ? `<td>${u[3] || ""}</td>` : ""}${u[4] ? `<td class="small">${esc(u[4])}</td>` : ""}</tr>`).join("")}</table></details>`; };
  app.innerHTML = `<h1>Resources</h1>
  <div class="row">
    <div class="card grow">${links.map(([h, ls]) => `<h3>${h}</h3><ul style="margin:0 0 12px;padding-left:18px">${ls.map(([t, u]) => `<li><a href="${u}" target="_blank" rel="noopener">${esc(t)}</a></li>`).join("")}</ul>`).join("")}</div>
    <div class="card grow"><h3>Cambridge IELTS test order</h3>
      <ul style="margin:0 0 12px;padding-left:18px"><li>Weeks 1 to 4: books 11 to 14</li><li>Checkpoint Day (end of week 5): one test from book 18</li><li>Weeks 6 to 8: books 15 to 17</li><li>Weeks 9 to 10: books 18 and 19, kept unseen until then</li></ul>
      <h3>How the books are used</h3>
      <ul style="margin:0;padding-left:18px"><li><b>Collins Writing for IELTS:</b> technique, worked in order in weeks 2 to 5</li><li><b>Grammar, Vocabulary and Collocations:</b> a pharmacy, not a novel. Take the unit your study card names.</li></ul></div>
  </div>
  <h2 style="margin-top:8px">Book contents</h2>
  <p class="muted small">The study card points to these units. Task 1 essentials: Grammar 11, 22, 25 and Vocabulary 23. Task 2 essentials: Grammar 21, 23, 24 and Vocabulary 24.</p>
  ${tableFor("grammar", true)}${tableFor("vocabulary", false)}${tableFor("collocations", false)}
  <div class="card muted small">Collins Writing for IELTS: send a photo of its contents page to add it here.</div>`;
}

// ---------- Settings ----------
function viewSettings(app) {
  const st = S.settings;
  app.innerHTML = `<h1>Settings</h1>
  <div class="card"><h2>MARK rules</h2><p class="muted small">Every marking prompt starts with the word MARK and these rules, so it works in your IELTS Claude Project or any chat. Leave empty to use your MARK command as written (shown greyed out).</p>
    <textarea id="rules" rows="10" placeholder="${esc(DEFAULT_RULES)}">${esc(st.markRules)}</textarea></div>
  <div class="card"><h2>Goal</h2><div class="row">
    <div class="field"><label>Exam date</label><input type="date" id="exam" value="${esc(st.examDate)}"></div>
    <div class="field"><label>Target band</label><input id="target" value="${esc(st.targetBand)}" size="5"></div>
    <div class="field"><label>Cambridge books 18 and 19</label><label style="font-weight:400"><input type="checkbox" id="unlock" ${st.unlockLate ? "checked" : ""}> Unlock (keep hidden until week 9)</label></div>
    <div class="field"><label>Study card extras</label><label style="font-weight:400"><input type="checkbox" id="extras" ${st.studyExtras !== false ? "checked" : ""}> Also ask for topic reading and vocabulary</label></div>
    <div class="field"><label>Accent colour</label><input type="color" id="mauve" value="${esc(st.mauve)}"></div></div></div>
  <div class="card"><h2>Save to GitHub</h2>
    <p class="muted small">Your writings are kept in this browser and, once connected, saved to your private GitHub repo about 15 seconds after each change. Connect each device (laptop, phone) once. The token stays on this device only. See the README for how to make the token.</p>
    <div class="row">
      <div class="field"><label>GitHub user</label><input id="ghOwner" placeholder="MahshadSa" size="14"></div>
      <div class="field"><label>Private repo for writings</label><input id="ghRepo" placeholder="ielts-writing-data" size="20"></div>
      <div class="field"><label>Folder in repo (optional)</label><input id="ghPrefix" placeholder="(top level)" size="10"></div>
      <div class="field grow"><label>Fine-grained token</label><input id="ghToken" type="password" placeholder="github_pat_..." style="width:100%"></div>
    </div>
    <button class="primary" id="ghSave">Connect and sync</button> <button id="ghSync">Sync now</button> <button id="ghOff">Disconnect this device</button>
    <p class="small" id="ghMsg"></p></div>
  <div class="card"><h2>Backup file</h2><p class="muted small">A single-file copy of everything, as an extra safety net or to move data without GitHub.</p>
    <button class="primary" id="exp">Export backup</button> <label class="btn" style="display:inline-block;margin:0;font-weight:400;font-size:15px">Import backup<input type="file" id="imp" accept=".json" hidden></label>
    <p class="muted small" id="info"></p></div>
  <div class="card"><h2>Cambridge prompt bank</h2><p class="muted small">Prompts and figures from your own Cambridge books. They load from <code>prompts/cambridge.json</code> in your private data repo when this device syncs, and are never part of the public app.</p>
    <p class="small" id="camInfo"></p>
    <label class="btn" style="display:inline-block;margin:0;font-weight:400;font-size:15px">Import bank file<input type="file" id="camImp" accept=".json" hidden></label></div>`;
  const set = (k, v) => { st[k] = v; st.updatedAt = new Date().toISOString(); save(); toast("Saved"); };
  $("#rules").onchange = e => set("markRules", e.target.value);
  $("#exam").onchange = e => set("examDate", e.target.value);
  $("#target").onchange = e => set("targetBand", e.target.value);
  $("#extras").onchange = e => set("studyExtras", e.target.checked);
  $("#unlock").onchange = e => set("unlockLate", e.target.checked);
  $("#mauve").oninput = e => { st.mauve = e.target.value; st.updatedAt = new Date().toISOString(); applyTheme(); save(); };
  $("#exp").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: "application/json" })); a.download = `ielts-backup-${dayKey()}.json`; a.click(); };
  $("#imp").onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const d = JSON.parse(await f.text()); if (!d.writings || !d.activity) throw new Error("Not a backup file");
      S = Object.assign(DEFAULT_STATE(), d); S.settings = Object.assign(DEFAULT_STATE().settings, d.settings); await save(true); applyTheme(); toast("Backup restored"); viewSettings(app);
    } catch (err) { toast("Import failed: " + err.message); }
  };
  $("#info").textContent = `${S.writings.length} writings stored.`;
  const books = [...new Set(CAM.items.map(i => i.book))].sort((a, b) => a - b);
  $("#camInfo").textContent = CAM.items.length ? `${CAM.items.length} prompts from books ${books.join(", ")}.` : "No prompts loaded yet.";
  $("#camImp").onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const d = JSON.parse(await f.text()); await setCam({ items: d.items || d, images: d.images || {} }); toast("Prompt bank loaded"); viewSettings(app); } catch (err) { toast("Import failed: " + err.message); } };
  const c = Sync.cfg; $("#ghOwner").value = c.owner || ""; $("#ghRepo").value = c.repo || ""; $("#ghPrefix").value = c.prefix || ""; $("#ghToken").value = c.token ? "********" : "";
  const msg = (t, bad) => { if (!$("#ghMsg")) return; $("#ghMsg").textContent = t; $("#ghMsg").className = "small " + (bad ? "err" : "muted"); };
  msg(Sync.connected() ? `Connected to ${c.owner}/${c.repo}.` : "Not connected. Writings are saved in this browser only.");
  $("#ghSave").onclick = async () => {
    const tok = $("#ghToken").value.trim();
    const nc = { owner: $("#ghOwner").value.trim(), repo: $("#ghRepo").value.trim(), prefix: $("#ghPrefix").value.trim(), branch: "main", token: tok === "********" ? c.token : tok };
    if (!nc.owner || !nc.repo || !nc.token) return msg("Fill in user, repo and token.", true);
    msg("Checking...");
    try { await Sync.test(nc); await Sync.setCfg(nc); msg("Connected. Syncing..."); const ok = await Sync.syncNow(); msg(ok ? `Connected to ${nc.owner}/${nc.repo}. All writings saved.` : "Connected, but the first sync failed. See the status at the top.", !ok); }
    catch (e) { msg(e.message, true); }
  };
  $("#ghSync").onclick = async () => { msg("Syncing..."); const ok = await Sync.syncNow(); msg(ok ? "Synced." : "Sync failed. Check the token and repo.", !ok); };
  $("#ghOff").onclick = async e => { if (!armed(e.currentTarget, "Click again to disconnect")) return; await Sync.setCfg({}); Sync.renderStatus(); viewSettings(app); };
}
function applyTheme() { document.documentElement.style.setProperty("--mauve", S.settings.mauve || "#9b7a95"); }

// ---------- boot ----------
window.addEventListener("hashchange", route);
window.addEventListener("beforeunload", () => { if (cleanup) cleanup(); });
idbGet("cambridge").then(c => { if (c) CAM = c; else if (window.DEMO_CAM) CAM = window.DEMO_CAM; }).catch(() => {}).then(() => idbGet("state")).then(d => { if (!d && window.DEMO_STATE) d = window.DEMO_STATE; if (d) { S = Object.assign(DEFAULT_STATE(), d); S.settings = Object.assign(DEFAULT_STATE().settings, d.settings); } applyTheme(); route(); Sync.renderStatus(); if (Sync.connected()) Sync.syncNow(); })
  .catch(e => { $("#app").innerHTML = `<div class="card err">Could not open browser storage: ${esc(e.message)}</div>`; });
async function setCam(c) { CAM = { items: c.items || [], images: c.images || {} }; await idbSet("cambridge", CAM); }
window.__ielts = { chartSvg, setCam, get cam() { return CAM; }, get state() { return S; }, markPrompt, recheckPrompt, parseReply, idbGet, idbSet, save,
  refresh() { if (!/^#write\//.test(location.hash)) route(); } };
document.getElementById("syncStatus").onclick = () => Sync.connected() ? Sync.syncNow() : (location.hash = "setup");
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && Sync.connected()) Sync.syncNow(); });
})();
