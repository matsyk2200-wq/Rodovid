#!/usr/bin/env python3
"""Додає помічника адміністратора в готовий server.js і складає update.json.
   python3 helper/patch.py ВЕРСІЯ   (з кореня репозиторію; можна запускати повторно)"""
import json,base64,sys,os,re
V=sys.argv[1]; H=os.path.dirname(os.path.abspath(__file__)); R=os.path.dirname(H)
pkg=json.load(open(R+'/update.json')); F=pkg['files']
g=lambda k:base64.b64decode(F[k]).decode()
p=lambda k,s:F.__setitem__(k,base64.b64encode(s.encode()).decode())
s=g('server.js')
def r(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
if 'require("./helper.js")' not in s:
    r('function autoProps() {','''var helper = null;
try {
  helper = require("./helper.js")({ config: () => config, users: () => users, audit: () => audit, hist: () => hist, online: () => streams.size, trash: () => trash, saveTrash, BLOBS, fullBackup: (f) => fullBackup(f), mailBackup: (f) => mailBackup(f), DATA, readJSON, writeJSON, todayEvents: (d, c) => todayEvents(d, c), pushSubs: () => pushSubs, setPush: (v) => { pushSubs = v; savePush(); }, C, isSite, treeOf, treeName, touch, broadcast, record, changed, FIELD, log, send, readBody, throttled, failTry, saveConfig, propHours, pName, sendPush, pushTo, tgNotify, tgSend, tgCall, tgCfg, tgEsc, VERSION, latest: () => updateState.latest > VERSION ? updateState.latest : "" });
} catch (e) {
  log("\\u041F\\u043E\\u043C\\u0456\\u0447\\u043D\\u0438\\u043A: " + e.message);
}
function helperTry(fn) {
  try {
    return helper ? fn(helper) : void 0;
  } catch (e) {
    log("\\u041F\\u043E\\u043C\\u0456\\u0447\\u043D\\u0438\\u043A: " + e.message);
  }
}
function autoProps() {
  return helper ? helper.autoRun() : autoPropsRun();
}
function autoPropsRun() {''')
    r('if (!pushSubs.length || !after) return;','if (!after) return;')
    r('kind: "prop", t: after.summary','kind: "prop", pid: id, t: after.summary')
    r('props.length && tgNotify((x) => x.id !== by && x.role === "admin" && sameT(x), `','props.length && helper && helperTry((h) => h.onProps(props, by, who2)), props.length && !helper && tgNotify((x) => x.id !== by && x.role === "admin" && sameT(x), `')
    r('let before = CS[c][id];\n        c === "proposals"','let before = CS[c][id];\n        c === "people" && helperTry((h) => h.stamp(u, before, data)), c === "proposals"')
    r('saveHist()), !after)) {','saveHist()), helperTry((h) => h.onRecord(u, c, id, before, after, act, f, tid, label)), !after)) {')
    r('inv.own && notifySite(','!inv.own && helperTry((h) => h.onRegister(nu)), inv.own && notifySite(')
    r('sendPush(r, msg)))','sendPush(r, r.helper ? { ...msg, url: "/helper.html" } : msg)))')
    r('    if (!p.startsWith("/api/") && !p.startsWith("/_blob/")) {','    if (p.startsWith("/api/helper/") && helper) return await helper.api(req, res, p, ip, u, T);\n    if (!p.startsWith("/api/") && !p.startsWith("/_blob/")) {')
    i=s.index('if (tgCall("answerCallbackQuery"'); a='if (!c.chats[chat2]) return;'
    j=s.find('!c.chats[chat2]) return;',i); assert 0<j-i<200
    j+=len('!c.chats[chat2]) return;'); s=s[:j]+'\n    if (/^a:/.test(q.data || "")) return void helperTry((h) => h.callback(chat2, q));'+s[j:]
# копія, завантажена кнопкою, теж записує свою дату
if 'h.copied(' not in s:
    r('let zip = fullBackupZip();\n        return res.writeHead(','let zip = fullBackupZip();\n        res.on("finish", () => helperTry((h) => h.copied("zip")));\n        return res.writeHead(')
    assert s.count('last: config.lastFull, check:')==2; s=s.replace('last: config.lastFull, check:','last: config.lastFull, manual: config.lastCopy || null, check:')
# будь-яка зміна в дереві одразу будить екран помічника
if 'h.bump()' not in s: r('function broadcast(msg, tid) {\n','function broadcast(msg, tid) {\n  helperTry((h) => h.bump());\n')
# команда /props у боті
if 'h.listTg(' not in s:
    r('let cs = C(treeOf(u));\n  if (/^\\/cancel/.test(text))','let cs = C(treeOf(u));\n  if (/^\\/(props|пропозиції)/.test(text) && helper) return void helperTry((h) => h.listTg(chat, u));\n  if (/^\\/cancel/.test(text))')
    r('{ command: "help", description:','{ command: "props", description: "Пропозиції рідних (для адміністратора)" }, { command: "help", description:')
# люди без «невідомих осіб» і в списку дерев
OLD='people: Object.keys(C(id).people).length }))'
if OLD in s: r(OLD,'people: Object.values(C(id).people).filter((q) => q && !q.placeholder).length }))')
p('server.js',s)

# --- архівні люди видимі в дереві з позначкою «А» ---
s=g('app/index.html')
if 'bdg-a' not in s:
    r('  return b.length ? `<span class="badges">${b.join("")}</span>` : "";','  if (isArchived(p)) b.push(`<span class="bdg bdg-a" title="в архіві: колишнє подружжя без спільних дітей" role="img" aria-label="в архіві">А</span>`);\n  return b.length ? `<span class="badges">${b.join("")}</span>` : "";')
    r('.bdg-d{margin-left:auto}','.bdg-d{margin-left:auto}\n.badges .bdg.bdg-a{margin-left:3px;background:#8a5a12!important;border-color:#8a5a12!important;color:#fff!important;font-weight:800}\n.mini.arc,.card.arc{border-style:dashed}')
    r('p.placeholder ? "ph-unknown" : "", p.id === meId ? "me" : ""].join(" ");','p.placeholder ? "ph-unknown" : "", p.id === meId ? "me" : "", isArchived(p) ? "arc" : ""].join(" ");')
    r('p.placeholder ? "ph-unknown" : "", opts.ex ? "exc" : ""].join(" ");','p.placeholder ? "ph-unknown" : "", opts.ex ? "exc" : "", isArchived(p) ? "arc" : ""].join(" ");')
    r('const exSp = exSpouses(f).filter(s => !isArchived(s));','const exSp = exSpouses(f);')
    r('const ps = (only ? list().filter(p => only.has(p.id)) : list()).filter(p => !isArchived(p));','const ps = only ? list().filter(p => only.has(p.id)) : list();')
    r('const ok = id => !!people[id] && (!only || only.has(id)) && !isArchived(people[id]);','const ok = id => !!people[id] && (!only || only.has(id));')
    r('const nReal = listV().filter(p => !p.placeholder).length;','const nReal = list().filter(p => !p.placeholder).length;')
    r('function statsHTML() {\n  const L = listV()','function statsHTML() {\n  const L = list()')
    r('function renderHome() {\n  const L = listV()','function renderHome() {\n  const L = list()')
    OA,NA='не з роду, ця людина перейде в архів.','не з роду, ця людина отримає в дереві позначку «А» (архів).'
    assert OA in s; s=s.replace(OA,NA)
    r('    if (p.death || p.deceased) icon("d", n.x + GW - 15, n.y + 15);','    if (p.death || p.deceased) icon("d", n.x + GW - 15, n.y + 15);\n    if (isArchived(p)) { ctx.fillStyle = "#8a5a12"; ctx.beginPath(); ctx.arc(n.x + 15, n.y + 38, 9, 0, 7); ctx.fill(); ctx.fillStyle = "#fff"; ctx.font = `800 11px ${F}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("А", n.x + 15, n.y + 38.5); }')
if 'pr-det' not in s:
    r('<div>${esc(pr.summary || "")}</div>${prWhen(pr)}</div>\n        <div class="actions" style="margin-top:8px"><button class="primary small" data-pr-ok','<div>${esc(pr.summary || "")}</div><div class="pr-det" data-pr-det="${esc(pr.id)}">${window.RV ? `<p class="muted small-t">Завантажую, що саме змінено…</p>` : ""}</div>${prWhen(pr)}</div>\n        <div class="actions" style="margin-top:8px"><button class="primary small" data-pr-ok')
    r('  document.querySelectorAll("[data-pr-ok]").forEach(b => b.onclick = () => acceptProposal(b.dataset.prOk));','  document.querySelectorAll("[data-pr-ok]").forEach(b => b.onclick = () => acceptProposal(b.dataset.prOk));\n  if (window.RV && document.querySelector("[data-pr-det]")) loadPropDet();')
    r('function updateMoreBadge() {','''async function loadPropDet() {
  let L; try { L = await window.RV.api("GET", "/api/helper/props"); } catch { document.querySelectorAll("[data-pr-det]").forEach(e => e.innerHTML = ""); return; }
  for (const el of document.querySelectorAll("[data-pr-det]")) {
    const q = L.find(v => v.id === el.dataset.prDet);
    if (!q) { el.innerHTML = ""; continue; }
    el.innerHTML = q.ch.map(c => `<div class="pd"><div class="pd-h">${c.k === "new" ? "Додати" : c.k === "del" ? "Видалити" : "Змінити"}: <b>${esc(c.name)}</b></div>${c.f.length ? `<table>${c.f.map(f => `<tr><th>${esc(f.l)}</th><td>${f.c || c.k === "new" ? esc(f.b) : `<del>${esc(f.a || "порожньо")}</del><span aria-hidden="true"> → </span><ins>${esc(f.b || "порожньо")}</ins>`}</td></tr>`).join("")}</table>` : ""}${c.more && c.more.length ? `<p class="muted small-t">Також: ${esc(c.more.join(", "))}</p>` : ""}${c.img && c.img.length ? `<div class="pd-img">${c.img.map(a => `<img src="/_blob/${encodeURIComponent(a)}" alt="Нове фото" loading="lazy">`).join("")}</div>` : ""}</div>`).join("") || `<p class="muted small-t">Ці зміни вже є в дереві.</p>`;
    if (q.conf.length) el.insertAdjacentHTML("beforeend", `<p class="small-t" style="color:#b7791f">Частину полів змінили й ви. Після «Прийняти» програма спитає, що лишити.</p>`);
  }
}
function updateMoreBadge() {''')
    r('.bdg-d{margin-left:auto}','.bdg-d{margin-left:auto}\\n.pr-det{margin-top:8px}.pd{border-top:1px solid var(--line);padding:8px 0 4px}.pd-h{margin-bottom:4px}.pd table{border-collapse:collapse;width:100%}.pd th{text-align:left;font-weight:500;color:var(--muted,#777);padding:3px 10px 3px 0;vertical-align:top;white-space:nowrap;width:1%}.pd td{padding:3px 0;overflow-wrap:anywhere}.pd del{opacity:.65}.pd ins{text-decoration:none;font-weight:600}.pd-img{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}.pd-img img{width:72px;height:72px;object-fit:cover;border-radius:8px}\\n@media(max-width:600px){.pd th{white-space:normal;width:35%}}')
if 'askClash' not in s:
    r('async function acceptProposal(id, quiet) {\n  const pr = proposals.find(p => p.id === id); if (!pr) return;','''async function acceptProposal(id, quiet, choice) {
  const pr = proposals.find(p => p.id === id); if (!pr) return;
  if (window.RV) {   // the server merges only what the relative really changed and asks when both sides edited the same field
    let r; try { r = await window.RV.api("POST", "/api/helper/own", { id, act: "ok", choice }); } catch { toast("Не вдалося прийняти зміни."); return false; }
    if (r.conflicts) { if (!quiet) askClash(id, r.conflicts); return false; }
    if (!quiet) { toast(r.ok ? "Зміни прийнято" : r.error || "Не вдалося прийняти зміни."); setTimeout(() => openTools("share"), 350); }
    return !!r.ok;
  }''')
    r('function updateMoreBadge() {','''function askClash(id, L) {
  const b = document.querySelector(`[data-pr-ok="${CSS.escape(id)}"]`), box = b && b.closest(".prop"); if (!box) return;
  const old = box.querySelector(".clash"); if (old) old.remove();
  const d = document.createElement("div"); d.className = "clash";
  d.innerHTML = `<p><b>Це змінили й ви, й родич. Що лишити?</b></p>${L.map((c, i) => `<fieldset><legend>${esc(c.name)}: ${esc(c.l)}</legend>
    <label><input type="radio" name="cl-${esc(id)}-${i}" value="m"> Зараз: ${esc(c.mine || "порожньо")}</label><label><input type="radio" name="cl-${esc(id)}-${i}" value="t"> Пропонують: ${esc(c.theirs || "порожньо")}</label></fieldset>`).join("")}<button class="primary small" disabled>Застосувати</button>`;
  box.append(d); const go = d.querySelector("button"), val = i => (d.querySelector(`[name="cl-${CSS.escape(id)}-${i}"]:checked`) || {}).value;
  d.onchange = () => { go.disabled = !L.every((c, i) => val(i)); };
  go.onclick = () => { go.disabled = true; acceptProposal(id, false, Object.fromEntries(L.map((c, i) => [c.key, val(i)]))); };
  d.scrollIntoView({ block: "nearest" });
}
function updateMoreBadge() {''')
    r('for (const id of ids) await acceptProposal(id, true); toast(`Прийнято пропозицій: ${ids.length}`);','let okN = 0; for (const id of ids) if (await acceptProposal(id, true) !== false) okN++; toast(okN === ids.length ? `Прийнято пропозицій: ${okN}` : `Прийнято: ${okN}. Ще ${ids.length - okN} потребують вашого вибору`); await new Promise(ok => setTimeout(ok, 350));')
    r('try { await db.doc("proposals/" + b.dataset.prNo).delete(); toast("Пропозицію відхилено"); }','try { if (window.RV) { await window.RV.api("POST", "/api/helper/own", { id: b.dataset.prNo, act: "no" }); await new Promise(ok => setTimeout(ok, 350)); } else await db.doc("proposals/" + b.dataset.prNo).delete(); toast("Пропозицію відхилено"); }')
    r('.bdg-d{margin-left:auto}','.bdg-d{margin-left:auto}\n.clash{margin-top:10px;padding:10px 12px;border:1.5px solid #b7791f;border-radius:12px}.clash p{margin:0 0 6px}.clash fieldset{border:0;border-top:1px solid var(--line);margin:0;padding:8px 0}.clash legend{font-weight:600;padding:0}.clash label{display:flex!important;flex-direction:row!important;gap:8px;align-items:flex-start;padding:4px 0;overflow-wrap:anywhere}.clash input{width:auto;flex:none;margin-top:4px}')
if 'helper/copied' not in s:
    A='new Blob([JSON.stringify(data)], { type: "application/json" }));'; assert s.count(A)==1
    s=s.replace(A,A+'\n  if (window.RV) window.RV.api("POST", "/api/helper/copied", {}).catch(() => {});')
p('app/index.html',s)
s=g('app/rv-admin.js')
if 's.manual' not in s:
    r('<p style="margin:0 0 8px">Остання повна копія: ${last}','${s.manual ? `<p style="margin:0 0 8px">Завантажена на пристрій: <span class="rv-ok">${ago(s.manual.at)}</span></p>` : ""}<p style="margin:0 0 8px">Остання повна копія в папку: ${last}')
if 'helper.html' not in s:
    r('" хв"}</p>`;\n    const gb = $("#rvGoBk");','" хв"}</p>${R.user && R.user.site ? `<div class="actions" style="margin-top:8px"><a class="btn" href="/helper.html" target="_blank" rel="noopener">Телефон-помічник</a></div>` : ""}`;\n    const gb = $("#rvGoBk");')
p('app/rv-admin.js',s)
sw=g('app/sw.js'); sw,n=re.subn(r'const V = "rv-[^"]+"',f'const V = "rv-{V}"',sw); assert n==1
if '"/helper.html"' not in sw:
    assert sw.count('"/login.html", "/rv-shim.js"')==1; sw=sw.replace('"/login.html", "/rv-shim.js"','"/login.html", "/helper.html", "/rv-shim.js"')
p('app/sw.js',sw); p('app/version.json',json.dumps({'v':V}))
p('helper.js',open(H+'/helper.js').read()); p('app/helper.html',open(H+'/helper.html').read())
p('app/helper.webmanifest',open(H+'/helper.webmanifest').read())
p('app/vendor/qrcode.js',open(H+'/qrcode.js').read())
pkg['v']=V
json.dump(pkg,open(R+'/update.json','w'),separators=(',',':')); json.dump({'v':V},open(R+'/version.json','w'))
print('ok',V,len(F))
