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
  helper = require("./helper.js")({ config: () => config, users: () => users, audit: () => audit, pushSubs: () => pushSubs, setPush: (v) => { pushSubs = v; savePush(); }, C, isSite, treeOf, treeName, touch, broadcast, record, changed, FIELD, log, send, readBody, throttled, failTry, saveConfig, propHours, pName, sendPush, pushTo, tgNotify, tgSend, tgCall, tgCfg, tgEsc, VERSION, latest: () => updateState.latest > VERSION ? updateState.latest : "" });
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
  return helper ? helper.autoRun(autoPropsRun) : autoPropsRun();
}
function autoPropsRun() {''')
    r('if (!pushSubs.length || !after) return;','if (!after) return;')
    r('kind: "prop", t: after.summary','kind: "prop", pid: id, t: after.summary')
    r('props.length && tgNotify((x) => x.id !== by && x.role === "admin" && sameT(x), `','props.length && helper && helperTry((h) => h.onProps(props, by, who2)), props.length && !helper && tgNotify((x) => x.id !== by && x.role === "admin" && sameT(x), `')
    r('saveHist()), !after)) {','saveHist()), helperTry((h) => h.onRecord(u, c, id, before, after, act, f, tid, label)), !after)) {')
    r('inv.own && notifySite(','!inv.own && helperTry((h) => h.onRegister(nu)), inv.own && notifySite(')
    r('sendPush(r, msg)))','sendPush(r, r.helper ? { ...msg, url: "/helper.html" } : msg)))')
    r('    if (!p.startsWith("/api/") && !p.startsWith("/_blob/")) {','    if (p.startsWith("/api/helper/") && helper) return await helper.api(req, res, p, ip, u);\n    if (!p.startsWith("/api/") && !p.startsWith("/_blob/")) {')
    i=s.index('if (tgCall("answerCallbackQuery"'); a='if (!c.chats[chat2]) return;'
    j=s.find('!c.chats[chat2]) return;',i); assert 0<j-i<200
    j+=len('!c.chats[chat2]) return;'); s=s[:j]+'\n    if (/^a:/.test(q.data || "")) return void helperTry((h) => h.callback(chat2, q));'+s[j:]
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
p('app/index.html',s)
s=g('app/rv-admin.js')
if 'helper.html' not in s:
    r('" хв"}</p>`;\n    const gb = $("#rvGoBk");','" хв"}</p>${R.user && R.user.site ? `<div class="actions" style="margin-top:8px"><a class="btn" href="/helper.html" target="_blank" rel="noopener">Телефон-помічник</a></div>` : ""}`;\n    const gb = $("#rvGoBk");')
p('app/rv-admin.js',s)
sw=g('app/sw.js'); sw,n=re.subn(r'const V = "rv-[^"]+"',f'const V = "rv-{V}"',sw); assert n==1
if '"/helper.html"' not in sw:
    assert sw.count('"/login.html", "/rv-shim.js"')==1; sw=sw.replace('"/login.html", "/rv-shim.js"','"/login.html", "/helper.html", "/rv-shim.js"')
p('app/sw.js',sw); p('app/version.json',json.dumps({'v':V}))
p('helper.js',open(H+'/helper.js').read()); p('app/helper.html',open(H+'/helper.html').read())
p('app/vendor/qrcode.js',open(H+'/qrcode.js').read())
pkg['v']=V
json.dump(pkg,open(R+'/update.json','w'),separators=(',',':')); json.dump({'v':V},open(R+'/version.json','w'))
print('ok',V,len(F))
