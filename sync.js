/* GitHub sync: saves writings, settings and activity to a private GitHub repo.
   Uses the Git Data API so each sync is one commit. The token never leaves this browser
   except in requests to api.github.com, and it is never written to the repo or to backups. */
(function () {
"use strict";
const CFG_KEY = "ielts-gh-config";
const API = "https://api.github.com";
let cfg = loadCfg();
let meta = null;            // { head, shas: {path: blobSha}, syncedAt: {id: updatedAt}, settingsAt, activity }
let timer = null, running = null, status = { state: "off", at: null, msg: "" };

function loadCfg() { try { return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; } catch (e) { return {}; } }
function saveCfg(c) { cfg = c; try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (e) {} }
const connected = () => !!(cfg.owner && cfg.repo && cfg.token);
const prefix = () => (cfg.prefix || "").replace(/^\/+|\/+$/g, "") ? cfg.prefix.replace(/^\/+|\/+$/g, "") + "/" : "";
const branch = () => cfg.branch || "main";

async function gh(path, opts = {}) {
  const r = await fetch(API + path, Object.assign({ cache: "no-store" }, opts, {
    headers: Object.assign({ "Authorization": "Bearer " + cfg.token, "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }, opts.body ? { "Content-Type": "application/json" } : {})
  }));
  if (!r.ok) { let m = ""; try { m = (await r.json()).message; } catch (e) {} const err = new Error(`GitHub ${r.status}: ${m || r.statusText}`); err.status = r.status; throw err; }
  return r.status === 204 ? null : r.json();
}
const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, "")), c => c.charCodeAt(0)));

// ---------- file layout ----------
function folderOf(w) { return `${prefix()}writings/${(w.createdAt || "").slice(0, 10)}_task${w.task}_${w.id}`; }
const settingsPath = () => prefix() + "settings.json";
const activityPath = () => prefix() + "activity.json";
const worthSaving = w => (w.prompt || "").trim() || w.versions.some(v => (v.text || "").trim());

function essayMd(w) {
  const T1 = { line: "Line graph", bar: "Bar chart", pie: "Pie chart", table: "Table", map: "Map", process: "Process diagram", mixed: "Mixed charts" };
  const T2 = { "opinion": "Opinion", "discussion": "Discuss both views", "problem-solution": "Problem and solution", "adv-disadv": "Advantages and disadvantages", "two-part": "Two-part question" };
  const src = w.source === "cambridge" ? `Cambridge IELTS ${w.book || "?"}, Test ${w.test || "?"}` : w.source === "bank" ? `Starter bank (${w.bankId})` : "Other";
  const wc = t => ((t || "").trim().match(/\S+/g) || []).length;
  let md = `# Task ${w.task}: ${(w.topic || "untitled")}\n\n`;
  md += `- Date: ${(w.createdAt || "").slice(0, 10)}\n- Source: ${src}\n- Type: ${(w.task === 1 ? T1 : T2)[w.type] || w.type || "-"}\n- Active minutes: ${Math.round(w.minutes || 0)}\n\n`;
  md += `## Prompt\n\n${(w.prompt || "").trim()}\n\n${w.cite ? "Source: " + w.cite + "\n\n" : ""}`;
  if ((w.plan || "").trim()) md += `## Plan\n\n${w.plan.trim()}\n\n`;
  w.versions.forEach((v, i) => {
    md += `## Version ${i + 1} (${wc(v.text)} words)\n\n${(v.text || "").trim()}\n\n`;
    const m = (v.mark && v.mark.parsed) || (v.recheck && v.recheck.parsed);
    if (!m) return;
    const kind = v.mark && v.mark.parsed ? "MARK" : "RECHECK";
    const o = m.overall || {};
    md += `### ${kind}: overall ${o.low}${o.high != o.low ? " to " + o.high : ""} (${o.confidence || "?"} confidence)\n\n`;
    if (o.note) md += `${o.note}\n\n`;
    if (m.band_moves) md += `Band movement: ${m.band_moves}\n\n`;
    (m.criteria || []).forEach(c => { md += `- **${c.code} ${c.band}**${c.evidence ? `: "${c.evidence}"` : ""}\n`; });
    md += "\n";
    if (kind === "RECHECK") (m.fixes || []).forEach(f => { md += `- Fix ${f.n}: ${f.landed}. ${f.comment || ""}\n`; });
    const fx = kind === "MARK" ? m.fixes : m.still_limits;
    if ((fx || []).length) { md += `\n**${kind === "MARK" ? "Top fixes" : "Still limits the band"}**\n\n`; fx.forEach(f => { md += `${f.n}. [${f.criterion}] "${f.quote}"\n   ${f.problem}${f.rule ? " Rule: " + f.rule : ""}${f.example ? "\n   Better: " + f.example : ""}\n`; }); md += "\n"; }
    if (m.focus) md += `**Focus fix:** ${m.focus.fix}\n\n**Look up:** ${m.focus.look_up}${m.focus.books ? " (" + m.focus.books + ")" : ""}\n\n`;
    if ((m.error_log || []).length) { md += `**Error Log rows**\n\n| Date | Skill | What I wrote | Better version | Pattern tag |\n|---|---|---|---|---|\n`; m.error_log.forEach(r => { md += `| ${(v.createdAt || "").slice(0, 10)} | ${r.skill} | ${r.wrote} | ${r.better} | ${r.tag} |\n`; }); md += "\n"; }
  });
  return md;
}

