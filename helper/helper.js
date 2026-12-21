"use strict";
/* Помічник адміністратора: екран на окремому телефоні, сповіщення про виправлення, видалення
   й нові реєстрації, рішення щодо пропозицій кнопками в Telegram і на телефоні.
   Телефон має власний ключ: бачить запити й вирішує їх, але не має входу адміністратора. */
const crypto = require("crypto");
const sha = t => crypto.createHash("sha256").update(t).digest("hex");
const ua = l => l === "godparents" ? "хрещені батьки" : l;
const okId = s => /^[A-Za-z0-9_-]{1,80}$/.test(s || "");

module.exports = function (x) {
  const codes = new Map(); let wrong = 0, quiet = false;
  const cfg = () => x.config(), devs = () => (cfg().helpers = cfg().helpers || []);
  const user = id => x.users().find(u => u.id === id);
  const uname = id => (user(id) || {}).name || "Хтось із рідних";
  const nm = p => p ? (p.placeholder ? "Невідома особа" : x.pName(p)) : "?";
  const trees = () => Object.keys(cfg().trees).filter(t => !cfg().trees[t].mergedInto);

  /* ---------- пропозиції ---------- */
  // відбиток вмісту: рішення діє лише на те, що адміністратор справді бачив
  const mark = pr => sha(JSON.stringify([pr.summary, pr.people, pr.removed])).slice(0, 8);
  function decide(tid, id, act, actor, hash) {
    const cs = x.C(tid), pr = Object.prototype.hasOwnProperty.call(cs.proposals, id) ? cs.proposals[id] : null;
    if (!pr) return { gone: true, error: "Цю пропозицію вже вирішено." };
    if (hash !== mark(pr)) return { error: "Родич змінив пропозицію. Перегляньте її ще раз." };
    if (act === "hold") {
      const d = { ...pr, hold: !pr.hold }; cs.proposals[id] = d; x.broadcast({ c: "proposals", id, data: d }, tid); x.touch("proposals", tid);
      return { ok: true, hold: d.hold };
    }
    if (act !== "ok" && act !== "no") return { error: "bad" };
    if (act === "ok") {
      for (const rid of pr.removed || []) {
        const b = cs.people[rid]; if (!b) continue;
        delete cs.people[rid]; x.broadcast({ c: "people", id: rid, data: null }, tid); x.record(actor, "people", rid, b, null, undefined, tid);
      }
      for (const p of pr.people || []) {
        const { id: pid, ...body } = p || {}; if (!okId(pid)) continue;
        body.upd = Date.now(); body.updBy = pr.by || "";
        const b = cs.people[pid] || null; cs.people[pid] = body;
        x.broadcast({ c: "people", id: pid, data: body }, tid); x.record(actor, "people", pid, b, body, undefined, tid);
      }
      x.touch("people", tid);
    }
    delete cs.proposals[id]; x.broadcast({ c: "proposals", id, data: null }, tid); x.touch("proposals", tid);
    x.log(`Пропозицію від «${uname(pr.by)}» ${act === "ok" ? "прийнято" : "відхилено"} (${actor.name}): ${pr.summary || ""}`);
    return { ok: true };
  }
  const SHOW = ["surname", "name", "patronymic", "maiden", "birth", "birthPlace", "death", "deathPlace", "residence", "occupation", "fatherId", "motherId", "bio"];
  function details(cs, pr) {
    const val = (k, v) => k === "fatherId" || k === "motherId" ? (v ? nm(cs.people[v] || (pr.people || []).find(p => p.id === v)) : "") : typeof v === "string" ? v.slice(0, 160) : "";
    const out = (pr.removed || []).map(id => cs.people[id]).filter(Boolean).map(p => ({ k: "del", name: nm(p), f: [] }));
    for (const p of pr.people || []) {
      if (!p || p.placeholder) continue;
      const own = Object.prototype.hasOwnProperty.call(cs.people, p.id) ? cs.people[p.id] : null, { id, ...body } = p;
      const labels = own ? x.changed(own, body) : [];
      if (own && !labels.length) continue;
      const f = SHOW.filter(k => val(k, own && own[k]) !== val(k, p[k])).map(k => ({ l: x.FIELD[k] || k, a: val(k, own && own[k]), b: val(k, p[k]) }));
      out.push({ k: own ? "edit" : "new", name: nm(p), f, more: labels.filter(l => !f.some(q => q.l === l)) });
    }
    return out.slice(0, 12);
  }
  function pending(tid) {
    const cs = x.C(tid), H = x.propHours();
    return Object.entries(cs.proposals).filter(([, p]) => p).map(([id, p]) => ({
      id, hash: mark(p), who: uname(p.by), at: p.at || 0, sum: String(p.summary || "Зміни в картках").slice(0, 300), hold: !!p.hold,
      auto: H && !p.hold && p.at >= (cfg().propAutoSince || 0) ? p.at + H * 36e5 : 0, ch: details(cs, p)
    })).sort((a, b) => a.at - b.at);
  }

  /* ---------- повідомлення лише адміністратору сайту ---------- */
  function note(tid, title, text, by, url) {
    const to = u => !!u && !u.blocked && u.id !== by && x.isSite(u) && x.treeOf(u) === tid;
    x.tgNotify(to, `${title.i} <b>${x.tgEsc(title.t)}</b>\n${x.tgEsc(text)}`);
    x.pushTo(r => to(user(r.uid)) && (r.prefs || {}).props !== false, { title: title.t, body: text.slice(0, 220), url: url || "/#tools-log", tag: "adm" }).catch(() => {});
  }
  let q = [], qT = null;
  const NEWS = ["історії", "фото й документи", "фото"];
  function onRecord(u, c, id, before, after, act, f, tid, label) {
    if (quiet || !u || x.isSite(u) || (act !== "update" && act !== "delete" && act !== "create")) return;
    let e = { by: u.id, tid, act, label };
    if (act === "update") {
      const cut = k => ((before || {})[k] || []).length > ((after || {})[k] || []).length;
      e.f = [...new Set(f)].filter(l => !NEWS.includes(l)); if (cut("album")) e.f.push("прибрано фото"); if (cut("stories")) e.f.push("прибрано історію");
      if (!e.f.length) return;
      e.link = e.f.every(l => ["батько", "мати", "подружжя", "шлюби"].includes(l));
    }
    q.push(e); if (!qT) qT = setTimeout(flush, +process.env.RV_NOTE_MS || 6e4);
  }
  function flush() {
    qT = null; const all = q; q = []; const g = {};
    all.forEach(e => (g[e.tid + ":" + e.by] = g[e.tid + ":" + e.by] || []).push(e));
    for (const L of Object.values(g)) {
      const made = L.some(e => e.act === "create"), m = new Map();
      for (const e of L) {
        if (e.act === "create" || (made && e.link)) continue;   // про нових людей уже є «Новини роду»
        const k = e.act + e.label, o = m.get(k); if (o) o.f = [...new Set([...(o.f || []), ...(e.f || [])])]; else m.set(k, { ...e });
      }
      const T = [...m.values()].map(e => e.act === "delete" ? `видалено: ${e.label}` : `виправлено ${e.label} (${e.f.slice(0, 4).map(ua).join(", ")}${e.f.length > 4 ? "…" : ""})`);
      if (!T.length) continue;
      note(L[0].tid, { i: L.some(e => e.act === "delete") ? "🗑" : "✏️", t: "Зміни в дереві" }, `${uname(L[0].by)}: ${T.slice(0, 6).join("; ")}${T.length > 6 ? ` та ще ${T.length - 6}` : ""}`, L[0].by);
    }
  }
  const onRegister = u => note(x.treeOf(u), { i: "👋", t: "Новий учасник" }, `${u.name} (${u.login}) зареєструвався(лася) за запрошенням.`, u.id, "/#tools-share");
  function autoRun(fn) {   // автоприйняття: одне коротке повідомлення замість списку правок
    const before = {}; for (const t of trees()) before[t] = Object.entries(x.C(t).proposals).filter(([, p]) => p);
    quiet = true; let n; try { n = fn(); } finally { quiet = false; }
    for (const [t, L] of Object.entries(before)) {
      const D = L.filter(([id]) => !x.C(t).proposals[id]);
      if (D.length) note(t, { i: "⏱", t: "Застосовано автоматично" }, D.slice(0, 5).map(([, p]) => `${uname(p.by)}: ${p.summary || "зміни в картках"}`).join("; "), "");
    }
    return n;
  }

  /* ---------- Telegram: пропозиція з кнопками ---------- */
  const may = (u, tid) => !!u && !u.blocked && u.role === "admin" && x.treeOf(u) === tid;
  function onProps(items, by, who) {
    const tid = x.treeOf(user(by)), cs = x.C(tid), H = x.propHours(), c = x.tgCfg(); if (!c.on || !c.token) return;
    for (const pid of [...new Set(items.map(i => i.pid))].slice(0, 10)) {
      const pr = cs.proposals[pid]; if (!pr) continue;
      const ch = details(cs, pr).slice(0, 6).map(d => `• ${d.k === "new" ? "додати" : d.k === "del" ? "видалити" : "змінити"} <b>${x.tgEsc(d.name)}</b>${d.f.length ? ": " + x.tgEsc(d.f.slice(0, 4).map(f => d.k === "new" ? `${f.l} ${f.b}` : `${f.l} «${f.a || "—"}» → «${f.b || "—"}»`).join("; ").slice(0, 350)) : ""}`).join("\n");
      const text = `📝 <b>Нова пропозиція</b> від ${x.tgEsc(who)}\n${x.tgEsc(String(pr.summary || "").slice(0, 300))}${ch ? "\n" + ch : ""}${H ? `\n\nБез відповіді застосується сама через ${H} год.` : ""}`;
      const d = a => `a:${a}:${mark(pr)}:${tid}:${pid}`;
      const kb = Buffer.byteLength(d("h")) <= 64 ? { reply_markup: { inline_keyboard: [[{ text: "✅ Прийняти", callback_data: d("o") }, { text: "❌ Відхилити", callback_data: d("n") }]] } } : {};
      for (const [chat, l] of Object.entries(c.chats || {})) if (l.uid !== by && may(user(l.uid), tid)) x.tgSend(chat, text, kb);
    }
  }
  function callback(chat, cq) {
    const m = /^a:([on]):([0-9a-f]{8}):([a-z0-9_-]{2,40}):([A-Za-z0-9_-]{1,80})$/.exec(cq.data || ""); if (!m) return false;
    const l = (x.tgCfg().chats || {})[chat], u = l && user(l.uid);
    if (!may(u, m[3])) { x.tgSend(chat, "Вирішувати пропозиції може лише адміністратор."); return true; }
    const r = decide(m[3], m[4], m[1] === "o" ? "ok" : "no", u, m[2]);
    if (r.ok || r.gone) x.tgCall("editMessageReplyMarkup", { chat_id: chat, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
    x.tgSend(chat, r.ok ? (m[1] === "o" ? "✅ Прийнято, зміни вже в дереві." : "❌ Відхилено, дерево не змінилося.") : x.tgEsc(r.error));
    return true;
  }

  /* ---------- телефон-помічник ---------- */
  function device(req) {
    const k = String(req.headers["x-helper"] || ""); if (!/^[a-f0-9]{64}$/.test(k)) return null;
    const h = sha(k), d = devs().find(v => v.hash === h), u = d && user(d.uid);
    if (!u || u.blocked || !x.isSite(u)) return null;
    if (Date.now() - (d.seen || 0) > 36e5) { d.seen = Date.now(); x.saveConfig(); }
    return { d, u, tid: x.treeOf(u) };
  }
  const body = async req => { const b = JSON.parse(await x.readBody(req, 2e4)); return b && typeof b === "object" ? b : {}; };
  async function api(req, res, p, ip, u) {
    const S = (c, b) => x.send(res, c, b), post = req.method === "POST";
    if (p === "/api/helper/pair" && post) {
      if (x.throttled(ip) || wrong >= 30) return S(429, { error: "Забагато спроб. Зачекайте 15 хвилин і візьміть новий код." });
      const b = await body(req), c = codes.get(String(b.code || "").replace(/\D/g, "")), o = c && c.exp > Date.now() && user(c.uid);
      if (!o || o.blocked || !x.isSite(o)) { x.failTry(ip); if (++wrong >= 30) codes.clear(); return S(403, { error: "Код неправильний або вже не діє." }); }
      codes.clear(); wrong = 0;
      const key = crypto.randomBytes(32).toString("hex");
      devs().push({ id: crypto.randomBytes(6).toString("hex"), hash: sha(key), uid: o.id, at: Date.now(), seen: Date.now(), name: String(b.name || "Телефон").slice(0, 40) }); x.saveConfig();
      x.log("Підключено телефон-помічник адміністратора"); return S(200, { key });
    }
    if (/^\/api\/helper\/(code|devices|device\/[a-f0-9]{12})$/.test(p)) {
      if (!x.isSite(u)) return S(u ? 403 : 401, { error: "Лише для адміністратора сайту." });
      if (p.endsWith("/code") && post) {
        const code = String(crypto.randomInt(1e7, 1e8)); codes.clear(); wrong = 0; codes.set(code, { uid: u.id, exp: Date.now() + 6e5 }); return S(200, { code });
      }
      if (req.method === "DELETE") {
        const id = p.split("/").pop(); cfg().helpers = devs().filter(d => d.id !== id); x.saveConfig();
        x.setPush(x.pushSubs().filter(r => r.helper !== id)); return S(200, { ok: true });
      }
      if (p.endsWith("/devices") && req.method === "GET") return S(200, devs().map(({ id, at, seen, name }) => ({ id, at, seen, name })));
      return S(404, {});
    }
    const D = device(req); if (!D) return S(401, { error: "helper" });
    if (p === "/api/helper/data" && req.method === "GET") {
      const week = Date.now() - 7 * 864e5, c = cfg(), cs = x.C(D.tid), last = [c.lastFull, c.mail && c.mail.last].filter(Boolean).map(v => v.at || 0).sort((a, b) => b - a)[0] || 0;
      const reg = x.users().filter(v => !x.isSite(v) && x.treeOf(v) === D.tid && v.created > week).map(v => ({ at: v.created, who: v.name, act: "join", label: "", f: [] }));
      return S(200, {
        now: Date.now(), tree: x.treeName(D.tid), people: Object.values(cs.people).filter(v => v && !v.placeholder).length, users: x.users().filter(v => x.treeOf(v) === D.tid).length,
        version: x.VERSION, latest: x.latest(), backup: last, backupBad: !!(c.backupCheck && c.backupCheck.ok === false), pending: pending(D.tid),
        recent: x.audit().filter(a => (a.tree || "main") === D.tid && a.at > week).slice(-25).map(a => ({ at: a.at, who: uname(a.uid), act: a.act, label: a.label, f: (a.f || []).slice(0, 5).map(ua) })).concat(reg).sort((a, b) => b.at - a.at).slice(0, 20),
        push: x.pushSubs().some(r => r.helper === D.d.id)
      });
    }
    if (p === "/api/helper/pushkey" && req.method === "GET") return S(200, { key: cfg().vapid.pub });
    if (p === "/api/helper/decide" && post) {
      const b = await body(req), id = String(b.id || ""); if (!okId(id)) return S(400, { error: "bad" });
      const r = decide(D.tid, id, String(b.act), D.u, String(b.hash)); return S(r.ok ? 200 : 409, r);
    }
    if (p === "/api/helper/push" && post) {
      const s = (await body(req)).sub || {}, k = s.keys || {};
      if (!/^https:\/\//.test(s.endpoint || "") && !process.env.RV_TEST || !k.p256dh || !k.auth) return S(400, { error: "bad" });
      const rec = { uid: D.u.id, helper: D.d.id, sub: { endpoint: String(s.endpoint), keys: { p256dh: String(k.p256dh), auth: String(k.auth) } }, prefs: { dates: true, news: true, props: true }, at: Date.now(), ua: "helper" };
      x.setPush(x.pushSubs().filter(r => r.sub.endpoint !== rec.sub.endpoint && r.helper !== D.d.id).concat(rec));
      const st = await x.sendPush(rec, { title: "Помічник адміністратора", body: "Сповіщення на цьому телефоні працюють.", url: "/helper.html", tag: "test" });
      return S(st >= 200 && st < 300 ? 200 : 502, st >= 200 && st < 300 ? { ok: true } : { error: "Служба сповіщень не відповіла (" + st + ")." });
    }
    return S(404, {});
  }
  return { api, onRecord, onRegister, onProps, callback, autoRun };
};
