"use strict";
/* Помічник адміністратора: екран на окремому телефоні, сповіщення про виправлення, видалення
   й нові реєстрації, рішення щодо пропозицій кнопками в Telegram і на телефоні.
   Телефон має власний ключ: бачить запити й вирішує їх, але не має входу адміністратора. */
const crypto = require("crypto"), fs = require("fs"), path = require("path"), os = require("os"), { execFile } = require("child_process");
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
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
  const S = v => JSON.stringify(v ?? ""), eq = (a, b) => S(a) === S(b);
  const SKIP = ["id", "upd", "updBy"], CONFLICT = Symbol("conflict");
  const keysOf = (...o) => [...new Set(o.flatMap(q => Object.keys(q || {})))].filter(k => !SKIP.includes(k));
  const plain = v => !!v && typeof v === "object" && !Array.isArray(v);
  /* тристороннє злиття: b — картка, яку бачив родич, c — картка зараз, p — пропозиція */
  function merge3(b, c, p) {
    if (eq(p, b) || eq(c, p)) return c;
    if (eq(c, b)) return p;
    const none = v => v === undefined || v === null || v === "";
    if ([b, c, p].every(v => none(v) || Array.isArray(v))) {
      const B = (b || []).map(S), C = (c || []).map(S), Q = (p || []).map(S), gone = B.filter(q => !Q.includes(q));
      if (gone.some(q => !C.includes(q))) return CONFLICT;
      return (c || []).filter(q => !gone.includes(S(q))).concat((p || []).filter(q => !B.includes(S(q)) && !C.includes(S(q))));
    }
    if ([b, c, p].every(v => none(v) || plain(v))) {
      const out = {};
      for (const k of new Set([b, c, p].flatMap(q => Object.keys(q || {})))) { const v = merge3((b || {})[k], (c || {})[k], (p || {})[k]); if (v === CONFLICT) return v; if (v !== undefined) out[k] = v; }
      return out;
    }
    return CONFLICT;
  }
  // яку саме версію картки бачив родич і що з нею сталося потім
  function versions(pid, p, cur, at) {
    const H = (x.hist()[pid] || []).filter(v => v && v.data), all = H.map(v => v.data).concat(cur ? [cur] : []);
    let i = -1;
    if (p && p.upd) {
      i = all.findIndex(v => v.upd === p.upd);
      // збереження без змін оновлює лише час: тоді вміст той самий, що в найближчій новішій версії
      if (i < 0) { i = all.findIndex(v => v.upd > p.upd); if (i === 0 && H.length >= 20) i = -1; }
    }
    else if (p) i = all.map(v => !v.upd).indexOf(true);   // картку ще не редагували, коли її бачив родич
    else { const k = H.findIndex(v => v.at > at); i = k >= 0 ? k : cur ? all.length - 1 : -1; }
    return i < 0 ? null : all.slice(i);
  }
  // хто останній змінив поле після версії, яку бачив родич
  function setter(V, k) { for (let i = V.length - 1; i > 0; i--) if (!eq(V[i][k], V[i - 1][k])) return V[i].updBy || ""; return ""; }
  const pick = (choice, key) => typeof choice === "string" ? choice : has(choice, key) ? choice[key] : "";
  function plan(cs, pr, choice) {
    const ops = [], conf = [];
    for (const rid of pr.removed || []) {
      const cur = has(cs.people, rid) ? cs.people[rid] : null; if (!cur) continue;
      const V = versions(rid, null, cur, pr.at || 0), dirty = !V || keysOf(V[0], cur).some(k => !eq(V[0][k], cur[k]) && setter(V, k) !== pr.by);
      const key = rid + ".#del", c = pick(choice, key);
      if (dirty && !c) conf.push({ key, name: nm(cur), l: "видалення", mine: "картку змінено, лишити її", theirs: "видалити" });
      if (dirty && c === "m") return { ops: [], conf, reject: true };
      ops.push({ k: "del", id: rid, cur });
    }
    for (const p of pr.people || []) {
      if (!p || !okId(p.id)) continue;
      const { id, ...body } = p, cur = has(cs.people, id) ? cs.people[id] : null;
      if (!cur) {
        if (p.upd || (x.hist()[id] || []).length) {   // картку вже видалили
          const key = id + ".#gone", c = pick(choice, key);
          if (!c) { conf.push({ key, name: nm(p), l: "картку вже видалено", mine: "не повертати", theirs: "повернути з правками" }); continue; }
          if (c === "m") continue;
        }
        ops.push({ k: "new", id, cur: null, next: body }); continue;
      }
      const V = versions(id, p, cur, pr.at || 0), next = { ...cur };
      for (const k of keysOf(cur, body, V && V[0])) {
        let v = V ? merge3(V[0][k], cur[k], body[k]) : eq(cur[k], body[k]) ? cur[k] : CONFLICT;
        if (v === CONFLICT) {
          const key = id + "." + k; let c = pick(choice, key);
          if (!c && V && pr.by && setter(V, k) === pr.by) c = "t";   // родич уточнив власну попередню правку
          if (!c) { const t = q => k === "fatherId" || k === "motherId" ? (q ? nm(cs.people[q]) : "") : typeof q === "string" ? q.slice(0, 300) : q === undefined || q === null ? "" : "інший вміст"; conf.push({ key, name: nm(cur), l: ua(x.FIELD[k] || k), mine: t(cur[k]), theirs: t(body[k]) }); }
          v = c === "t" ? body[k] : cur[k];
        }
        if (v === undefined) delete next[k]; else next[k] = v;
      }
      if (keysOf(cur, next).some(k => !eq(cur[k], next[k]))) ops.push({ k: "edit", id, cur, next });
    }
    return { ops, conf };
  }
  function keepDecided(tid, id, pr, act, actor) {   // відхилене теж не зникає безслідно
    try {
      const f = path.join(x.DATA, "decided.json"), L = x.readJSON(f, []), e = { at: Date.now(), tid, id, act, by: actor.id, pr };
      if (JSON.stringify(e).length < 4e5) { L.push(e); x.writeJSON(f, L.slice(-100)); }
    } catch (e) { x.log("Помічник: " + e.message); }
  }
  function decide(tid, id, act, actor, hash, choice) {
    const cs = x.C(tid), pr = has(cs.proposals, id) ? cs.proposals[id] : null;
    if (!pr) return { gone: true, error: "Цю пропозицію вже вирішено." };
    if (hash !== null && hash !== mark(pr)) return { error: "Родич змінив пропозицію. Перегляньте її ще раз." };
    if (act === "hold") {
      const d = { ...pr, hold: !pr.hold }; cs.proposals[id] = d; x.broadcast({ c: "proposals", id, data: d }, tid); x.touch("proposals", tid);
      return { ok: true, hold: d.hold };
    }
    if (act !== "ok" && act !== "no") return { error: "bad" };
    if (act === "ok") {
      const P = plan(cs, pr, choice);
      if (P.conf.length) return { conflicts: P.conf, error: "Це поле тим часом змінили й ви. Оберіть, що лишити." };
      if (P.reject) act = "no";
      for (const o of P.ops) {
        if (o.k === "del") { delete cs.people[o.id]; x.broadcast({ c: "people", id: o.id, data: null }, tid); x.record(actor, "people", o.id, o.cur, null, undefined, tid); continue; }
        const next = { ...o.next, upd: Date.now(), updBy: pr.by || "" };
        cs.people[o.id] = next; x.broadcast({ c: "people", id: o.id, data: next }, tid); x.record(actor, "people", o.id, o.cur, next, undefined, tid);
      }
      if (P.ops.length) x.touch("people", tid);
    }
    keepDecided(tid, id, pr, act, actor);
    delete cs.proposals[id]; x.broadcast({ c: "proposals", id, data: null }, tid); x.touch("proposals", tid);
    x.log(`Пропозицію від «${uname(pr.by)}» ${act === "ok" ? "прийнято" : "відхилено"} (${actor.name || "автоматично"}): ${pr.summary || ""}`);
    return { ok: true, act };
  }
  const SHOW = ["surname", "name", "patronymic", "maiden", "birth", "birthPlace", "death", "deathPlace", "residence", "occupation", "fatherId", "motherId", "bio"];
  function details(cs, pr, P, long) {
    const cut = long ? 1500 : 160;
    const val = (k, v) => k === "fatherId" || k === "motherId" ? (v ? nm(cs.people[v] || (pr.people || []).find(p => p.id === v)) : "") : typeof v === "string" ? v.slice(0, cut) : "";
    const ids = (L, k) => (L || []).map(q => q && (q[k] || q.id)).filter(Boolean);
    return (P || plan(cs, pr)).ops.filter(o => !(o.next || o.cur).placeholder).map(o => {
      if (o.k === "del") return { k: "del", name: nm(o.cur), f: [], img: [] };
      const a = o.cur || {}, n = o.next, labels = o.cur ? x.changed(a, n).map(ua) : [];
      const f = SHOW.filter(k => val(k, a[k]) !== val(k, n[k])).map(k => ({ l: x.FIELD[k] || k, a: val(k, a[k]), b: val(k, n[k]) }));
      const cnt = (k, l, key) => { const A = ids(a[k], key), B = ids(n[k], key), add = B.filter(q => !A.includes(q)).length, rm = A.filter(q => !B.includes(q)).length;
        if (add || rm) f.push({ l, a: "", b: [add && `додано ${add}`, rm && `прибрано ${rm}`].filter(Boolean).join(", "), c: 1 }); };
      cnt("album", "фото й документи", "aid"); cnt("stories", "історії", "id"); cnt("spouseIds", "подружжя");
      if ((a.photoId || "") !== (n.photoId || "") || (a.photoData || "") !== (n.photoData || "")) f.push({ l: "головне фото", a: "", b: n.photoId || n.photoData ? "нове фото" : "прибрано", c: 1 });
      const A = ids(a.album, "aid"), img = [n.photoId !== a.photoId && n.photoId, ...(n.album || []).filter(q => q && q.kind === "photo" && q.aid && !A.includes(q.aid)).map(q => q.aid)].filter(q => okId(q)).slice(0, 6);
      const done = new Set(f.map(q => q.l)), skip = ["фото", "фото й документи", "історії", "подружжя"];
      return { k: o.k, name: nm(n), f, img, more: labels.filter(l => !done.has(l) && !skip.includes(l)) };
    }).slice(0, 12);
  }
  function pending(tid) {
    const cs = x.C(tid), H = x.propHours();
    return Object.entries(cs.proposals).filter(([, p]) => p).map(([id, p]) => {
      const P = plan(cs, p);
      return { id, hash: mark(p), who: uname(p.by), at: p.at || 0, sum: String(p.summary || "Зміни в картках").slice(0, 300), hold: !!p.hold,
        auto: H && !p.hold && !P.conf.length && p.at >= (cfg().propAutoSince || 0) ? p.at + H * 36e5 : 0, ch: details(cs, p, P), conf: P.conf };
    }).sort((a, b) => a.at - b.at);
  }

  /* ---------- повідомлення лише адміністратору сайту ---------- */
  function note(tid, title, text, by, url, tg) {
    const to = u => !!u && !u.blocked && u.id !== by && x.isSite(u) && x.treeOf(u) === tid;
    if (tg !== false) x.tgNotify(to, `${title.i} <b>${x.tgEsc(title.t)}</b>\n${x.tgEsc(text)}`);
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
  const onRegister = u => (bump(), note(x.treeOf(u), { i: "👋", t: "Новий учасник" }, `${u.name} (${u.login}) зареєструвався(лася) за запрошенням.`, u.id, "/#tools-share"));
  function autoRun() {   // автоприйняття: безпечне злиття, а розбіжності чекають на адміністратора
    const H = x.propHours(); if (!H) return 0;
    const lim = Date.now() - H * 36e5; let n = 0;
    for (const t of trees()) {
      const cs = x.C(t), done = [];
      for (const [id, pr] of Object.entries(cs.proposals)) {
        if (!pr || pr.hold || !pr.at || pr.at > lim || pr.at < (cfg().propAutoSince || 0)) continue;
        quiet = true; let r;
        try { r = decide(t, id, "ok", user(pr.by) || { id: pr.by || "", name: "" }, null); } finally { quiet = false; }
        if (r.ok) { n++; done.push(pr); }
        else if (r.conflicts) {
          const d = { ...pr, hold: true }; cs.proposals[id] = d; x.broadcast({ c: "proposals", id, data: d }, t); x.touch("proposals", t);
          note(t, { i: "⚖️", t: "Потрібне ваше рішення" }, `${uname(pr.by)} і ви змінили те саме: ${r.conflicts.map(c => `${c.name}, ${c.l}`).slice(0, 4).join("; ")}. Без вас нічого не застосується.`, pr.by, "/#tools-share", false);
          askTg(t, id, d, r.conflicts);
        }
      }
      if (done.length) note(t, { i: "⏱", t: "Застосовано автоматично" }, done.slice(0, 5).map(p => `${uname(p.by)}: ${p.summary || "зміни в картках"}`).join("; "), "");
    }
    return n;
  }

  /* ---------- Telegram: пропозиція з кнопками ---------- */
  const may = (u, tid) => !!u && !u.blocked && u.role === "admin" && x.treeOf(u) === tid;
  const cbd = (a, pr, tid, pid) => `a:${a}:${mark(pr)}:${tid}:${pid}`;
  const clashText = L => L.slice(0, 6).map(c => `• <b>${x.tgEsc(c.name)}</b>, ${x.tgEsc(c.l)}\nзараз: ${x.tgEsc(String(c.mine).slice(0, 120) || "порожньо")}\nпропонують: ${x.tgEsc(String(c.theirs).slice(0, 120) || "порожньо")}`).join("\n");
  function askTg(tid, pid, pr, L, only) {
    const c = x.tgCfg(); if (!c.on || !c.token) return;
    const d = a => cbd(a, pr, tid, pid), kb = Buffer.byteLength(d("m")) <= 64 ? { reply_markup: { inline_keyboard: [[{ text: "Лишити як є", callback_data: d("m") }, { text: "Взяти запропоноване", callback_data: d("t") }], [{ text: "❌ Відхилити все", callback_data: d("n") }]] } } : {};
    for (const [chat, l] of Object.entries(c.chats || {})) if ((!only || only === chat) && l.uid !== pr.by && may(user(l.uid), tid)) x.tgSend(chat, `⚖️ <b>Те саме поле змінили двоє</b>\n${x.tgEsc(uname(pr.by))}: ${x.tgEsc(String(pr.summary || "").slice(0, 200))}\n${clashText(L)}\n\nРешта змін із пропозиції застосується в обох випадках.`, kb);
  }
  function propMsg(tid, pid, pr) {
    const cs = x.C(tid), H = x.propHours(), P = plan(cs, pr), D = details(cs, pr, P);
    const ch = D.slice(0, 8).map(d => `\n${d.k === "new" ? "➕ Додати" : d.k === "del" ? "🗑 Видалити" : "✏️ Змінити"}: <b>${x.tgEsc(d.name)}</b>` +
      d.f.slice(0, 10).map(f => `\n   • ${x.tgEsc(f.l)}: ${f.c || d.k === "new" ? x.tgEsc(String(f.b).slice(0, 300)) : `<s>${x.tgEsc(String(f.a || "порожньо").slice(0, 150))}</s> → ${x.tgEsc(String(f.b || "порожньо").slice(0, 300))}`}`).join("") +
      (d.more && d.more.length ? `\n   • також: ${x.tgEsc(d.more.join(", "))}` : "")).join("") || "\nЗміни вже є в дереві, приймати нічого не треба.";
    const when = pr.hold ? "\n\n⏸ Затримано: без тебе не застосується." : H && !P.conf.length ? `\n\n⏳ Без відповіді застосується сама ${new Date((pr.at || 0) + H * 36e5).toLocaleString("uk-UA", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Kyiv" })}.` : "";
    const text = `📝 <b>Пропозиція від ${x.tgEsc(uname(pr.by))}</b>${pr.summary ? `\n<i>${x.tgEsc(String(pr.summary).slice(0, 200))}</i>` : ""}\n${ch}${P.conf.length ? "\n\n⚖️ Частину цих полів змінили й ви. Після «Прийняти» бот спитає, що лишити." : ""}${when}`.slice(0, 4000);
    const d = a => cbd(a, pr, tid, pid), row = [{ text: "✅ Прийняти", callback_data: d("o") }, { text: "❌ Відхилити", callback_data: d("n") }];
    const kb = Buffer.byteLength(d("h")) <= 64 ? { reply_markup: { inline_keyboard: H ? [row, [{ text: pr.hold ? "▶️ Зняти затримку" : "⏸ Затримати", callback_data: d("h") }]] : [row] } } : {};
    return [text, kb];
  }
  function onProps(items, by, who) {
    const tid = x.treeOf(user(by)), cs = x.C(tid), c = x.tgCfg(); if (!c.on || !c.token) return;
    for (const pid of [...new Set(items.map(i => i.pid))].slice(0, 10)) {
      const pr = cs.proposals[pid]; if (!pr) continue;
      const [text, kb] = propMsg(tid, pid, pr);
      for (const [chat, l] of Object.entries(c.chats || {})) if (l.uid !== by && may(user(l.uid), tid)) x.tgSend(chat, text, kb);
    }
  }
  function listTg(chat, u) {
    const tid = x.treeOf(u); if (!may(u, tid)) return x.tgSend(chat, "Пропозиції бачить і вирішує лише адміністратор.");
    const L = Object.entries(x.C(tid).proposals).filter(([, p]) => p).sort((a, b) => (a[1].at || 0) - (b[1].at || 0));
    if (!L.length) return x.tgSend(chat, "✅ Нових пропозицій від рідних немає.");
    x.tgSend(chat, `Чекають рішення: ${L.length}${L.length > 10 ? ". Показую перші 10" : ""}.`);
    L.slice(0, 10).forEach(([pid, pr], i) => setTimeout(() => { const [t, kb] = propMsg(tid, pid, pr); x.tgSend(chat, t, kb); }, 400 * (i + 1)));
  }
  function callback(chat, cq) {
    const m = /^a:([onmth]):([0-9a-f]{8}):([a-z0-9_-]{2,40}):([A-Za-z0-9_-]{1,80})$/.exec(cq.data || ""); if (!m) return false;
    const l = (x.tgCfg().chats || {})[chat], u = l && user(l.uid);
    if (!may(u, m[3])) { x.tgSend(chat, "Вирішувати пропозиції може лише адміністратор."); return true; }
    const r = decide(m[3], m[4], m[1] === "n" ? "no" : m[1] === "h" ? "hold" : "ok", u, m[2], m[1] === "m" || m[1] === "t" ? m[1] : undefined);
    if (r.ok && m[1] === "h") { const pr = x.C(m[3]).proposals[m[4]]; if (pr) x.tgCall("editMessageReplyMarkup", { chat_id: chat, message_id: cq.message.message_id, reply_markup: propMsg(m[3], m[4], pr)[1].reply_markup || { inline_keyboard: [] } }).catch(() => {}); x.tgSend(chat, r.hold ? "⏸ Затримано: без тебе не застосується." : "▶️ Затримку знято."); return true; }
    if (r.conflicts) { askTg(m[3], m[4], x.C(m[3]).proposals[m[4]], r.conflicts, chat); return true; }
    if (r.ok || r.gone) x.tgCall("editMessageReplyMarkup", { chat_id: chat, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
    x.tgSend(chat, r.ok ? (r.act === "ok" ? "✅ Прийнято, зміни вже в дереві." : "❌ Відхилено, дерево не змінилося.") : x.tgEsc(r.error));
    return true;
  }

  /* ---------- стан ПК і сервера ---------- */
  const snap = () => os.cpus().reduce((s, c) => { const t = Object.values(c.times).reduce((a, b) => a + b, 0); return { idle: s.idle + c.times.idle, all: s.all + t }; }, { idle: 0, all: 0 });
  let load = [], prev = null, own = null, srvCpu = 0, bat = null, batAt = 0, batBusy = false;
  function sample() {   // раз на 15 секунд, зберігаємо останні 10 хвилин
    try {
      const n = snap(), u = process.cpuUsage(), t = Date.now();
      if (prev && n.all > prev.all) {
        load.push(Math.max(0, Math.min(100, Math.round(100 - 100 * (n.idle - prev.idle) / (n.all - prev.all))))); if (load.length > 40) load.shift();
        srvCpu = Math.round((u.user + u.system - own.u) / 1000 / Math.max(1, t - own.t) / Math.max(1, os.cpus().length) * 1000) / 10;
      }
      prev = n; own = { u: u.user + u.system, t };
    } catch {}
  }
  sample(); setTimeout(sample, 3000).unref(); setInterval(sample, 15000).unref();
  const parseBat = s => { const m = /^\s*(\d{1,3}),(\d+)\s*$/.exec(s || ""); return m ? { pct: Math.min(100, +m[1]), ac: +m[2] !== 1 } : null; };
  function battery() {   // питаємо Windows не частіше ніж раз на 2 хвилини й лише коли екран помічника відкритий
    if (process.platform !== "win32" || batBusy || Date.now() - batAt < 12e4) return;
    batBusy = true; batAt = Date.now();
    const ps = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    execFile(ps, ["-NoProfile", "-NonInteractive", "-Command", "$b=Get-CimInstance Win32_Battery | Select-Object -First 1; if($b){'{0},{1}' -f $b.EstimatedChargeRemaining,$b.BatteryStatus}"], { windowsHide: true, timeout: 2e4 }, (e, out) => { batBusy = false; bat = e ? null : parseBat(out); });
  }
  function health() {
    battery(); let disk = null;
    try { const s = fs.statfsSync(x.DATA); disk = { free: s.bavail * s.bsize, all: s.blocks * s.bsize, name: process.platform === "win32" ? path.parse(x.DATA).root.replace("\\", "") : "" }; } catch {}
    const all = os.totalmem(), used = all - os.freemem(), cpu = load.length ? load[load.length - 1] : null, long = load.slice(-20), warn = [];
    if (long.length >= 20 && long.reduce((a, b) => a + b, 0) / long.length > 90) warn.push("процесор перевантажений уже 5 хвилин");
    if (used / all > .92) warn.push("майже не лишилося оперативної пам’яті");
    if (disk && (disk.free < 5e9 || disk.free / disk.all < .05)) warn.push("закінчується місце на диску");
    if (bat && !bat.ac) warn.push("ноутбук працює від батареї");
    return { cpu, load, mem: { used, all }, disk, bat, pcUp: os.uptime() * 1000, srvUp: process.uptime() * 1000, srvMem: process.memoryUsage().rss, srvCpu, online: x.online(), warn };
  }

  /* ---------- «Повернути як було» ---------- */
  function undoPlan(tid, a) {   // що саме можна повернути для запису журналу
    const cs = x.C(tid);
    if (a.c !== "people" || (a.tree || "main") !== tid) return null;
    if (a.act === "delete") {
      const v = x.trash()["people:" + a.id];
      return v && !has(cs.people, a.id) && Math.abs(v.at - a.at) < 5000 && (v.tree || "main") === tid ? { del: v } : null;
    }
    if (a.act !== "update" || !has(cs.people, a.id)) return null;
    const H = x.hist()[a.id] || [], i = H.findIndex(v => v.by === a.uid && Math.abs(v.at - a.at) < 200); if (i < 0) return null;
    const cur = cs.people[a.id], before = H[i].data, after = i + 1 < H.length ? H[i + 1].data : cur, next = { ...cur }, f = [];
    for (const k of keysOf(before, after)) {
      if (eq(before[k], after[k])) continue;
      if (k === "photoData" || (k === "photoId" && before[k] && !fs.existsSync(path.join(x.BLOBS, String(before[k]))))) return null;   // саме фото вже не повернути
      const v = merge3(after[k], cur[k], before[k]); if (v === CONFLICT) return { late: true };
      if (eq(v, cur[k])) continue;
      if (v === undefined) delete next[k]; else next[k] = v; f.push(k);
    }
    return f.length ? { cur, next } : null;
  }
  function undo(tid, id, at, actor) {
    const cs = x.C(tid), a = x.audit().find(v => v.at === at && v.id === id && v.c === "people" && (v.tree || "main") === tid), P = a && undoPlan(tid, a);
    if (!P) return { error: "Цю зміну вже не можна повернути звідси." };
    if (P.late) return { error: "Це поле після того змінили ще раз. Поверни його на ноутбуці через «Журнал змін»." };
    const put = (pid, d) => { d.upd = Date.now(); d.updBy = actor.id; const b = cs.people[pid] || null; cs.people[pid] = d; x.broadcast({ c: "people", id: pid, data: d }, tid); return b; };
    if (P.del) {
      const v = P.del, d = { ...v.data }, BT = path.join(x.DATA, "blobs-trash");
      const back = b => { if (okId(b) && !fs.existsSync(path.join(x.BLOBS, b))) for (const f of [b, b + ".json"]) try { fs.renameSync(path.join(BT, f), path.join(x.BLOBS, f)); } catch {} };
      back(d.photoId); (d.album || []).forEach(q => back(q.aid)); (d.stories || []).forEach(s => s.media && back(s.media.aid));
      put(id, d);
      for (const s of d.spouseIds || []) { const sp = cs.people[s]; if (sp && !(sp.spouseIds || []).includes(id)) put(s, { ...sp, spouseIds: [...(sp.spouseIds || []), id] }); }
      for (const [kid, H] of Object.entries(x.hist())) {   // повертаємо зв'язок із дітьми, якщо його зняло саме це видалення
        const k = cs.people[kid], prev = k && [...H].reverse().find(q => q.at <= v.at + 5000 && q.at >= v.at - 6e4); if (!prev) continue;
        const add = {}; for (const q of ["fatherId", "motherId"]) if (prev.data[q] === id && !k[q]) add[q] = id;
        if (Object.keys(add).length) put(kid, { ...k, ...add });
      }
      delete x.trash()["people:" + id]; x.saveTrash(); x.record(actor, "people", id, null, d, "restore", tid);
    } else { const b = put(id, P.next); x.record(actor, "people", id, b, P.next, undefined, tid); }
    x.touch("people", tid); x.log(`З телефона повернуто як було: ${a.label}`);
    return { ok: true };
  }

  /* ---------- відповідь на підказку ---------- */
  const FILL = { birth: "дата народження", birthPlace: "місце народження", maiden: "дівоче прізвище" };
  function okDate(s) {
    const Y = new Date().getFullYear(); let m = /^(?:(?:(\d{1,2})\.)?(\d{1,2})\.)?(\d{4})$/.exec(s); if (!m) return false;
    const d = +m[1] || 1, mo = +m[2] || 1, y = +m[3], t = new Date(y, mo - 1, d);
    return y >= 1500 && y <= Y && t <= new Date() && t.getMonth() === mo - 1 && t.getDate() === d;
  }
  function fill(tid, id, k, v, actor) {
    const cs = x.C(tid), cur = has(cs.people, id) ? cs.people[id] : null; v = String(v || "").trim().replace(/\s+/g, " ").slice(0, 120);
    if (!cur || !has(FILL, k) || !v) return { error: "Впиши відповідь." };
    if (cur[k]) return { error: "Це поле вже хтось заповнив." };
    if (k === "birth" && !okDate(v)) return { error: "Дата має бути такою: 12.03.1956, 03.1956 або 1956." };
    const next = { ...cur, [k]: v, upd: Date.now(), updBy: actor.id };
    cs.people[id] = next; x.broadcast({ c: "people", id, data: next }, tid); x.record(actor, "people", id, cur, next, undefined, tid); x.touch("people", tid);
    return { ok: true };
  }

  /* ---------- копія з телефона ---------- */
  let copyAt = 0;
  async function copyNow() {
    const c = cfg(), dir = !!c.backupDir, m = c.mail, mail = !!(m && m.on && m.host && m.user && m.to);
    if (!dir && !mail) return { error: "Спершу на ноутбуці вкажи папку або пошту: «Адміністрування» → «Резервні копії»." };
    if (Date.now() - copyAt < 6e4) return { error: "Копію щойно робили. Спробуй за хвилину." };
    copyAt = Date.now(); const ok = [], bad = [];
    if (dir) { const s = await x.fullBackup(true); s.error ? bad.push(s.error) : ok.push("у папку"); }
    if (mail) { const s = await x.mailBackup(true); s.error ? bad.push("Пошта: " + s.error) : ok.push(m.last && m.last.full === false ? "на пошту, без фото" : "на пошту"); }
    bump(); return ok.length ? { ok: true, msg: `Копію збережено ${ok.join(" і ")}.${bad.length ? " " + bad.join(" ") : ""}` } : { error: bad.join(" ") };
  }

  /* ---------- фоторамка й свята роду ---------- */
  function photos(tid) {
    const P = x.C(tid).people, vis = id => P[id] && !P[id].private, out = new Map();
    for (const p of Object.values(P)) {
      if (!p || p.placeholder || p.private) continue;
      const y = [yr(p.birth), yr(p.death)], life = y[0] ? (y[1] ? `${y[0]} – ${y[1]}` : p.deceased ? String(y[0]) : `${y[0]} р. н.`) : "";
      if (okId(p.photoId)) out.set(p.photoId, { id: p.photoId, n: nm(p), t: life });
      for (const a of p.album || []) if (a && a.kind === "photo" && okId(a.aid) && !out.has(a.aid) && (a.with || []).every(vis))
        out.set(a.aid, { id: a.aid, n: [nm(p), ...(a.with || []).map(q => nm(P[q]))].slice(0, 4).join(", "), t: [a.caption, a.year].filter(Boolean).join(", ").slice(0, 120) });
    }
    return [...out.values()];
  }
  let daysC = {};
  function days(tid) {
    const n = new Date(), k = tid + n.toDateString() + rev; if (daysC.k === k) return daysC.v;
    const v = []; for (let i = 0; i < 31; i++) for (const e of x.todayEvents(new Date(n.getFullYear(), n.getMonth(), n.getDate() + i), x.C(tid))) if (!e.nd) v.push({ in: i, t: e.t });
    daysC = { k, v }; return v;
  }

  /* ---------- попередження наперед ---------- */
  function forecast() {   // за скільки днів закінчиться місце
    const c = cfg(), L = c.diskLog = c.diskLog || [], d = new Date().toISOString().slice(0, 10); let free;
    try { const s = fs.statfsSync(x.DATA); free = s.bavail * s.bsize; } catch { return null; }
    if (!L.length || L[L.length - 1].d !== d) { L.push({ d, f: free }); if (L.length > 30) L.shift(); x.saveConfig(); }
    const a = L[0], n = (Date.parse(d) - Date.parse(a.d)) / 864e5; if (n < 5 || free >= a.f) return null;
    return Math.round(free / ((a.f - free) / n));
  }
  function watch() {
    const c = cfg(), W = c.warned = c.warned || {}, now = Date.now(), tid = "main", h = health(), left = forecast(); let ch = false;
    const say = (k, every, on, t) => { if (!on) { if (W[k] && k !== "copy") { delete W[k]; ch = true; } return; } if (now - (W[k] || 0) < every) return; W[k] = now; ch = true; note(tid, { i: "⚠️", t: "Сервер родинного дерева" }, t, "", "/#tools-admin"); };
    const last = [c.lastFull, c.mail && c.mail.last, c.lastCopy].filter(Boolean).map(v => v.at || 0).sort((a, b) => b - a)[0] || 0;
    say("disk", 3 * 864e5, h.disk && (h.disk.free < 5e9 || left !== null && left < 30), h.disk ? `На диску ${h.disk.name} лишилося ${Math.round(h.disk.free / 1e9)} ГБ${left !== null && left < 30 ? `, цього вистачить приблизно на ${Math.max(1, left)} дн` : ""}.` : "");
    say("bat", 6 * 36e5, h.bat && !h.bat.ac && h.bat.pct <= 40, h.bat ? `Ноутбук працює від батареї, лишилося ${h.bat.pct}%. Під'єднай зарядку, інакше дерево стане недоступним.` : "");
    say("copy", 3 * 864e5, now - last > 7 * 864e5, last ? `Резервної копії не було вже ${Math.floor((now - last) / 864e5)} дн.` : "Резервної копії дерева ще не було.");
    if (ch) x.saveConfig();
  }
  setInterval(() => { try { watch(); } catch (e) { x.log("Попередження: " + e.message); } }, +process.env.RV_WATCH_MS || 5 * 6e4).unref();

  /* ---------- телефон-помічник ---------- */
  function device(req) {
    const k = String(req.headers["x-helper"] || ""); if (!/^[a-f0-9]{64}$/.test(k)) return null;
    const h = sha(k), d = devs().find(v => v.hash === h), u = d && user(d.uid);
    if (!u || u.blocked || !x.isSite(u)) return null;
    if (Date.now() - (d.seen || 0) > 36e5) { d.seen = Date.now(); x.saveConfig(); }
    return { d, u, tid: x.treeOf(u) };
  }
  const body = async req => { const b = JSON.parse(await x.readBody(req, 2e4)); return b && typeof b === "object" ? b : {}; };
  async function api(req, res, p, ip, u, T) {
    const J = (c, b) => x.send(res, c, b), post = req.method === "POST";
    if (p === "/api/helper/pair" && post) {
      if (x.throttled(ip) || wrong >= 30) return J(429, { error: "Забагато спроб. Зачекайте 15 хвилин і візьміть новий код." });
      const b = await body(req), c = codes.get(String(b.code || "").replace(/\D/g, "")), o = c && c.exp > Date.now() && user(c.uid);
      if (!o || o.blocked || !x.isSite(o)) { x.failTry(ip); if (++wrong >= 30) codes.clear(); return J(403, { error: "Код неправильний або вже не діє." }); }
      codes.clear(); wrong = 0;
      const key = crypto.randomBytes(32).toString("hex");
      devs().push({ id: crypto.randomBytes(6).toString("hex"), hash: sha(key), uid: o.id, at: Date.now(), seen: Date.now(), name: String(b.name || "Телефон").slice(0, 40) }); x.saveConfig();
      x.log("Підключено телефон-помічник адміністратора"); return J(200, { key });
    }
    if (/^\/api\/helper\/(code|devices|device\/[a-f0-9]{12})$/.test(p)) {
      if (!x.isSite(u)) return J(u ? 403 : 401, { error: "Лише для адміністратора сайту." });
      if (p.endsWith("/code") && post) {
        const code = String(crypto.randomInt(1e7, 1e8)); codes.clear(); wrong = 0; codes.set(code, { uid: u.id, exp: Date.now() + 6e5 }); return J(200, { code });
      }
      if (req.method === "DELETE") {
        const id = p.split("/").pop(); cfg().helpers = devs().filter(d => d.id !== id); x.saveConfig();
        x.setPush(x.pushSubs().filter(r => r.helper !== id)); return J(200, { ok: true });
      }
      if (p.endsWith("/devices") && req.method === "GET") return J(200, devs().map(({ id, at, seen, name }) => ({ id, at, seen, name })));
      return J(404, {});
    }
    if (p === "/api/helper/own" && post) {   // «Прийняти» і «Відхилити» в самій програмі йдуть через те саме злиття
      if (!u || (u.role !== "admin" && u.role !== "editor")) return J(u ? 403 : 401, { error: "permission_denied" });
      const b = await body(req), id = String(b.id || ""); if (!okId(id)) return J(400, { error: "bad" });
      return J(200, decide(T, id, String(b.act), u, null, plain(b.choice) ? b.choice : undefined));
    }
    if (p === "/api/helper/copied" && post) {   // копію завантажено кнопкою в програмі
      if (!x.isSite(u)) return J(u ? 403 : 401, { error: "permission_denied" });
      copied("json"); return J(200, { ok: true });
    }
    if (p === "/api/helper/props" && req.method === "GET") {   // що саме пропонують рідні, для картки в програмі
      if (!u || (u.role !== "admin" && u.role !== "editor")) return J(u ? 403 : 401, { error: "permission_denied" });
      const cs = x.C(T); return J(200, Object.entries(cs.proposals).filter(([, q]) => q).map(([id, q]) => { const P = plan(cs, q); return { id, ch: details(cs, q, P, true), conf: P.conf }; }));
    }
    if (p === "/api/helper/weekly") {
      if (!x.isSite(u)) return J(u ? 403 : 401, { error: "Лише для адміністратора сайту." });
      const tid = x.treeOf(u);
      if (post) {
        const b = await body(req);
        if (typeof b.on === "boolean") { cfg().weekly = b.on; x.saveConfig(); }
        if (b.test) { const t = weekText(tid) || "За цей тиждень новин і свят немає, тож підсумок не надсилався б."; x.tgNotify(v => v.id === u.id, "<i>Проба, бачите лише ви</i>\n\n" + t); }
      }
      const c = x.tgCfg(), L = Object.values(c.chats || {});
      return J(200, { on: cfg().weekly !== false, bot: !!(c.on && c.token), n: L.filter(l => { const v = user(l.uid); return v && !v.blocked && x.treeOf(v) === tid; }).length, me: L.some(l => l.uid === u.id) });
    }
    const D = device(req); if (!D) return J(401, { error: "helper" });
    if (p === "/api/helper/data" && req.method === "GET") {
      const week = Date.now() - 7 * 864e5, c = cfg(), cs = x.C(D.tid), last = [c.lastFull, c.mail && c.mail.last, c.lastCopy].filter(Boolean).map(v => v.at || 0).sort((a, b) => b - a)[0] || 0;
      const reg = x.users().filter(v => !x.isSite(v) && x.treeOf(v) === D.tid && v.created > week).map(v => ({ at: v.created, who: v.name, act: "join", label: "", f: [] }));
      return J(200, {
        now: Date.now(), rev, tree: x.treeName(D.tid), people: Object.values(cs.people).filter(v => v && !v.placeholder).length, users: x.users().filter(v => x.treeOf(v) === D.tid).length,
        version: x.VERSION, latest: x.latest(), backup: last, backupBad: !!(c.backupCheck && c.backupCheck.ok === false), pc: health(), days: days(D.tid), kin: x.users().filter(v => v.id !== D.u.id && !v.blocked && x.treeOf(v) === D.tid).map(v => ({ n: v.name, l: v.last || 0, c: v.created || 0 })).sort((a, b) => a.l - b.l), pending: pending(D.tid), hint: hint(D.tid, D.u, Math.max(0, Math.min(500, +(new URL(req.url, "http://x").searchParams.get("skip")) || 0))),
        recent: x.audit().filter(a => (a.tree || "main") === D.tid && a.at > week).slice(-25).map(a => ({ at: a.at, id: a.id, undo: !!(undoPlan(D.tid, a) || {}).next || !!(undoPlan(D.tid, a) || {}).del, who: uname(a.uid), own: a.uid === D.u.id, act: a.act, label: a.label, f: (a.f || []).slice(0, 5).map(ua) })).concat(reg).sort((a, b) => b.at - a.at).slice(0, 20),
        push: x.pushSubs().some(r => r.helper === D.d.id)
      });
    }
    if (p === "/api/helper/photos" && req.method === "GET") return J(200, photos(D.tid));
    if (p.startsWith("/api/helper/photo/") && req.method === "GET") {
      const id = p.slice(18), f = path.join(x.BLOBS, id); if (!okId(id) || !photos(D.tid).some(v => v.id === id) || !fs.existsSync(f)) return J(404, {});
      const type = String((x.readJSON(f + ".json", {}) || {}).type || ""); if (!/^image\/(jpeg|png|webp|gif)$/.test(type)) return J(404, {});
      res.writeHead(200, { "Content-Type": type, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" }); return fs.createReadStream(f).pipe(res);
    }
    if (post && (p === "/api/helper/undo" || p === "/api/helper/fill" || p === "/api/helper/backup")) {
      const b = await body(req), id = String(b.id || ""); if (!p.endsWith("backup") && !okId(id)) return J(400, { error: "bad" });
      const r = p.endsWith("undo") ? undo(D.tid, id, +b.at, D.u) : p.endsWith("fill") ? fill(D.tid, id, String(b.k), b.v, D.u) : await copyNow();
      return J(r.ok ? 200 : 409, r);
    }
    if (p === "/api/helper/wait" && req.method === "GET") {
      if (+(new URL(req.url, "http://x").searchParams.get("rev")) !== rev || waiting.size > 50) return J(200, { rev });
      await new Promise(ok => { const t = setTimeout(done, 15000); function done() { clearTimeout(t); waiting.delete(done); ok(); } waiting.add(done); req.on("close", done); });
      return res.destroyed ? undefined : J(200, { rev });
    }
    if (p === "/api/helper/pushkey" && req.method === "GET") return J(200, { key: cfg().vapid.pub });
    if (p === "/api/helper/decide" && post) {
      const b = await body(req), id = String(b.id || ""); if (!okId(id)) return J(400, { error: "bad" });
      const r = decide(D.tid, id, String(b.act), D.u, String(b.hash), plain(b.choice) ? b.choice : undefined); return J(r.ok ? 200 : 409, r);
    }
    if (p === "/api/helper/push" && post) {
      const s = (await body(req)).sub || {}, k = s.keys || {};
      if (!/^https:\/\//.test(s.endpoint || "") && !process.env.RV_TEST || !k.p256dh || !k.auth) return J(400, { error: "bad" });
      const rec = { uid: D.u.id, helper: D.d.id, sub: { endpoint: String(s.endpoint), keys: { p256dh: String(k.p256dh), auth: String(k.auth) } }, prefs: { dates: true, news: true, props: true }, at: Date.now(), ua: "helper" };
      x.setPush(x.pushSubs().filter(r => r.sub.endpoint !== rec.sub.endpoint && r.helper !== D.d.id).concat(rec));
      const st = await x.sendPush(rec, { title: "Помічник адміністратора", body: "Сповіщення на цьому телефоні працюють.", url: "/helper.html", tag: "test" });
      return J(st >= 200 && st < 300 ? 200 : 502, st >= 200 && st < 300 ? { ok: true } : { error: "Служба сповіщень не відповіла (" + st + ")." });
    }
    return J(404, {});
  }
  /* ---------- підказка дня: чого бракує і кого спитати ---------- */
  const yr = s => +(String(s || "").match(/\d{4}/) || [0])[0];
  const MISS = [["birth", "дати народження"], ["birthPlace", "місця народження"], ["maiden", "дівочого прізвища"], ["photo", "фото"]];
  function hint(tid, me, skip) {
    const P = x.C(tid).people, now = new Date(), Y = now.getFullYear(), kids = {};
    for (const [id, p] of Object.entries(P)) for (const q of [p.fatherId, p.motherId]) if (q && P[q]) (kids[q] = kids[q] || []).push(id);
    const est = (id, d = 0) => yr((P[id] || {}).birth) || (d > 6 ? 0 : Math.min(...(kids[id] || []).map(k => est(k, d + 1)).filter(Boolean).concat(9999)) % 9999 - 25);
    const alive = id => { const p = P[id], e = est(id); return p && !p.death && !p.deceased && !p.placeholder && e > Y - 95 && e < Y - 15; };
    const L = [];
    for (const [id, p] of Object.entries(P)) {
      if (!p || p.placeholder) continue;
      const married = p.gender === "f" && (p.spouseIds || []).length && !(p.fatherId && P[p.fatherId]);
      const m = MISS.filter(([k]) => k === "photo" ? !p.photoId && !p.photoData && !(p.album || []).length : k === "maiden" ? married && !p.maiden : !p[k]).map(q => q[0]);
      if (m.length) L.push({ id, m });
    }
    if (!L.length) return null;
    const day = `${Y}-${now.getMonth()}-${now.getDate()}`, o = L.map(v => [sha(day + v.id), v]).sort((a, b) => a[0] < b[0] ? -1 : 1), { id, m } = o[skip % o.length][1], p = P[id];
    const G = (k, a, b) => P[k].gender === "f" ? a : P[k].gender === "m" ? b : "";
    const links = k => [...[P[k].fatherId, P[k].motherId].filter(q => P[q]).map(q => [q, G(q, "мати", "батько")]), ...(kids[k] || []).map(q => [q, G(q, "донька", "син")]), ...(P[k].spouseIds || []).filter(q => P[q]).map(q => [q, G(q, "дружина", "чоловік")])];
    const seen = new Set([id]), ask = []; let ring = [[id, ""]];
    if (alive(id) && id !== me.personId) ask.push({ n: "саму людину", r: "" });
    for (let d = 1; d < 5 && ask.length < 3 && ring.length; d++) {
      const nx = []; for (const [k] of ring) for (const [q, r] of links(k)) if (!seen.has(q)) { seen.add(q); nx.push([q, d === 1 ? r : ""]); }
      nx.filter(([q]) => alive(q) && q !== me.personId).sort((a, b) => est(a[0]) - est(b[0])).forEach(([q, r]) => ask.length < 3 && ask.push({ n: nm(P[q]), r })); ring = nx;
    }
    return { id, name: nm(p), miss: MISS.filter(q => m.includes(q[0])).map(q => q[1]), can: m.filter(k => has(FILL, k)).map(k => ({ k, l: FILL[k] })), ask, left: L.length };
  }

  /* ---------- тижневий підсумок у Telegram: неділя, 18:00 ---------- */
  function weekText(tid, now = new Date()) {
    const cs = x.C(tid), week = now.getTime() - 7 * 864e5, vis = id => { const p = cs.people[id]; return p && !p.placeholder && !p.private ? p : null; };
    const A = x.audit().filter(a => (a.tree || "main") === tid && a.at > week && a.c === "people"), uniq = L => [...new Set(L)], names = L => { const N = L.map(id => x.tgEsc(nm(cs.people[id]))); return N.slice(0, 10).join(", ") + (N.length > 10 ? ` та ще ${N.length - 10}` : ""); };
    const made = uniq(A.filter(a => a.act === "create").map(a => a.id)).filter(vis);
    const ph = uniq(A.filter(a => a.act === "update" && (a.f || []).some(l => l === "фото" || l === "фото й документи")).map(a => a.id)).filter(id => { const p = vis(id); return p && (p.photoId || p.photoData || (p.album || []).length); });
    const G = Object.values(cs.geo || {}).filter(g => g && g.at > week && (g.kind === "trad" || g.kind === "memo" && vis(g.pid)));
    const news = [made.length && `➕ Додано: ${names(made)}`, ph.length && `📷 Нові фото: ${names(ph)}`, G.length && `💬 Спогади й рецепти: ${G.slice(0, 5).map(g => x.tgEsc(g.kind === "trad" ? `«${g.title || "рецепт"}»` : "про " + nm(cs.people[g.pid]))).join(", ")}${G.length > 5 ? ` та ще ${G.length - 5}` : ""}`].filter(Boolean);
    const ev = [];
    for (let i = 1; i <= 7; i++) { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i); for (const e of x.todayEvents(d, cs)) if (e.live && !e.nd) ev.push(`${d.toLocaleDateString("uk-UA", { weekday: "short", day: "numeric", month: "long" })}: ${x.tgEsc(e.t)}`); }
    if (!news.length && !ev.length) return "";
    return `🌳 <b>Тиждень у нашому роду</b>\n${news.length ? "\n" + news.join("\n") + "\n" : ""}${ev.length ? `\n🎂 <b>Попереду</b>\n${ev.slice(0, 12).join("\n")}` : ""}`.trim();
  }
  function weekly(now = new Date()) {
    const c = cfg(), due = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay(), 18), t = now.getTime();
    if (due > now) due.setDate(due.getDate() - 7);
    if (!c.weeklyAt) { c.weeklyAt = t; x.saveConfig(); return 0; }   // перше ввімкнення: чекаємо наступної неділі
    if (c.weekly === false || c.weeklyAt >= due.getTime() || t - due.getTime() > 16 * 36e5) return 0;
    c.weeklyAt = t; x.saveConfig(); let n = 0;
    for (const tid of trees()) { const s = weekText(tid, now); if (s) { n++; x.tgNotify(u => x.treeOf(u) === tid, s); } }
    return n;
  }
  setInterval(() => { try { weekly(); } catch (e) { x.log("Тижневий підсумок: " + e.message); } }, 10 * 6e4).unref();
  setTimeout(() => { try { weekly(); } catch (e) { x.log("Тижневий підсумок: " + e.message); } }, 2e4).unref();

  /* ---------- копія даних перед першим запуском кожної нової версії ---------- */
  try {
    const dir = path.join(x.DATA, "before-update"), to = path.join(dir, x.VERSION.replace(/[^\w.-]/g, "_"));
    if (!fs.existsSync(to)) {
      fs.mkdirSync(to + ".tmp", { recursive: true });
      for (const f of fs.readdirSync(x.DATA)) if (f.endsWith(".json")) fs.copyFileSync(path.join(x.DATA, f), path.join(to + ".tmp", f));
      if (fs.existsSync(path.join(x.DATA, "trees"))) fs.cpSync(path.join(x.DATA, "trees"), path.join(to + ".tmp", "trees"), { recursive: true });
      fs.renameSync(to + ".tmp", to); x.log("Збережено копію даних перед оновленням " + x.VERSION);
      fs.readdirSync(dir).sort().slice(0, -5).forEach(d => fs.rmSync(path.join(dir, d), { recursive: true, force: true }));
    }
  } catch (e) { x.log("Копія перед оновленням: " + e.message); }

  function copied(kind) { cfg().lastCopy = { at: Date.now(), kind }; x.saveConfig(); bump(); }

  /* миттєве оновлення екрана: телефон чекає на запиті, доки щось зміниться */
  let rev = Date.now(), bumpT = null; const waiting = new Set();
  function bump() { if (!bumpT) bumpT = setTimeout(() => { bumpT = null; rev++; const W = [...waiting]; waiting.clear(); W.forEach(f => f()); }, 300); }

  // хто й коли змінив картку, визначає сервер, а не програма на пристрої
  function stamp(u, before, data) {
    data.updBy = u.id;
    if (!data.upd || !(data.upd <= Date.now()) || before && data.upd === before.upd) data.upd = Date.now();
    if (before && data.upd === before.upd) data.upd++;
  }

  return { listTg, propMsg, details, undo, fill, watch, okDate, bump, copied, health, parseBat, stamp, weekly, plan, merge3, CONFLICT, api, onRecord, onRegister, onProps, callback, autoRun };
};