// ---------- sync ----------
async function loadMeta() { meta = (await window.__ielts.idbGet("sync")) || { head: null, shas: {}, syncedAt: {}, settingsAt: null, activity: null }; }
async function saveMeta() { await window.__ielts.idbSet("sync", meta); }

function setStatus(state, msg) { status = { state, at: new Date(), msg: msg || "" }; renderStatus(); }
function renderStatus() {
  const el = document.getElementById("syncStatus"); if (!el) return;
  const t = status.at ? status.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  const map = { off: ["Not connected to GitHub", "off"], syncing: ["Saving to GitHub...", "busy"], ok: ["Saved to GitHub " + t, "ok"], pending: ["Changes not saved to GitHub yet", "busy"], error: ["GitHub sync failed: " + status.msg, "err"] };
  const [txt, cls] = map[status.state] || map.off;
  el.textContent = status.state === "error" ? "Sync failed" : status.state === "ok" ? "Saved " + t : status.state === "syncing" ? "Saving..." : status.state === "pending" ? "Unsaved" : "Offline only";
  el.title = txt + (connected() ? " (click to sync now)" : " (set up in Settings)");
  el.className = "sync " + cls;
}

function changed() {
  if (!connected()) return;
  if (status.state !== "syncing") setStatus("pending");
  clearTimeout(timer); timer = setTimeout(() => syncNow(), 15000);
}

function syncNow() {
  if (!connected()) { setStatus("off"); return Promise.resolve(false); }
  clearTimeout(timer);
  if (running) return running.then(() => syncNow());
  running = doSync().then(() => { setStatus("ok"); return true; }).catch(e => { console.error(e); setStatus("error", e.message); return false; }).finally(() => { running = null; });
  return running;
}

async function doSync(attempt = 0) {
  setStatus("syncing");
  if (!meta) await loadMeta();
  const I = window.__ielts; const S = I.state;
  const repo = `/repos/${cfg.owner}/${cfg.repo}`;
  // 1. read remote head and tree
  const ref = await gh(`${repo}/git/ref/heads/${branch()}`);
  const head = ref.object.sha;
  const commit = await gh(`${repo}/git/commits/${head}`);
  const tree = await gh(`${repo}/git/trees/${commit.tree.sha}?recursive=1`);
  const remote = {}; tree.tree.forEach(e => { if (e.type === "blob") remote[e.path] = e.sha; });
  let pulled = false;

  // 2. pull what changed remotely
  if (head !== meta.head) {
    const wre = new RegExp("^" + prefix().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "writings/[^/]+/writing\\.json$");
    for (const [path, sha] of Object.entries(remote)) {
      if (meta.shas[path] === sha) continue;
      if (wre.test(path)) {
        const rw = JSON.parse(b64dec((await gh(`${repo}/git/blobs/${sha}`)).content));
        const lw = S.writings.find(x => x.id === rw.id);
        if (!lw) { if (!(rw.id in meta.syncedAt)) { S.writings.push(rw); pulled = true; } else continue; /* deleted here: the push step removes it */ }
        else if ((rw.updatedAt || "") > (lw.updatedAt || "")) { Object.keys(lw).forEach(k => delete lw[k]); Object.assign(lw, rw); pulled = true; }
        meta.syncedAt[rw.id] = rw.updatedAt;
      } else if (path === settingsPath()) {
        const rs = JSON.parse(b64dec((await gh(`${repo}/git/blobs/${sha}`)).content));
        if ((rs.updatedAt || "") > (S.settings.updatedAt || "")) { Object.assign(S.settings, rs); pulled = true; }
        meta.settingsAt = rs.updatedAt || null;
      } else if (path === activityPath()) {
        const ra = JSON.parse(b64dec((await gh(`${repo}/git/blobs/${sha}`)).content));
        Object.entries(ra).forEach(([d, m]) => { if ((S.activity[d] || 0) < m) { S.activity[d] = m; pulled = true; } });
      }
    }
    // writings deleted on another device: previously synced, now gone remotely, not edited here since
    for (const path of Object.keys(meta.shas)) {
      if (remote[path] || !wreTest(path)) continue;
      const id = path.split("/").slice(-2, -1)[0].split("_").slice(2).join("_");
      const lw = S.writings.find(x => x.id === id);
      if (lw && meta.syncedAt[id] && (lw.updatedAt || "") <= meta.syncedAt[id]) { S.writings.splice(S.writings.indexOf(lw), 1); delete meta.syncedAt[id]; pulled = true; }
    }
    meta.shas = Object.assign({}, remote);
  }

  // 3. push local changes
  const entries = [];
  const localIds = new Set(S.writings.map(w => w.id));
  S.writings.forEach(w => {
    if (!worthSaving(w)) return;
    const f = folderOf(w);
    if (meta.syncedAt[w.id] === w.updatedAt && remote[f + "/writing.json"]) return;
    entries.push({ path: f + "/writing.json", mode: "100644", type: "blob", content: JSON.stringify(w, null, 1) });
    entries.push({ path: f + "/essay.md", mode: "100644", type: "blob", content: essayMd(w) });
  });
  Object.keys(remote).forEach(path => {
    if (!wreTest(path) && !/\/essay\.md$/.test(path)) return;
    if (!path.startsWith(prefix() + "writings/")) return;
    const id = path.split("/").slice(-2, -1)[0].split("_").slice(2).join("_");
    if (!localIds.has(id) && (id in meta.syncedAt)) entries.push({ path, mode: "100644", type: "blob", sha: null });
  });
  const settingsOut = Object.assign({}, S.settings); delete settingsOut.token;
  if (!S.settings.updatedAt) S.settings.updatedAt = new Date(0).toISOString();
  if (!remote[settingsPath()] || (S.settings.updatedAt || "") > (meta.settingsAt || "")) entries.push({ path: settingsPath(), mode: "100644", type: "blob", content: JSON.stringify(settingsOut, null, 1) });
  const actStr = JSON.stringify(sortObj(S.activity), null, 1);
  if (!remote[activityPath()] || actStr !== meta.activity) entries.push({ path: activityPath(), mode: "100644", type: "blob", content: actStr });

  pulled = (await pullBank(repo, remote)) || pulled;
  if (pulled) { await I.save(true); I.refresh(); }
  if (!entries.length) { meta.head = head; await saveMeta(); return; }

  const n = entries.filter(e => e.path.endsWith("writing.json") && e.sha !== null).length, d = entries.filter(e => e.sha === null).length / 2;
  const msg = [n ? `Save ${n} writing${n > 1 ? "s" : ""}` : "", d ? `delete ${d}` : "", !n && !d ? "Update settings and activity" : ""].filter(Boolean).join(", ");
  const newTree = await gh(`${repo}/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: commit.tree.sha, tree: entries }) });
  const newCommit = await gh(`${repo}/git/commits`, { method: "POST", body: JSON.stringify({ message: msg + " (IELTS Writing Room)", tree: newTree.sha, parents: [head] }) });
  try { await gh(`${repo}/git/refs/heads/${branch()}`, { method: "PATCH", body: JSON.stringify({ sha: newCommit.sha, force: false }) }); }
  catch (e) { if (e.status === 422 && attempt < 3) { meta.head = null; return doSync(attempt + 1); } throw e; }
  // record what we pushed
  const t2 = await gh(`${repo}/git/trees/${newTree.sha}?recursive=1`);
  meta.shas = {}; t2.tree.forEach(e => { if (e.type === "blob") meta.shas[e.path] = e.sha; });
  meta.head = newCommit.sha;
  S.writings.forEach(w => { if (worthSaving(w)) meta.syncedAt[w.id] = w.updatedAt; });
  Object.keys(meta.syncedAt).forEach(id => { if (!localIds.has(id)) delete meta.syncedAt[id]; });
  meta.settingsAt = S.settings.updatedAt; meta.activity = actStr;
  await saveMeta();
}
// Private Cambridge prompt bank: read-only for the app, written by hand or by Claude into the data repo.
async function pullBank(repo, remote) {
  const path = prefix() + "prompts/cambridge.json";
  if (!remote[path]) return false;
  const I = window.__ielts; const cur = I.cam;
  meta.bank = meta.bank || { sha: null, imgs: {} };
  let items = cur.items, images = Object.assign({}, cur.images), changed = false;
  if (meta.bank.sha !== remote[path] || !items.length) {
    const d = JSON.parse(b64dec((await gh(`${repo}/git/blobs/${remote[path]}`)).content));
    items = d.items || d; meta.bank.sha = remote[path]; changed = true;
  }
  for (const it of items) {
    if (!it.image) continue;
    const p = prefix() + it.image.replace(/^\/+/, ""), sha = remote[p];
    if (!sha || (meta.bank.imgs[it.image] === sha && images[it.image])) continue;
    const b = await gh(`${repo}/git/blobs/${sha}`);
    const ext = (it.image.split(".").pop() || "png").toLowerCase();
    images[it.image] = `data:image/${ext === "jpg" ? "jpeg" : ext};base64,${b.content.replace(/\n/g, "")}`;
    meta.bank.imgs[it.image] = sha; changed = true;
  }
  if (changed) await I.setCam({ items, images });
  return changed;
}
function wreTest(path) { return /writings\/[^/]+\/writing\.json$/.test(path) && path.startsWith(prefix() + "writings/"); }
function sortObj(o) { const r = {}; Object.keys(o).sort().forEach(k => r[k] = Math.round(o[k] * 10) / 10); return r; }

async function test(c) {
  const old = cfg; cfg = c;
  try {
    const r = await gh(`/repos/${c.owner}/${c.repo}`);
    if (!r.permissions || !r.permissions.push) throw new Error("The token can read this repo but cannot write to it. Give it Contents: Read and write.");
    if (!r.private) throw new Error(`${c.owner}/${c.repo} is public. Use a private repo for your writings.`);
    try { await gh(`/repos/${c.owner}/${c.repo}/git/ref/heads/${c.branch || "main"}`); }
    catch (e) { if (e.status === 409 || e.status === 404) throw new Error(`The repo has no "${c.branch || "main"}" branch yet. Add a README on GitHub first.`); throw e; }
    return "ok";
  } finally { cfg = old; }
}
async function reset() { meta = { head: null, shas: {}, syncedAt: {}, settingsAt: null, activity: null }; await saveMeta(); }

window.Sync = { changed, syncNow, test, reset, connected, get cfg() { return Object.assign({}, cfg); }, setCfg(c) { saveCfg(c); meta = null; return reset(); }, renderStatus, essayMd };
})();
