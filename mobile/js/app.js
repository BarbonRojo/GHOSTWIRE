/* Screens, saving and input. Game rules live in core.js; pictures in art.js. */
{
const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`), rich = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
const day = (off = 0) => { const d = new Date(); d.setDate(d.getDate() + off); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const rid = () => Math.random().toString(16).slice(2, 8), shuffle = xs => { for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]]; } return xs; };
const tidy = s => s.replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, '--').replace(/\u00a0/g, ' ');
let C, T, K, A = {}, view = ['base'], stack = [], clock = 0;
const big = matchMedia('(min-width:1000px)'), wide = () => big.matches;   // the desktop workspace lives in desk.js

/* ------------------------------------------------ saving: this device first, then the player's own cloud copy */
const fresh = () => ({ v: 1, name: '', crew: '', xp: 0, skills: {}, done: {}, badges: {}, cards: {}, streak: 0, best: 0, last: '', daily: {}, reports: [], arcade: 0, bosses: {}, forge: {}, rules: {}, sql: {}, py: {}, forgePy: {}, learn: { lesson: {}, prac: {}, quiz: {} }, t: 0 });
let S = fresh(), cases = {}, cloud = { state: 'connecting', put: null };
const disk = { get(k) { try { return JSON.parse(localStorage.getItem('ghostline:' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('ghostline:' + k, JSON.stringify(v)); } catch {} } };
const timers = {}; let line = Promise.resolve();
const push = (k, v, wait = 1500) => { if (!cloud.put) return; clearTimeout(timers[k]); timers[k] = setTimeout(() => { line = line.then(() => cloud.put(k, v())).then(() => { cloud.state = 'saved'; }, () => { cloud.state = 'error'; }); }, wait); };
const save = () => { S.t = Date.now(); disk.set('save', S); push('save', () => S); };
const saveCase = c => { c.t = Date.now(); cases[c.id] = c; disk.set('case:' + c.id, c); const ids = Object.keys(cases); disk.set('cases', ids); push('case-' + c.id, () => c); };
function merge(a, b) {            // a and b are saves from two devices: keep the most progress from each
  const [n, o] = a.t >= b.t ? [a, b] : [b, a], m = { ...o, ...n }, hi = (x = {}, y = {}) => { const r = { ...x }; for (const k in y) r[k] = r[k] === undefined || y[k] > r[k] ? y[k] : r[k]; return r; };
  m.xp = Math.max(a.xp, b.xp); m.best = Math.max(a.best, b.best); m.arcade = Math.max(a.arcade, b.arcade); m.skills = hi(a.skills, b.skills); m.forge = hi(a.forge, b.forge); m.forgePy = hi(a.forgePy, b.forgePy); m.daily = hi(a.daily, b.daily);
  m.badges = { ...a.badges, ...b.badges }; m.bosses = { ...a.bosses, ...b.bosses }; m.cards = { ...o.cards, ...n.cards }; m.done = { ...o.done }; for (const k in n.done) m.done[k] = { ...o.done[k], ...n.done[k] };
  m.learn = {}; for (const k of ['lesson', 'prac', 'quiz']) m.learn[k] = hi(a.learn?.[k], b.learn?.[k]);
  const seen = new Set(n.reports.map(r => r.id)); m.reports = [...o.reports.filter(r => !seen.has(r.id)), ...n.reports]; return m;
}
async function connect() {
  const use = n => window.claude?.use ? claude.use(n).catch(() => null) : null;
  DESK.connect(use);
  use('sample')?.then(s => { sampler = s; if (!s) sampler = false; if (view[0] === 'case') paintSubmit(); });
  if (!window.claude?.use) { sampler = false; cloud.state = 'device'; return; }
  try {
    const [db, user] = await Promise.all([use('db'), use('user')]), id = user && await user.id();
    if (!db || !id) { cloud.state = 'device'; return; }
    const col = db.collection('data/users/' + id), snap = await col.get(), rows = snap.docs.map(d => d.data()).filter(d => d && d.json);
    if (snap.metadata?.fromCache && !rows.length) { cloud.state = 'device'; return; }
    cloud.put = (k, v) => db.doc(`data/users/${id}/${k}`).set({ k, t: v.t, json: JSON.stringify(v) });
    let changed = false;
    for (const r of rows) {
      const v = JSON.parse(r.json);
      if (r.k === 'save') { S = { ...fresh(), ...merge(S, { ...fresh(), ...v }) }; disk.set('save', S); changed = true; }
      else if (!cases[v.id] || cases[v.id].t < v.t) { if (view[0] === 'case' && view[1] === v.id) continue; cases[v.id] = v; disk.set('case:' + v.id, v); changed = true; }
    }
    disk.set('cases', Object.keys(cases)); cloud.state = 'saved';
    if (S.name) push('save', () => S, 0);
    for (const c of Object.values(cases)) { const r = rows.find(r => r.k === 'case-' + c.id); if (!r || r.t < c.t) push('case-' + c.id, () => c, 0); }
    if (changed && (isTab(view[0]) || view[0] === 'course')) draw();
    head();
  } catch { cloud.state = cloud.put ? 'error' : 'device'; }
}

/* ------------------------------------------------ progress */
const rank = (xp = S.xp) => { let i = 0; C.ranks.forEach((r, k) => { if (xp >= r[0]) i = k; }); const lo = C.ranks[i][0], hi = C.ranks[i + 1]?.[0]; return { i, name: C.ranks[i][1], part: hi ? (xp - lo) / (hi - lo) : 1, hi }; };
const streak = () => S.last === day() || S.last === day(-1) ? S.streak : 0;
const toast = (t, ms = 2600) => { const p = document.createElement('p'); p.textContent = t; $('#toasts').append(p); while ($('#toasts').children.length > 2) $('#toasts').firstChild.remove(); setTimeout(() => p.remove(), ms); };
function unlock(k) { if (S.badges[k]) return; S.badges[k] = day(); toast(`Badge: ${C.badges[k][0]}`, 3600); save(); }
function gain(xp, skills) {
  xp = Math.trunc(xp); if (xp <= 0) return 0;
  const r0 = rank();
  if (S.last !== day()) { S.streak = S.last === day(-1) ? S.streak + 1 : 1; S.best = Math.max(S.best, S.streak); S.last = day(); }
  S.xp += xp; for (const s of skills) S.skills[s] = (S.skills[s] || 0) + Math.floor(xp / skills.length);
  save(); head(); toast(`+${xp} XP`); buzz(20);
  if (view[0] !== 'lesson') unlock('first_blood');
  for (const [k, n] of [['streak3', 3], ['streak7', 7], ['streak30', 30]]) if (S.streak >= n) unlock(k);
  if (Object.keys(C.skills).every(s => (S.skills[s] || 0) >= 300)) unlock('polymath');
  const r1 = rank(); if (r1.i > r0.i) sheet(`<div style="max-width:300px;margin:auto">${ART.hero(.3 + r1.i * .075)}</div><h2>Promoted to ${esc(r1.name)}</h2><p class="soft">The more you find, the more solid your ghost becomes.</p><button class="btn go wide" data-a="shut">Carry on</button>`);
  return xp;
}
const buzz = n => { try { navigator.vibrate?.(n); } catch {} };
const cardDue = id => !S.cards[id] || S.cards[id][1] <= day();
const cardResult = (id, ok) => { if (!id) return; const box = ok ? Math.min(6, (S.cards[id]?.[0] || 0) + 1) : 0; S.cards[id] = [box, day(ok ? 2 ** box : 0)]; save(); };

/* ------------------------------------------------ shell */
const TABS = [['base', 'Base'], ['learn', 'Learn'], ['missions', 'Missions'], ['cases', 'Cases'], ['arena', 'Arena'], ['record', 'Record']], isTab = v => TABS.some(t => t[0] === v);
const V = {}, After = {};
const btn = (a, label, v = '', cls = '', x = '') => `<button class="btn ${cls}" data-a="${a}" data-v="${esc(v)}" ${x}>${label}</button>`;
const bar = (p, c) => `<div class="bar" style="--w:${Math.round(100 * p)}%${c ? ';--c:' + c : ''}"><i></i></div>`;
const item = (a, v, pic, name, sub, end = '', off) => `<li><button class="item" data-a="${a}" data-v="${esc(v)}" ${off ? 'disabled' : ''}>${pic}<span><b>${esc(name)}</b><small>${esc(sub)}</small></span>${end}</button></li>`;
const pic = svg => `<span class="pic">${svg}</span>`, ring = (n, m) => `<span class="ring" style="--w:${100 * n / m}%">${n}/${m}</span>`;
function head() { $('#ttl').textContent = (V[view[0]].title || (() => 'Ghostline'))(...view.slice(1)); $('#xp').textContent = S.name ? `${S.xp} XP` : ''; $('#back').hidden = isTab(view[0]); $('#nav').hidden = !(wide() || isTab(view[0])) || !S.name; DESK.head(); document.querySelectorAll('#nav button').forEach(b => b.dataset.v === homeTab() ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')); }
const homeTab = () => { for (const v of [view, ...stack.map(s => s[0]).reverse()]) { const t = isTab(v[0]) ? v[0] : { mission: 'missions', course: 'learn', lesson: 'learn', case: 'cases', ir: 'arena', forge: 'arena', signal: 'arena', boss: 'arena' }[v[0]]; if (t) return t; } };
function draw() { clearInterval(clock); document.body.classList.toggle('wide', wide()); document.body.classList.toggle('solo', !S.name); document.body.dataset.view = view[0]; $('#main').innerHTML = V[view[0]](...view.slice(1)); After[view[0]]?.(...view.slice(1)); head(); }
function go(...v) { flush(); if (!isTab(v[0])) stack.push([view, $('#main').scrollTop]); else { stack = []; try { history.replaceState(null, '', '#' + v[0]); } catch {} } view = v; draw(); $('#main').scrollTop = 0; }
function back() { flush(); const [v, y] = stack.pop() || [['base'], 0]; view = v; draw(); $('#main').scrollTop = y; }
A.back = back; A.tab = v => go(v); A.go = v => go(...v.split('|'));
let before = null;
function sheet(html) { before = document.activeElement; $('#sheet').innerHTML = html; $('#veil').hidden = false; $('#sheet').scrollTop = 0; $('#sheet').focus({ preventScroll: true }); }
A.shut = () => { $('#veil').hidden = true; before?.isConnected && before.focus({ preventScroll: true }); };
async function copy(t, what) { try { await navigator.clipboard.writeText(t); toast(what + ' copied'); } catch { sheet(`<h2>Copy this</h2><p class="soft">Select the text and copy it.</p><textarea rows="10" readonly>${esc(t)}</textarea>${btn('shut', 'Done', '', 'wide')}`); } }

/* ------------------------------------------------ SQL engine: worker, with an in-page fallback */
const sql = {
  w: null, wait: {}, n: 0, open: '', page: null,
  start() { try { const w = this.w = new Worker('js/worker.js'); w.onmessage = e => { const p = this.wait[e.data.id]; delete this.wait[e.data.id]; p && (e.data.err ? p.no(new Error(e.data.err)) : p.ok(e.data)); }; w.onerror = e => { e.preventDefault?.(); if (this.w === w) this.fall(); }; } catch { this.fall(); } },
  fall() { this.w = null; this.page = this.page || true; const ps = Object.values(this.wait); this.wait = {}; ps.forEach(p => p.no(Object.assign(new Error('retry'), { retry: 1 }))); },
  send(m, ms) { return new Promise((ok, no) => { const id = ++this.n, t = setTimeout(() => { if (this.wait[id]) { delete this.wait[id]; this.w?.terminate(); this.w = null; this.open = ''; no(new Error('Query stopped after 8 seconds. Filter earlier or aggregate.')); } }, ms); this.wait[id] = { ok: v => { clearTimeout(t); ok(v); }, no: e => { clearTimeout(t); no(e); } }; this.w.postMessage({ id, ...m }); }); },
  async local(kind, seed, q) {
    if (this.page === true) { for (const f of ['sql-asm.js', 'sqlcore.js']) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'js/' + f; s.onload = ok; s.onerror = () => no(new Error('The database engine did not load. Check your connection.')); document.head.append(s); }); this.page = { SQL: await initSqlJs() }; }
    const k = kind + '|' + seed; if (this.page.k !== k) { this.page.db?.close(); this.page.db = loadWorld(this.page.SQL, buildWorld(kind, seed)); this.page.k = k; }
    return q ? runSql(this.page.db, q) : null;
  },
  async run(kind, seed, q) {
    if (!this.w && !this.page) this.start();
    if (this.page) return this.local(kind, seed, q);
    const k = kind + '|' + seed;
    try { if (this.open !== k) { this.open = ''; await this.send({ op: 'open', kind, seed }, 40000); this.open = k; } return q ? await this.send({ op: 'run', sql: q }, 8000) : null; }
    catch (e) { if (e.retry) return this.local(kind, seed, q); throw e; }
  },
};

/* ------------------------------------------------ SQL console, shared by missions, daily run and cases */
let con = null;
const KEYS = ['SELECT ', 'FROM ', 'WHERE ', 'GROUP BY ', 'HAVING ', 'ORDER BY ', 'DESC ', 'COUNT(*) ', 'COUNT(DISTINCT ', 'MIN(', 'MAX(', 'SUM(', 'AVG(', 'JOIN ', 'USING(', 'WITH ', 'AS ', 'AND ', 'IN (', 'LIKE ', 'LIMIT 20', ', ', '(', ') ', '= ', '> ', "'"];
function openCon(kind, seed, key, extra = {}) { const w = buildWorld(kind, seed); con = { kind, seed, key, w, table: Object.keys(w.schema)[0], res: null, busy: false, past: [], ...extra }; sql.run(kind, seed).catch(() => {}); }
const conHtml = () => wide() ? DESK.con() : `<div class="chips" id="tabs"></div><div class="chips" id="cols"></div>
<textarea id="q" class="sql" rows="4" aria-label="SQL query" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="SELECT ...">${esc(S.sql[con.key] || '')}</textarea>
<div class="chips">${KEYS.map(k => `<button class="chip k" data-a="put" data-v="${esc(k)}">${esc(k.trim() || k)}</button>`).join('')}</div>
<div class="row">${btn('run', 'Run', '', con.submit ? '' : 'go')}${con.submit ? btn('answer', 'Submit', '', 'go') : ''}${btn('undo', 'Undo', '', '', 'style="flex:none"')}</div><div id="res" aria-live="polite"></div>`;
function paintCols() {
  if (wide()) return DESK.tree();
  $('#tabs').innerHTML = Object.keys(con.w.schema).map(t => `<button class="chip" data-a="table" data-v="${t}" aria-pressed="${t === con.table}">${t} ${con.w.rows[t].length}</button>`).join('') + `<button class="chip k" data-a="peek">See 20 rows</button><button class="chip k" data-a="about">About it</button>`;
  $('#cols').innerHTML = [[con.table], ...con.w.schema[con.table]].map(c => `<button class="chip k" data-a="put" data-v="${c[0]} ">${c[0]}</button>`).join('');
}
const setQ = v => { const q = $('#q'); con.past.push(q.value); q.value = v; S.sql[con.key] = v; };
A.table = t => { con.table = t; paintCols(); };
A.put = v => { const q = $('#q'), a = q.selectionStart ?? q.value.length, b = q.selectionEnd ?? a, pre = /^[,)]/.test(v) ? q.value.slice(0, a).trimEnd() : q.value.slice(0, a), gap = /[\w)]$/.test(pre) && /^[\w]/.test(v) ? ' ' : ''; setQ(pre + gap + v + q.value.slice(b)); const p = a + gap.length + v.length; q.setSelectionRange(p, p); };
A.undo = () => { if (con.past.length) { $('#q').value = S.sql[con.key] = con.past.pop(); } else toast('Nothing to undo'); };
A.peek = () => { setQ(`SELECT * FROM ${con.table} LIMIT 20`); A.run(); };
A.about = () => sheet(`<h2>${con.table}</h2><p>${esc(con.w.notes[con.table])}</p><p class="mono sm soft">${con.w.schema[con.table].map(c => c.join(' ').toLowerCase()).join('<br>')}</p>${btn('shut', 'Done', '', 'wide')}`);
function paintRes() {
  const r = con.res, el = $('#res'); if (!el) return;
  if (con.busy) { el.innerHTML = '<p class="soft">Running…</p>'; return; }
  if (con.err) { el.innerHTML = `<p class="say hot">${esc(con.err)}</p>`; return; }
  if (!r) { el.innerHTML = `<p class="soft sm">${wide() ? 'Type a query, or click a table or column to insert it.' : 'Tap tables, columns and keywords to build a query, or type.'} ${con.pins ? 'Pick a result cell to pin it as evidence.' : 'Pick a result cell to use it.'}</p>`; return; }
  const n = wide() ? 500 : 100, ord = r.rows.map((_, i) => i), z = con.sort; if (z) ord.sort((a, b) => { const x = r.rows[a][z[0]], y = r.rows[b][z[0]]; return (x === y ? a - b : x === null ? 1 : y === null ? -1 : x < y ? -1 : 1) * z[1]; });
  const many = r.rows.length > n;
  el.innerHTML = `<p class="sm soft">${r.rows.length}${r.rows.length === 50000 ? '+' : ''} row${r.rows.length === 1 ? '' : 's'}${many ? `, first ${n} shown` : ''}</p>` + (r.rows.length ? `<div class="scroll"><table><thead><tr>${r.cols.map((c, j) => `<th ${z?.[0] === j ? `aria-sort="${z[1] > 0 ? 'ascending' : 'descending'}"` : ''}><button data-a="sort" data-v="${j}">${esc(c)}</button></th>`).join('')}</tr></thead><tbody>${ord.slice(0, n).map(i => `<tr>${r.rows[i].map((v, j) => `<td data-a="cell" data-v="${i},${j}" class="${con.pins?.includes(String(v)) ? 'pin' : ''}">${v === null ? '' : esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '') + (con.pins && r.rows.length ? btn('pincol', `Pin all of ${esc(r.cols[0])} (${new Set(r.rows.map(x => x[0])).size})`, '', 'wide') : '');
}
A.sort = j => { const z = con.sort; con.sort = z?.[0] === +j ? (z[1] > 0 ? [+j, -1] : null) : [+j, 1]; const s = $('#res .scroll'), x = s.scrollLeft; paintRes(); $('#res .scroll').scrollLeft = x; };
A.run = async () => {
  const q = $('#q'), c = con, text = tidy(q.value).trim().replace(/;+$/, ''); if (!text || c.busy) return;
  if (!wide()) q.blur(); q.value = S.sql[c.key] = text; save(); c.busy = true; c.err = ''; c.sort = null; DESK.ran(c.key, text); paintRes();
  try { c.res = { ...await sql.run(c.kind, c.seed, text), sql: text }; } catch (e) { c.res = null; c.err = !/^Query stopped/.test(e.message) && /no such column|no such table|syntax|near|aggregate|ambiguous/i.test(e.message) ? 'SQL error: ' + e.message : e.message; }
  c.busy = false; if (con === c) paintRes(); return c.res;
};
A.cell = (v, el) => { if (wide()) return DESK.cell(v, el); const [i, j] = v.split(',').map(Number), x = con.res.rows[i][j], col = con.res.cols[j], s = String(x ?? ''); con.cell = [col, x];
  sheet(`<p class="soft">${esc(col)}</p><p class="mono" style="overflow-wrap:anywhere">${esc(s) || 'empty'}</p>${con.pins ? btn('pin', con.pins.includes(s) ? 'Unpin' : 'Pin as evidence', s, 'go wide') : ''}${btn('usecell', 'Filter on this value', '', 'wide')}${btn('copycell', 'Copy', '', 'wide')}`); };
A.usecell = () => { const [c, x] = con.cell; A.shut(); A.put(`${c} = ${typeof x === 'number' ? x : `'${String(x ?? '').replace(/'/g, "''")}'`} `); $('#q').scrollIntoView({ block: 'center' }); };
A.copycell = () => { const x = String(con.cell[1] ?? ''); A.shut(); copy(x, 'Value'); };
A.pin = v => { DESK.shut(); const i = con.pins.indexOf(v); i < 0 ? con.pins.push(v) : con.pins.splice(i, 1); A.shut(); con.onpin(); paintRes(); toast(i < 0 ? 'Pinned' : 'Unpinned'); };
A.pincol = () => { let n = 0; for (const x of con.res.rows) { const s = String(x[0] ?? ''); if (s && !con.pins.includes(s) && con.pins.length < 200) { con.pins.push(s); n++; } } con.onpin(); paintRes(); toast(n + ' pinned'); };

/* ------------------------------------------------ one challenge */
let ch = null;
const turnXp = () => Math.max(Math.trunc((ch.c.xp || 20) * .25), Math.trunc((ch.c.xp || 20) * (1 - .25 * ch.miss - .2 * ch.used)));
function ask(c, o) { ch = { c, miss: 0, used: 0, sel: [], over: false, ...o }; ch.order = shuffle([...(c.options || c.items || [])].map((_, i) => i)); if (c.type === 'order') while (ch.order.every((x, i) => x === i)) shuffle(ch.order); if (c.type === 'sql') openCon(ch.kind, ch.seed, ch.key, { submit: true }); else con = null; }
function askHtml() {
  const c = ch.c, t = c.type || 'choice'; let b = '';
  if (t === 'choice' || t === 'multi' || t === 'order') b = `<div id="opts">${ch.order.map((k, i) => `<button class="opt" data-a="opt" data-v="${k}" aria-pressed="false"><i>${'ABCDEFGH'[i]}</i><span>${rich((c.options || c.items)[k])}</span></button>`).join('')}</div>`;
  if (t === 'multi') b += btn('check', 'Check', '', 'go wide'); if (t === 'order') b += `<p class="soft sm">Pick them in order, first to last. Pick one again to take one back.</p>` + btn('check', 'Check order', '', 'go wide');
  if (t === 'map') b = `<input type="search" id="find" placeholder="Search techniques or type an ID" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Search techniques"><ul class="list" id="hits"></ul>`;
  if (t === 'sql') b = conHtml();
  if (t === 'sort') b = `<div id="opts">${ch.order.map(k => `<div class="sortit" data-k="${k}"><p>${rich(c.items[k][0])}</p><div class="row wrap">${c.buckets.map((n, j) => `<button class="chip" data-a="put2" data-v="${k},${j}" aria-pressed="false">${esc(n)}</button>`).join('')}</div></div>`).join('')}</div>` + btn('check', 'Check', '', 'go wide');
  if (t === 'tune') b = `<div class="widget" id="tuner"></div>` + btn('check', 'Set the threshold', '', 'go wide');
  const helpRow = ch.quick ? '' : `<div class="row" id="help">${(c.hints || []).length ? btn('hint', 'Hint') : ''}${ch.teach ? btn('teach', 'Learn this', ch.teach) : ''}${btn('skip', 'Show answer')}</div>`, h = `<h3>${rich(c.q)}</h3>`, f = '<div id="fb" aria-live="polite"></div>';
  return t === 'sql' && wide() ? `<div class="split"><section>${h}${f}${helpRow}</section><section>${b}</section></div>` : h + b + f + helpRow;
}
const askAfter = () => { if (ch.c.type === 'sql') { paintCols(); paintRes(); } if (ch.c.type === 'tune') TUNE.mount($('#tuner'), ch.c.seed); };
A.put2 = (v, el) => { if (ch.over) return; const [k, j] = v.split(',').map(Number); ch.sel[k] = j; el.parentNode.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === el)); el.closest('.sortit').classList.remove('no'); };
const fb = (h, add) => { const e = $('#fb'); if (add) e.insertAdjacentHTML('beforeend', h); else e.innerHTML = h; };
A.opt = (v, el) => {
  if (ch.over) return; const k = +v, t = ch.c.type || 'choice';
  if (t === 'choice') { const ok = k === ch.c.answer; el.classList.add(ok ? 'yes' : 'no'); if (!ok) el.disabled = true; if (ch.quick && !ok) document.querySelector(`.opt[data-v="${ch.c.answer}"]`).classList.add('yes'); return ok ? finish(true) : ch.quick ? finish(false) : missed(''); }
  const i = ch.sel.indexOf(k); i < 0 ? ch.sel.push(k) : ch.sel.splice(i, 1);
  document.querySelectorAll('.opt').forEach((b, n) => { const at = ch.sel.indexOf(+b.dataset.v); b.setAttribute('aria-pressed', at >= 0); b.querySelector('i').textContent = t === 'order' ? (at >= 0 ? at + 1 : '') : 'ABCDEFGH'[n]; });
};
A.check = () => {
  if (ch.over) return; const c = ch.c, s = ch.sel;
  if (c.type === 'order') { if (s.length < c.items.length) return toast('Use every step once'); const n = s.filter((x, i) => x === i).length; return n === s.length ? finish(true) : missed(`${n} of ${s.length} are in the right position.`); }
  if (c.type === 'sort') { if (c.items.some((_, i) => s[i] === undefined)) return toast('Place every item first'); const bad = c.items.map((x, i) => i).filter(i => s[i] !== c.items[i][1]); document.querySelectorAll('.sortit').forEach(e => { const x = bad.includes(+e.dataset.k); e.classList.toggle('no', x); e.classList.toggle('yes', !x); }); return bad.length ? missed(`${c.items.length - bad.length} of ${c.items.length} are right. The marked ones need another look.`) : finish(true); }
  if (c.type === 'tune') { const j = TUNE.judge(TUNE.dots(c.seed), +$('#tune').value / 100); return j.p >= c.p && j.r >= c.r ? finish(true) : missed(`Precision is ${Math.floor(j.p * 100)}% and recall is ${Math.floor(j.r * 100)}%.`); }
  if (!s.length) return toast('Pick at least one'); const good = s.filter(x => c.answer.includes(x)).length;
  good === c.answer.length && good === s.length ? finish(true) : missed(`${good} right, ${s.length - good} wrong, ${c.answer.length - good} still missing.`);
};
A.tech = id => {
  if (ch?.pick) return ch.pick(id); if (ch.over) return; const [n, st] = K.tech.get(id), now = K.tech.current(id);
  if (ch.c.accept.includes(id)) return finish(true);
  if (st === 'revoked' && ch.c.accept.includes(now)) return fb(`<p class="say">Right idea, stale ID. ${id} was replaced by ${now}. Choose the current one.</p>`);
  missed(`${id} is ${n}.`);
};
const hitsHtml = q => K.tech.find(q).map(h => `<li><button class="item" data-a="tech" data-v="${h.id}"><span class="num">${h.id}</span><span>${esc(h.name)}${h.stale ? `<small>${esc(h.stale)}</small>` : ''}</span></button></li>`).join('') || (q.trim() ? '<li class="soft pad">Nothing matches. Try fewer or shorter words.</li>' : '');
A.hint = () => { const h = ch.c.hints; if (ch.used < h.length) { fb(`<p class="say"><span class="ice">Hint ${ch.used + 1} of ${h.length}.</span> ${rich(h[ch.used])}</p>`, 1); ch.used++; } else toast('No more hints for this one'); $('#fb').lastElementChild?.scrollIntoView({ block: 'nearest' }); };
A.skip = () => { if (!ch.over) { reveal(); finish(false, true); } };
function reveal() {
  const c = ch.c, a = { choice: () => rich(c.options[c.answer]), multi: () => c.answer.map(i => rich(c.options[i])).join('<br>'), order: () => c.items.map((x, i) => `${i + 1}. ${rich(x)}`).join('<br>'), map: () => c.accept.map(i => `${i} ${esc(K.tech.get(i)[0])}`).join('<br>'), sort: () => c.items.map(x => `${rich(x[0])}: <b>${esc(c.buckets[x[1]])}</b>`).join('<br>'), tune: () => { for (let t = 0; t <= 100; t++) { const j = TUNE.judge(TUNE.dots(c.seed), t / 100); if (j.p >= c.p && j.r >= c.r) return `A threshold of ${t} works.`; } }, sql: () => '' }[c.type || 'choice']();
  if (a) fb(`<div class="say"><p class="soft sm">Answer</p><p>${a}</p></div>`);
}
function missed(note) { ch.miss++; buzz(60); $('#main').classList.remove('shake'); void $('#main').offsetWidth; $('#main').classList.add('shake'); if ((ch.c.type || 'choice') === 'choice' && ch.c.options.length === 2 || (ch.miss >= 4 && ch.c.type !== 'sql')) { reveal(); return finish(false, true); } fb(`<p class="say hot">Not that. ${esc(note)}</p>`); }
function finish(ok, keep) {
  ch.over = true; const c = ch.c, xp = turnXp(); if (!keep) fb(''); $('#help')?.remove(); document.querySelectorAll('[data-a=check],[data-a=answer]').forEach(b => b.remove());
  if (c.type === 'sql') fb(`<div><p class="soft sm">One way to do it</p><pre class="wrap">${esc(c.solution)}</pre></div>`, 1);
  if (c.why || ok) fb(`<div class="say" style="margin-top:12px"><p class="${ok ? 'ice' : 'soft'}"><b>${ok ? 'Correct.' : ch.quick ? 'Not that.' : ch.fail || 'Not cleared. It stays open for you.'}</b></p>${c.why ? `<p>${rich(c.why)}</p>` : ''}</div>`, 1);
  fb(btn('next', 'Continue', '', 'go wide', 'style="margin-top:14px"'), 1); ch.done?.(ok, xp); $('[data-a=next]').scrollIntoView({ block: 'end', behavior: reduced ? 'auto' : 'smooth' });
}
A.next = () => ch.next();
A.answer = async () => {
  if (ch.over || con.busy) return; const c = ch.c, text = tidy($('#q').value).trim().replace(/;+$/, ''); let r = con.res; const me = ch; if (!text) return toast('Write a query first'); if (!r || r.sql !== text) r = await A.run(); if (!r || ch !== me) return;
  if (c.mode === 'entities') {
    const truth = c.truth.flatMap(k => con.w.truth[k]), got = r.rows.map(x => x[0]), s = K.score(got, truth); if (s.f >= .999) return finish(true); ch.miss++; buzz(60);
    fb(`<div class="say"><div class="score"><span>Precision</span>${bar(s.p, 'var(--hot)')}<span class="num">${Math.round(s.p * 100)}%</span><span>Recall</span>${bar(s.r)}<span class="num">${Math.round(s.r * 100)}%</span></div>${K.explain(got, con.w).map(n => `<p>${esc(n)}</p>`).join('')}${s.tp || !r.rows.length ? '' : `<p>The first column is scored. Yours is “${esc(r.cols[0])}”.</p>`}<p class="soft">Refine the query and submit again.</p></div>`);
  } else {
    const want = (await sql.run(con.kind, con.seed, c.solution)).rows; if (ch !== me) return; if (K.same(r.rows, want, K.isOrdered(c.solution), c.tol || 0)) return finish(true); ch.miss++; buzz(60);
    fb(`<p class="say">Expected ${want.length} row(s) by ${want[0]?.length || 0} column(s). You sent ${r.rows.length} by ${r.cols.length}. ${want.length === r.rows.length && want[0]?.length === r.cols.length ? 'The shape is right, the values or their order differ.' : ''}</p>`);
  }
  $('#fb').scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
};

/* ------------------------------------------------ base, missions */
const seedFor = m => `${S.crew || S.name.toLowerCase()}:${m.id}`, doneIn = m => Object.keys(S.done[m.id] || {}).length;
V.base = () => {
  const r = rank();
  if (!S.name) return `<div class="hero">${ART.hero(.35)}</div><div class="pad"><h1>Someone is hiding in the telemetry</h1><p>Find them, prove it, and write it so a stranger would act on it.</p><label for="name">Pick a call sign</label><input type="text" id="name" maxlength="24" autocomplete="off" autocapitalize="words" placeholder="Nightowl">${btn('enlist', 'Start first shift', '', 'go wide')}<p class="soft sm">Use the call sign from the terminal game to get the same evidence in missions. All data here is synthetic.</p></div>`;
  const m = C.missions.find(m => doneIn(m) < m.challenges.length), run = S.daily.run === day(), open = Object.values(cases).filter(c => !c.submitted).sort((a, b) => b.t - a.t)[0];
  const due = allCards().filter(c => cardDue(c.id)).length, nl = nextLesson();
  return `<div class="hero">${ART.hero(.35 + r.i * .072)}<div><h2>${esc(S.name)}</h2><p class="soft">${esc(r.name)}</p></div></div><div class="xpbar">${bar(r.part)}<p class="sm soft">${r.hi ? `${r.hi - S.xp} XP to ${esc(C.ranks[r.i + 1][1])}` : 'Top rank'}</p></div>
<button class="daily" data-a="daily" ${run ? 'disabled' : ''}><span><b>${run ? 'Daily run done' : 'Daily run'}</b>${run ? 'A new one appears at midnight' : 'Three cards, two frameworks, one query'}</span><b>${streak()}</b><span>day<br>streak</span></button>
<div class="pad"><h2>Pick up the trail</h2><ul class="list">${nl ? item('lesson', nl.l.id, pic(ART.icons2('learn')), nl.l.title, `Next lesson, from ${nl.c.title}`) : ''}${m ? item('mission', m.id, ring(doneIn(m), m.challenges.length), m.title, m.brief.split('. ')[0].replace(/\.?$/, '.')) : ''}${open ? item('go', 'case|' + open.id, pic(ART.icons2('cases')), caseTitle(open), 'Report in progress') : item('tab', 'cases', pic(ART.icons2('cases')), 'Open a case', 'Investigate, write, get graded by Claude')}${item('go', 'ir', pic(ART.dish(150)), 'Dead Reckoning', 'An antenna is moving by itself')}${item('review', '', pic(ART.cards), 'Card review', due ? `${due} cards due` : 'Nothing due today')}</ul></div>`;
};
ART.icons2 = n => `<svg viewBox="0 0 24 24" style="width:28px;height:28px;fill:none;stroke:var(--ice);stroke-width:2;stroke-linejoin:round"><path d="${ART.icons[n]}"/></svg>`;
A.enlist = () => { const n = $('#name').value.trim().slice(0, 24); if (!n) return toast('Type a call sign first'); S.name = n; save(); go('base'); };
V.missions = () => `<div class="pad"><h1>Missions</h1><p class="soft">Eleven guided missions. SQL runs on real tables with planted threats and innocent look-alikes.</p><ul class="list cols">${C.missions.map(m => item('mission', m.id, ring(doneIn(m), m.challenges.length), m.title, `${C.levels[m.level]}. ${m.gap || m.track}`)).join('')}</ul></div>`;
let mi = null;
A.mission = id => { const m = C.missions.find(m => m.id === id); sheet(`<h2>${esc(m.title)}</h2><p>${rich(m.brief)}</p><p class="soft sm">${C.levels[m.level]}. ${doneIn(m)} of ${m.challenges.length} cleared.${doneIn(m) === m.challenges.length ? ' Replays are practice and earn no XP.' : ''}</p>${btn('launch', doneIn(m) && doneIn(m) < m.challenges.length ? 'Continue' : 'Start', id, 'go wide')}${LEARN.courses.filter(c => c.missions.includes(id)).map(c => btn('open2', `${coursePart(c).passed ? 'Review' : 'Learn first'}: ${c.title}`, 'course|' + c.id, 'wide')).join('')}`); };
A.launch = id => { A.shut(); const m = C.missions.find(m => m.id === id), replay = doneIn(m) === m.challenges.length; mi = { m, replay, clean: true, earned: 0, list: m.challenges.filter(c => replay || !S.done[id]?.[c.id]), at: 0 }; go('mission', id); };
V.mission = () => {
  const { m, list, at, replay } = mi;
  if (at >= list.length) { const all = doneIn(m) === m.challenges.length; return `<div class="hero">${ART.hero(all ? .95 : .4)}</div><div class="pad"><h1>${all ? 'Mission clear' : 'Shift over'}</h1><p>${all ? `${esc(m.title)} is done.` : `${m.challenges.length - doneIn(m)} left open. Come back when you are ready.`} ${mi.earned ? `You earned ${mi.earned} XP.` : ''}</p>${btn('back', 'Back to missions', '', 'go wide')}</div>`; }
  const c = list[at];
  ask(c, { teach: LEARN.teach[m.id]?.split(' ')[m.challenges.indexOf(c)], kind: m.world, seed: seedFor(m), key: `${m.id}:${c.id}`, done(ok, xp) { mi.clean &&= ok && !ch.miss && !ch.used; if (ok && !replay) { (S.done[m.id] ||= {})[c.id] = xp; mi.earned += gain(xp, c.skills || m.skills); } if (at === list.length - 1 && !replay && doneIn(m) === m.challenges.length && mi.clean) unlock('no_hints'); }, next() { mi.at++; draw(); $('#main').scrollTop = 0; } });
  if (mi.keep?.at === at) { ch.miss = mi.keep.miss; ch.used = mi.keep.used; } mi.keep = null;
  return `<div class="pad">${bar((m.challenges.length - list.length + at) / m.challenges.length)}<p class="soft sm">${m.challenges.length - list.length + at + 1} of ${m.challenges.length}, worth ${c.xp || 20} XP</p>${askHtml()}</div>`;
};
V.mission.title = () => mi.m.title; After.mission = () => { if (mi.at < mi.list.length) askAfter(); };

/* ------------------------------------------------ a run of questions: daily run and card review */
let qz = null;
V.quiz = () => {
  if (qz.at >= qz.list.length) { if (!qz.paid) { qz.paid = true; setTimeout(qz.end); } return `<div class="hero">${ART.hero(.9)}</div><div class="pad"><h1>${esc(qz.doneTitle)}</h1><p>${qz.right} of ${qz.list.length} right.</p>${qz.after?.() || ''}${btn('back', 'Done', '', 'go wide')}</div>`; }
  const x = qz.list[qz.at]; ask(x.c, { ...x.o, done(ok, xp) { if (ok) qz.right++; x.done(ok, xp); }, next() { qz.at++; draw(); $('#main').scrollTop = 0; } });
  return `<div class="pad">${bar(qz.at / qz.list.length)}<p class="soft sm">${qz.at + 1} of ${qz.list.length}</p>${askHtml()}</div>`;
};
V.quiz.title = () => qz.title; After.quiz = () => { if (qz.at < qz.list.length) askAfter(); };
A.daily = () => {
  const d = day(), p = K.dailyPlan(d); let pts = 0; const full = ({ m, c }) => ({ c, o: { kind: m.world, seed: 'daily:' + d, key: `daily:${d}` }, done(ok, xp) { if (ok) pts += Math.max(10, xp >> 1); } });
  qz = { title: 'Daily run', doneTitle: 'Daily run done', at: 0, right: 0, list: [...[...p.cards, p.tech].map(c => ({ c, o: { quick: true }, done(ok) { if (ok) pts += 8; cardResult(c.id, ok); } })), full(p.map), full(p.sql)], end() { for (const k in S.sql) if (k.startsWith('daily:')) delete S.sql[k]; if (S.daily.run !== d) { S.daily.run = d; gain(20 + pts, ['sql', 'frameworks', 'tradecraft']); } } }; go('quiz');
};
A.review = () => {
  const due = shuffle(allCards().filter(c => cardDue(c.id))).sort((a, b) => (S.cards[a.id]?.[0] ?? 9) - (S.cards[b.id]?.[0] ?? 9)).slice(0, 12); if (!due.length) return toast('No cards are due. Come back tomorrow, or fight a boss.');
  qz = { title: 'Card review', doneTitle: 'Review done', at: 0, right: 0, list: due.map(c => ({ c, o: { quick: true }, done(ok) { cardResult(c.id, ok); if (ok) gain(5, [c.skill]); } })), end() {} }; go('quiz');
};

/* ------------------------------------------------ learn: courses of lessons, practice and a quiz */
const Q = LEARN.courses.flatMap(c => c.quiz.map((r, i) => ({ id: `q:${c.id}:${i}`, course: c.id, skill: c.skill[0], q: r[0], options: r.slice(1, 5), answer: 0, why: r[5] })));
const allCards = () => [...C.cards, ...Q.filter(q => S.cards[q.id])];   // a quiz question joins the review pile once you have met it
const PASS = 75, courseOf = id => LEARN.courses.find(c => c.id === id), lessonOf = id => { for (const c of LEARN.courses) { const i = c.lessons.findIndex(l => l.id === id); if (i >= 0) return { c, i, l: c.lessons[i] }; } };
const coursePart = c => { const read = c.lessons.filter(l => S.learn.lesson[l.id]).length, prac = c.practice.filter((_, i) => S.learn.prac[`${c.id}:${i}`]).length, best = S.learn.quiz[c.id] || 0, passed = best >= PASS; return { read, prac, best, passed, n: read + prac + (passed ? 1 : 0), of: c.lessons.length + c.practice.length + 1 }; };
const nextLesson = () => { for (const c of LEARN.courses) if (!coursePart(c).passed) { const l = c.lessons.find(l => !S.learn.lesson[l.id]); if (l) return { c, l }; } };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
A.open2 = v => { A.shut(); go(...v.split('|')); };
V.learn = () => {
  const nl = nextLesson(), due = allCards().filter(c => cardDue(c.id)).length, passed = LEARN.courses.filter(c => coursePart(c).passed).length;
  return `<div class="pad"><h1>Learn</h1><p class="soft">Short lessons, hands-on practice and a quiz for each skill. All of it earns XP. If you already know a topic, go straight to its quiz.</p>${nl ? btn('lesson', `Next lesson: ${esc(nl.l.title)}`, nl.l.id, 'go wide') : ''}
<h2>Courses</h2><p class="sm soft">${passed} of ${LEARN.courses.length} quizzes passed</p><ul class="list cols">${LEARN.courses.map(c => { const p = coursePart(c); return item('go', 'course|' + c.id, ring(p.n, p.of), c.title, p.passed ? `Quiz passed with ${p.best}%` : `${plural(c.lessons.length, 'lesson')}, ${c.practice.length} practice tasks, quiz`); }).join('')}</ul>
<h2>Keep it fresh</h2><ul class="list">${item('review', '', pic(ART.cards), 'Card review', due ? `${due} cards due. Quiz questions you have met come back here.` : 'Nothing due today')}</ul></div>`;
};
V.course = id => {
  const c = courseOf(id), p = coursePart(c), tick = on => `<span class="tick ${on ? 'on' : ''}">${on ? '<svg viewBox="0 0 24 24"><path d="M5 13l5 5 9-11"/></svg>' : ''}</span>`;
  const use = [...c.missions.map(m => { const x = C.missions.find(x => x.id === m); return item('mission', m, ring(doneIn(x), x.challenges.length), x.title, 'Mission'); }), ...(c.drills || []).map(d => item('open', d, pic(ART.icons2('cases')), C.drills[d].title, 'Writing drill, graded by Claude')), ...(c.arena ? [item('go', c.arena[1], pic(ART.icons2('arena')), c.arena[0], 'Arena')] : [])];
  return `<div class="pad"><h1>${esc(c.title)}</h1><p class="soft sm">You will be able to</p><ul class="goals">${c.goal.map(g => `<li>${esc(g)}</li>`).join('')}</ul>
<h2>Lessons</h2><ul class="list">${c.lessons.map((l, i) => item('lesson', l.id, tick(S.learn.lesson[l.id]), l.title, `Lesson ${i + 1}, ${l.steps.length} short steps`)).join('')}</ul>
<h2>Practice</h2><p class="soft sm">${p.prac} of ${c.practice.length} tasks cleared. Take as many tries as you need.</p>${btn('practice', p.prac === c.practice.length ? 'Practise again' : p.prac ? 'Continue practice' : 'Start practice', id, p.read === c.lessons.length && p.prac < c.practice.length ? 'go wide' : 'wide')}
<h2>Quiz</h2><p class="soft sm">Eight questions, one try each. ${PASS}% passes. ${p.best ? `Your best is ${p.best}%.` : ''}</p>${btn('exam', p.passed ? 'Take it again' : 'Take the quiz', id, p.prac === c.practice.length && !p.passed ? 'go wide' : 'wide')}
<h2>Use it</h2><ul class="list">${use.join('')}</ul></div>`;
};
V.course.title = id => courseOf(id).title;

let ls = null;
const asTask = s => s.options && s.answer === undefined ? { ...s, type: 'choice', answer: 0 } : s, isTask = s => s.q !== undefined;
A.lesson = id => { ls = { ...lessonOf(id), at: 0, right: 0, checks: 0, paid: 0 }; if (view[0] === 'lesson') { view = ['lesson', id]; draw(); $('#main').scrollTop = 0; } else go('lesson', id); };
A.teach = id => { mi.keep = { at: mi.at, miss: ch.miss, used: ch.used }; A.lesson(id); };
A.step = v => { ls.at = Math.max(0, ls.at + +v); draw(); $('#main').scrollTop = 0; $('#main').focus({ preventScroll: true }); };
V.lesson = () => {
  const { c, i, l, at } = ls, s = l.steps[at];
  if (!s) {
    if (!ls.over) { ls.over = true; const k = 'learn:' + l.id; for (const x in S.sql) if (x.startsWith(k)) delete S.sql[x]; if (!S.learn.lesson[l.id]) { S.learn.lesson[l.id] = day(); ls.paid = 15 + 5 * ls.right; setTimeout(() => { gain(ls.paid, c.skill); unlock('learner'); }); } }
    const nx = c.lessons[i + 1], fromMission = stack.at(-1)?.[0][0] === 'mission';
    return `<div class="hero">${ART.hero(.35 + .5 * (i + 1) / c.lessons.length)}</div><div class="pad"><h1>Lesson done</h1><p>${ls.checks ? `${ls.right} of ${plural(ls.checks, 'check')} right first time. ` : ''}${ls.paid ? `You earned ${ls.paid} XP.` : 'You have already earned the XP for this one.'}</p>${fromMission ? btn('back', 'Back to the mission', '', 'go wide') : ''}${nx ? btn('lesson', `Next: ${esc(nx.title)}`, nx.id, fromMission ? 'wide' : 'go wide') : fromMission ? '' : btn('fromlesson', 'Practise it', c.id, 'go wide')}${fromMission ? '' : btn('back', 'Done', '', 'wide')}</div>`;
  }
  const top = `${bar(at / l.steps.length)}<p class="soft sm">${at + 1} of ${l.steps.length}</p>`;
  ch = null; con = null;
  if (isTask(s)) { ask(asTask(s), { fail: 'Here is the idea.', done(ok) { ls.checks++; if (ok && !ch.miss && !ch.used) ls.right++; }, next() { A.step(1); } }); return `<div class="pad">${top}${askHtml()}</div>`; }
  let b = (s.p || []).map(p => `<p>${rich(p)}</p>`).join('');
  if (s.table) b += `<div class="scroll"><table class="read"><thead><tr>${s.table[0].map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${s.table[1].map(r => `<tr>${r.map(x => `<td>${rich(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  if (s.bars) b += `<div class="gauge">${s.bars.map(([n, v, note]) => `<div><b>${esc(n)}</b>${bar(v / 100, v >= 70 ? 'var(--hot)' : '')}<span class="soft sm">${esc(note)}</span></div>`).join('')}</div>`;
  if (s.w) b += `<div class="widget" id="wid"></div>`;
  if (s.find) b += `<input type="search" id="find" placeholder="Search techniques" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Search techniques"><ul class="list" id="hits"></ul>`;
  if (s.sql) { const key = `learn:${l.id}:${at}`; S.sql[key] = s.sql; openCon(s.world, 'academy', key); con.table = (s.sql.match(/FROM (\w+)/g) || []).map(x => x.slice(5)).find(x => con.w.schema[x]) || con.table; b += conHtml(); }
  return `<div class="pad">${top}<h2>${esc(s.h)}</h2>${b}<div class="row">${at ? btn('step', 'Previous', '-1', '', 'style="flex:none"') : ''}${btn('step', 'Continue', '1', s.sql ? '' : 'go')}</div></div>`;
};
V.lesson.title = () => ls.l.title;
After.lesson = () => { const s = ls.l.steps[ls.at]; if (!s) return; if (isTask(s)) return askAfter(); if (s.sql) { paintCols(); paintRes(); } if (s.w) WIDGETS[s.w]($('#wid')); if (s.find) ch = { over: true, pick(id) { const [n, st, note] = K.tech.get(id); toast(`${id}: ${n}`); } }; };
A.fromlesson = id => { back(); if (view[0] !== 'course') go('course', id); A.practice(id); };
A.practice = id => {
  const c = courseOf(id), key = i => `${id}:${i}`, open = c.practice.map((t, i) => ({ t, i })).filter(x => !S.learn.prac[key(x.i)]), again = !open.length; let xp0 = 0;
  qz = { title: 'Practice', doneTitle: 'Practice done', at: 0, right: 0, list: (again ? c.practice.map((t, i) => ({ t, i })) : open).map(({ t, i }) => ({ c: asTask(t), o: { kind: t.world, seed: 'academy', key: 'learn:p:' + key(i) }, done(ok, xp) { if (ok && !S.learn.prac[key(i)]) { S.learn.prac[key(i)] = Math.max(1, xp); xp0 += gain(xp, c.skill); } } })),
    after: () => `<p class="soft">${xp0 ? `You earned ${xp0} XP.` : again ? 'Repeats are for practice and earn no XP.' : ''} ${coursePart(c).prac < c.practice.length ? 'Open tasks stay on the course page.' : 'Every task is cleared, so the quiz is next.'}</p>`, end() { for (const k in S.sql) if (k.startsWith('learn:')) delete S.sql[k]; save(); } }; go('quiz');
};
A.exam = id => {
  const c = courseOf(id), pool = [...Q.filter(q => q.course === id), ...C.cards.filter(x => c.cards.includes(x.id))], miss = []; let note = '';
  const list = shuffle(pool).slice(0, 8);
  const pay = () => { const pct = Math.round(100 * qz.right / qz.list.length), old = S.learn.quiz[id] || 0; S.learn.quiz[id] = Math.max(old, pct); let xp = 0; if (pct >= PASS && old < PASS) xp += 60; if (pct === 100 && old < 100) xp += 20; note = pct >= PASS ? `Passed with ${pct}%.` : `${pct}%. You need ${PASS}% to pass.`; if (xp) note += ` You earned ${xp} XP.`; save(); return { pct, xp }; };
  let res = null;
  qz = { title: c.title, doneTitle: 'Quiz done', at: 0, right: 0, list: list.map(q => ({ c: { type: 'choice', ...q }, o: { quick: true }, done(ok) { cardResult(q.id, ok); if (!ok) miss.push(q); } })),
    after: () => { res ||= pay(); return `<p><b class="${res.pct >= PASS ? 'ice' : 'hot'}">${note}</b></p>${miss.length ? `<h2>Look at these again</h2><ul class="list">${miss.map(q => `<li class="missq"><p>${rich(q.q)}</p><p class="ice">${rich(q.options[q.answer])}</p></li>`).join('')}</ul><p class="soft sm">They are waiting in your card review.</p>` : ''}${res.pct < PASS ? btn('retry', 'Try again', id, 'wide') : ''}`; },
    end() { gain(res.xp, c.skill); if (res.pct >= PASS) unlock('scholar'); if (res.pct === 100) unlock('ace'); if (LEARN.courses.every(c => coursePart(c).passed)) unlock('graduate'); } }; go('quiz');
};
A.retry = id => { back(); A.exam(id); };

/* ------------------------------------------------ cases */
const caseTitle = c => (C.cases[c.kind] || C.drills[c.kind]).title;
let tab = 'evidence', sampler = null, wait = null;
V.cases = () => { const mine = Object.values(cases).sort((a, b) => b.t - a.t);
  return `<div class="pad"><h1>Case desk</h1><p class="soft">Work the evidence, write the report, then get it graded: half against the known answers, half by Claude as your senior reviewer.</p>${mine.length ? `<h2>Your cases</h2><ul class="list">${mine.map(c => item('go', 'case|' + c.id, `<span class="ring" style="--w:${c.final || 0}%">${c.final ? K.letter(c.final) : ''}</span>`, caseTitle(c), `${c.id}. ${c.final ? `Final ${c.final}` : c.submitted ? `Checks ${c.last}, needs review` : 'In progress'}`)).join('')}</ul>` : ''}
<h2>Open an investigation</h2><ul class="list cols">${Object.entries(C.cases).map(([k, c]) => item('open', k, pic(ART.icons2('cases')), c.title.replace(/[A-Z]{3,}/g, w => w[0] + w.slice(1).toLowerCase()), `${C.levels[c.level]}. Up to ${c.xp} XP`)).join('')}</ul><h2>Writing drills</h2><ul class="list cols">${Object.entries(C.drills).map(([k, c]) => item('open', k, pic(ART.icons2('missions')), c.title, `${c.limit} words or fewer`)).join('')}</ul></div>`; };
A.open = k => { const x = C.cases[k], d = C.drills[k]; sheet(`<h2>${esc((x || d).title)}</h2><p>${esc(x ? x.ask : d.prompt)}</p>${x ? `<p class="soft sm">Your report should identify: ${x.find.map(f => esc(f[0])).join(', ')}.</p>` : ''}${btn('take', 'Take the case', k, 'go wide')}`); };
A.take = k => { A.shut(); const seed = C.cases[k] && S.crew ? S.crew.replace(/[^\w-]/g, '').slice(0, 24) || rid() : rid(), id = `${k.toUpperCase()}-${seed}`; if (!cases[id]) saveCase({ id, kind: k, seed, opened: day(), sec: {}, pins: [], submitted: null }); tab = C.cases[k] ? 'evidence' : 'report'; go('case', id); };
const textOf = c => C.drills[c.kind] ? c.sec.text || '' : `# ${caseTitle(c)}\n\nCase: ${c.id}\n\n` + C.sections.map(([s]) => `## ${s}\n${(c.sec[s] || '').replace(/^##/gm, '###')}\n`).join('\n');
V.case = id => { const c = cases[id], x = C.cases[c.kind]; if (x && wide()) return DESK.bench(c, x);
  return `<div class="pad"><div class="seg">${(x ? [['evidence', 'Evidence'], ['report', 'Report'], ['submit', 'Grade']] : [['report', 'Write'], ['submit', 'Grade']]).map(([k, n]) => `<button data-a="ctab" data-v="${k}" aria-pressed="${tab === k}">${n}</button>`).join('')}</div><div id="cbody"></div></div>`; };
V.case.title = id => caseTitle(cases[id]);
After.case = id => { if (C.cases[cases[id].kind] && wide()) return DESK.afterBench(cases[id]); const c = cases[id], el = $('#cbody'); if (tab === 'evidence' && !C.cases[c.kind]) tab = 'report';
  if (tab === 'evidence') { openCon(C.cases[c.kind].world, 'case:' + c.seed, 'case:' + id, { pins: c.pins, onpin: () => { saveCase(c); $('#pinned').textContent = pinned(c); } }); el.innerHTML = `<p>${esc(C.cases[c.kind].ask)}</p><p class="sm ice" id="pinned">${pinned(c)}</p>${conHtml()}`; paintCols(); paintRes(); }
  else if (tab === 'report') { el.innerHTML = C.drills[c.kind] ? drillHtml(c) : reportHtml(c); count(c); }
  else paintSubmit(); };
const pinned = c => `${c.pins.length} item${c.pins.length === 1 ? '' : 's'} pinned as evidence`;
A.ctab = v => { flush(); tab = v; if (DESK.side()) return; draw(); $('#main').scrollTop = 0; };
const drillHtml = c => { const d = C.drills[c.kind]; return `<h3>${esc(d.prompt)}</h3><ul class="say" style="padding-left:32px">${d.facts.map(f => `<li>${esc(f)}</li>`).join('')}</ul><textarea id="sec-text" data-sec="text" rows="10" style="margin-top:14px" placeholder="Write here">${esc(c.sec.text || '')}</textarea><p class="num" id="wc" style="margin-top:8px"></p>${btn('ctab', 'Go to grading', 'submit', 'go wide', 'style="margin-top:12px"')}`; };
const reportHtml = c => C.sections.map(([s, h], i) => `<details ${c.openSec === s || (!c.openSec && !i) ? 'open' : ''} data-s="${esc(s)}"><summary class="${c.sec[s]?.trim() ? 'full' : ''}">${esc(s)}<span></span></summary><p class="soft sm">${esc(h)}</p><textarea id="sec-${i}" data-sec="${esc(s)}" rows="5" ${/Ind|Tech/.test(s) ? 'class="mono" autocapitalize="off" autocorrect="off" spellcheck="false"' : ''} aria-label="${esc(s)}">${esc(c.sec[s] || '')}</textarea>${s === 'Indicators' || s === 'Ruled out' ? `<div class="row">${btn('addpins', c.pins.length ? `Add from ${c.pins.length} pinned` : 'Nothing pinned yet', s, '', c.pins.length ? '' : 'disabled')}</div>` : s === 'Techniques' ? `<div class="row">${btn('addtech', 'Find a technique')}</div>` : ''}</details>`).join('') + btn('ctab', 'Go to grading', 'submit', 'go wide', 'style="margin-top:16px"');
function count(c) { document.querySelectorAll('[data-sec]').forEach(t => { const n = K.words(t.value).length, d = t.closest('details'); if (d) { d.querySelector('summary span').textContent = n ? n + ' words' : ''; d.querySelector('summary').classList.toggle('full', !!t.value.trim()); } else $('#wc').textContent = `${n} of ${C.drills[c.kind].limit} words`; }); }
const flush = () => { if (view[0] === 'case') { const c = cases[view[1]]; let ch = false; document.querySelectorAll('[data-sec]').forEach(t => { if ((c.sec[t.dataset.sec] || '') !== t.value) { c.sec[t.dataset.sec] = t.value; ch = true; } }); if (ch) saveCase(c); } };
const addTo = (s, lines) => { const t = document.querySelector(`[data-sec="${s}"]`); t.value = (t.value.trimEnd() + '\n' + lines.join('\n')).trimStart() + '\n'; flush(); count(cases[view[1]]); };
A.addpins = s => { const c = cases[view[1]]; sheet(`<h2>Add to ${esc(s)}</h2><p class="soft">${s === 'Indicators' ? 'Add only what you would act on. A benign ID here costs points.' : 'Name the look-alikes you cleared.'}</p>${btn('pinall', 'Add all that are not in the report', s, 'go wide')}<ul class="list">${c.pins.slice(0, 200).map(p => `<li class="row" style="padding:4px 0"><span class="mono sm" style="flex:1;overflow-wrap:anywhere">${esc(p)}</span>${btn('pinone', 'Add', s + '|' + p, '', 'style="flex:none"')}${btn('pindrop', 'Remove', s + '|' + p, '', 'style="flex:none"')}</li>`).join('')}</ul>${btn('shut', 'Done', '', 'wide')}`); };
A.pinone = v => { const i = v.indexOf('|'); addTo(v.slice(0, i), ['- ' + v.slice(i + 1)]); toast('Added'); };
A.pindrop = v => { const i = v.indexOf('|'), c = cases[view[1]]; c.pins = c.pins.filter(p => p !== v.slice(i + 1)); saveCase(c); A.addpins(v.slice(0, i)); };
A.pinall = s => { const c = cases[view[1]], used = (c.sec.Indicators || '') + (c.sec['Ruled out'] || ''), left = c.pins.filter(p => !used.includes(p)); addTo(s, left.map(p => '- ' + p)); A.shut(); toast(left.length + ' added'); };
A.addtech = () => { ch = { over: true, pick(id) { A.shut(); addTo('Techniques', [`- ${id} ${K.tech.get(id)[0]}: `]); ch = null; } }; sheet(`<h2>Find a technique</h2><input type="search" id="find" placeholder="valid accounts, T1078, prompt" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Search techniques"><ul class="list" id="hits"></ul>${btn('shut', 'Cancel', '', 'wide')}`); };
const partsHtml = p => `<div class="score">${p.map(([n, x, m]) => `<span>${esc(n)}</span>${bar(x / m, x / m < .5 ? 'var(--hot)' : '')}<span class="num">${x}/${m}</span>`).join('')}</div>`;
function paintSubmit() {
  if (view[0] !== 'case' || tab !== 'submit') return; const c = cases[view[1]], el = $('#cbody'), drill = !!C.drills[c.kind], now = K.sha(textOf(c)), sub = c.sub;
  let h = '';
  if (c.final) h += `<div class="say row"><p class="big ${c.final >= 80 ? 'ice' : 'hot'}">${K.letter(c.final)}</p><p><b>Best final grade: ${c.final}</b><br><span class="soft sm">The average of the checks and the review</span></p></div>`;
  if (!sub || sub.sha !== now) h += `<h2>${sub ? 'Submit your revision' : 'Ready to submit?'}</h2><p class="soft">${sub ? 'Revisions earn no more XP from the checks, but a better review still pays the difference.' : 'Your first submission is the one that counts for XP. The draft check looks at style and structure only and gives no answers away.'}</p><div class="row">${btn('draft', 'Check my draft')}${btn('submit', 'Submit', '', 'go')}</div><div id="draft"></div>`;
  if (sub) {
    h += `<h2>Evidence checks: ${sub.score}</h2>${partsHtml(sub.parts)}${sub.notes.length ? `<ul class="sm" style="padding-left:20px">${sub.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}`;
    const v = c.verdict; h += `<h2>Review by Claude${v ? `: ${c.review}` : ''}</h2>`;
    if (v) h += `${partsHtml(C.rubric.map(([k]) => [k[0].toUpperCase() + k.slice(1).replace('_', ' '), v.scores[k], 10]))}<p>${esc(v.summary)}</p>${[['What worked', v.strengths], ['Fix next', v.fixes], ['Rewrite', v.rewrite], ['Be ready to answer', v.interview_question]].map(([t, x]) => { const l = [].concat(x || []).filter(Boolean); return l.length ? `<div class="say"><h3>${t}</h3>${l.map(i => `<p>${esc(i)}</p>`).join('')}</div>` : ''; }).join('')}`;
    if (!v || c.vsha !== sub.sha) h += wait ? `<p class="say" aria-live="polite">Claude is reading your report. This can take a minute or two.</p>${btn('cancel', 'Cancel', '', 'wide')}` : `<p class="soft">Claude scores six things a senior reviewer would, from your bottom line to your recommendations. It sees the answer key.</p>${sampler ? btn('grade', 'Ask Claude to review it', '', 'go wide') : sampler === null ? '<p class="sm soft">Connecting to Claude…</p>' : ''}${btn('manual', 'Review it in a chat instead', '', 'wide')}`;
  }
  if (DESK.canSave) h += btn('savemd', 'Save the report as a file', '', 'wide');
  h += `<p class="sm soft">Never put real mission, customer or government data in a report here.</p>`; el.innerHTML = h;
}
const SAFE = ['Structure', 'Calibration', 'Bottom line', 'Length', 'Uses the evidence', 'Leads to action'];
A.draft = () => { const c = cases[view[1]], g = K.grade(c.kind, c.seed, textOf(c)); $('#draft').innerHTML = `<div class="say">${partsHtml(g.parts.filter(p => SAFE.includes(p[0])))}${g.notes.filter(n => /^(Bottom line|No |Likelihood|Vague|Empty)/.test(n) || / words|is revoked|not a real ID/.test(n)).map(n => `<p class="sm">${esc(n)}</p>`).join('')}</div>`; };
A.submit = () => {
  const c = cases[view[1]], text = textOf(c), drill = !!C.drills[c.kind], body = drill ? text : Object.values(c.sec).join(' '); if (K.words(body).length < (drill ? 15 : 60)) return toast('The report is almost empty. Write it first.');
  const g = K.grade(c.kind, c.seed, text), first = !c.submitted, full = drill ? 80 : C.cases[c.kind].xp; c.sub = { text, sha: K.sha(text), score: g.score, parts: g.parts, notes: g.notes }; c.last = g.score; c.submitted ||= day();
  if (first) { S.reports.push({ id: c.id, day: day(), score: g.score, final: null }); gain(Math.trunc(Math.trunc(full / 2) * g.score / 100), drill ? ['writing'] : C.cases[c.kind].skills); if (!drill) { unlock('report1'); if (g.score >= 60 && !g.fp.length) unlock('no_fp'); } save(); }
  saveCase(c); paintSubmit(); $('#main').scrollTop = 0;
};
const packetOf = c => K.packet(c.id, c.kind, c.seed, c.sub.text, c.sub);
function verdict(c, v, sha) {
  if (c.sub.sha !== sha) throw new Error('This review is for an older version of the report. Ask for a new one.');
  const an = Math.round(C.rubric.reduce((a, [k]) => a + v.scores[k], 0) / (10 * C.rubric.length) * 100), fin = Math.round((c.last + an) / 2), drill = !!C.drills[c.kind], due = Math.trunc(Math.trunc((drill ? 80 : C.cases[c.kind].xp) / 2) * an / 100);
  if (due > (c.paid || 0)) gain(due - (c.paid || 0), ['writing']); Object.assign(c, { review: an, verdict: v, vsha: sha, final: Math.max(fin, c.final || 0), paid: Math.max(due, c.paid || 0) }); saveCase(c);
  const r = S.reports.find(r => r.id === c.id); if (r) r.final = c.final; if (fin >= 90 && !drill) unlock('report_a'); save();
}
A.grade = async () => {
  const c = cases[view[1]], sha = c.sub.sha, ac = wait = new AbortController(); paintSubmit();
  try { verdict(c, K.checkVerdict(await sampler.json(packetOf(c), { modelTier: 'complex', signal: ac.signal })), sha); toast('Review in'); }
  catch (e) { if (!ac.signal.aborted) { if (e.code === 'not_granted') sampler = false; toast(e.code === 'rate_limited' ? 'Claude is busy or you hit a usage limit. Try again later.' : e.code === 'not_granted' ? 'Claude is not allowed on this page. Use the chat route below.' : e.message || 'The review failed. Try again.', 5000); } }
  finally { if (wait === ac) wait = null; paintSubmit(); }
};
A.cancel = () => { wait?.abort(); wait = null; paintSubmit(); };
A.manual = () => sheet(`<h2>Review in a chat</h2><p>Copy the packet, paste it into any Claude chat, then paste the whole reply here.</p>${btn('packet', 'Copy review packet', '', 'go wide')}<textarea id="vtext" rows="6" placeholder="Paste Claude's reply" aria-label="Claude's reply"></textarea>${btn('import', 'Import review', '', 'wide')}<p class="soft sm">The packet holds the answer key.</p>`);
A.packet = () => copy(packetOf(cases[view[1]]), 'Packet');
A.import = () => { const c = cases[view[1]]; try { const v = K.readVerdict(tidy($('#vtext').value)); if (v.case_id !== c.id) throw new Error(`This review is for ${v.case_id}, not ${c.id}.`); verdict(c, v, v.report_sha); A.shut(); paintSubmit(); } catch (e) { toast(e.message, 4500); } };

/* ------------------------------------------------ arena */
V.arena = () => `<div class="pad"><h1>Arena</h1><ul class="list">${item('signal', '', pic(ART.swipe), 'Signal or noise', `Swipe 60 seconds of alerts. Best ${S.arcade}`)}${item('go', 'ir', pic(ART.dish(150)), 'Dead Reckoning', 'Live response on an antenna controller')}${item('review', '', pic(ART.cards), 'Card review', `${C.cards.filter(c => cardDue(c.id)).length} due, spaced repetition`)}</ul><h2>Detection Forge</h2><p class="soft">Tune a detector on labelled practice data, then fire it at three ranges you have not seen.</p><ul class="list cols">${Object.entries(C.forge).map(([k, j]) => item('go', 'forge|' + k, pic(ART.forge), j.title, S.forge[k] || S.forgePy[k] ? `Best F1 ${Math.max(S.forge[k] || 0, S.forgePy[k] || 0).toFixed(2)}` : `Up to ${wide() ? j.xp : j.xp >> 1} XP`)).join('')}</ul><h2>Bosses</h2><ul class="list cols">${C.bosses.map(b => item('go', 'boss|' + b.id, pic(ART[b.id]), title(b.name), S.xp < b.need ? `Locked until ${b.need} XP` : S.bosses[b.id] ? 'Defeated. Fight again' : `${b.hp} HP`, '', S.xp < b.need)).join('')}</ul></div>`;
const title = s => s.toLowerCase().replace(/(^|[\s-])\w/g, x => x.toUpperCase());

/* Signal or noise */
const alertOf = () => {
  const n = (a, b) => a + Math.floor(Math.random() * (b - a + 1)), host = 'ws-' + String(n(1, 400)).padStart(3, '0'), ip = ['192.0.2', '198.51.100', '203.0.113'][n(0, 2)] + '.' + n(2, 254), many = n(900, 9000);
  const L = [[`IOC match: ${ip}, feed entry ${n(500, 1600)} days old|${many} internal hosts contacted it this month|ASN: large CDN`, 'n', 'Old indicator, shared infrastructure, seen everywhere.'], [`${host}: winword.exe started powershell.exe -enc|Outbound to ${ip}, first seen today|1 host in the fleet`, 's', 'Office spawning encoded PowerShell with a rare destination.'], [`${host} contacted ${ip} every ${n(30, 60) * 60} s, jitter 0.1%|${many} hosts do the same|Process: signed EDR agent`, 'n', 'Regular, but it is the whole fleet and a known agent.'],
    [`${host} contacted ${ip} every ~${n(6, 14)} min, jitter 18%|1 host in the fleet, domain registered 9 days ago|Process: rundll32.exe`, 's', 'Rare, young, automated, wrong process.'], [`Modbus write to acu-plc${n(1, 4)} from hmi-ant1|During a scheduled pass|Operator logged on`, 'n', 'The expected host doing its job at the expected time.'], [`Modbus write to acu-plc${n(1, 4)} from ${host}|02:${n(10, 59)} local, no maintenance window|Host never wrote before`, 's', 'New writer to a controller outside any window.'],
    [`API key active from ${n(30, 90)} TLS fingerprints at once|${n(8, 22)} countries in one hour|Account age ${n(3, 25)} days`, 's', 'One key, a crowd of clients: resale.'], [`API account sent ${many} calls with one template|One IP, one fingerprint, 400-day-old account|Topic: evaluation`, 'n', 'High volume, stable identity, benign purpose.'], [`API account: ${n(90, 160)} tool calls in 3 minutes|Topic: coding, runs nightly at 03:00|Corporate account, ${n(150, 700)} days old`, 'n', 'Machine tempo, but a build job.'], [`API account: ${n(90, 160)} tool calls in 3 minutes|Topics: recon, credential_access|Account age ${n(2, 14)} days`, 's', 'Machine tempo and offensive topics.'],
    [`${host} logged on with svc_backup|Usual source is srv-backup|One event, no follow-on activity seen`, 'i', 'Odd but single. Ask the owner and look at the hour around it.'], [`Sinkhole IP ${ip} in proxy log|${n(2, 4)} hosts called it|No endpoint data for them`, 'i', 'The server is harmless, the callers are the lead.'], [`API key now used from a second country|Same TLS fingerprint, 11 hours apart|User is on a corporate plan`, 'i', 'Could be travel. Check for overlap before acting.'], [`${n(15, 60)} accounts posted the same slogan in an hour|Account ages: 1 to 9 years|A match had just ended`, 'n', 'Old accounts and a shared event: a fan base.'],
    [`${n(15, 60)} accounts posted near-identical text in 90 s|All created on the same day|Client: scheduler/0.9`, 's', 'Batch-created, automated and synchronised.'], [`New admin account created on srv-${n(10, 40)}|Change ticket exists, approver on leave|Creator: helpdesk`, 'i', 'The ticket may be real. Verify with a second person.']];
  let i; do i = n(0, L.length - 1); while (i === so?.last); if (so) so.last = i; return { lines: L[i][0].split('|'), v: L[i][1], why: L[i][2] };
};
let so = null; const NAMES = { s: 'Signal', n: 'Noise', i: 'Investigate' };
A.signal = () => sheet(`<h2>Signal or noise</h2><p>Sixty seconds. Swipe right for <b>signal</b>, left for <b>noise</b>, up to <b>investigate</b> when you do not know enough yet. The buttons work too.</p><p class="soft">Right is +1, wrong is −1. After five in a row, points double.</p>${btn('sostart', 'Start the clock', '', 'go wide')}`);
A.sostart = () => { A.shut(); so = { score: 0, run: 0, seen: 0, right: 0, last: -1, why: '', end: Date.now() + 60000 }; so.a = alertOf(); view[0] === 'signal' ? draw() : go('signal'); };
V.signal = () => so.over ? `<div class="pad"><p class="big ice">${so.score}</p><h1>Time</h1><p>${so.right} of ${so.seen} right. Best ${S.arcade}.</p>${btn('sostart', 'Again', '', 'go wide')}${btn('back', 'Back to arena', '', 'wide')}</div>` : `<div class="pad"><div class="row"><span class="num" id="sec"></span><span style="flex:1"><div class="bar" id="tb" style="--w:100%"><i></i></div></span><span class="num" id="pts"></span></div><div class="alert" id="card"></div><p id="why" class="sm" style="min-height:3em" aria-live="polite"></p><div class="row">${btn('judge', 'Noise', 'n')}${btn('judge', 'Investigate', 'i')}${btn('judge', 'Signal', 's', 'go')}</div></div>`;
V.signal.title = () => 'Signal or noise';
const soCard = () => { $('#card').innerHTML = so.a.lines.map(l => `<p>${esc(l)}</p>`).join(''); $('#pts').textContent = `${so.score}${so.run >= 5 ? ' x2' : ''}`; $('#why').innerHTML = so.why; };
After.signal = () => {
  if (so.over) return; soCard();
  clock = setInterval(() => { const l = Math.max(0, so.end - Date.now()); $('#sec').textContent = Math.ceil(l / 1000) + 's'; $('#tb').style.setProperty('--w', l / 600 + '%'); if (!l) { so.over = true; clearInterval(clock); S.arcade = Math.max(S.arcade, so.score); const f = S.daily.arcade !== day(); if (so.score) { S.daily.arcade = day(); gain(f ? Math.min(60, so.score * 4) : Math.min(10, so.score), ['hunt', 'abuse']); } if (so.score >= 10) unlock('arcade'); save(); draw(); } }, 200);
  const el = $('#card'); let p = null; el.onpointerdown = e => { p = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); }; el.onpointermove = e => { if (p) el.style.transform = `translate(${e.clientX - p[0]}px,${Math.min(0, e.clientY - p[1])}px) rotate(${(e.clientX - p[0]) / 24}deg)`; };
  el.onpointerup = el.onpointercancel = e => { if (!p) return; const x = e.clientX - p[0], y = e.clientY - p[1]; p = null; el.style.transform = ''; if (e.type === 'pointercancel') return; if (-y > 70 && -y > Math.abs(x)) A.judge('i'); else if (Math.abs(x) > 70) A.judge(x > 0 ? 's' : 'n'); };
};
A.judge = v => { if (so.over) return; const a = so.a, ok = v === a.v; so.seen++; if (ok) { so.run++; so.right++; so.score += so.run > 5 ? 2 : 1; } else { so.run = 0; so.score = Math.max(0, so.score - 1); buzz(60); } so.why = `<b class="${ok ? 'ice' : 'hot'}">${ok ? 'Right.' : NAMES[a.v] + '.'}</b> ${esc(a.why)}`; so.a = alertOf(); soCard(); };

/* Bosses */
let bf = null;
V.boss = id => {
  if (bf?.id !== id || bf.dead) { const b = C.bosses.find(b => b.id === id); bf = { id, b, hp: b.hp, me: 100, combo: 0, pool: shuffle(C.cards.filter(c => b.skills.includes(c.skill))), msg: `“${b.line}”` }; }
  const { b } = bf, stage = `<div class="stage"><div class="art haunt">${ART[id]}</div><div class="hp"><span>${title(b.name)}</span>${bar(bf.hp / b.hp, 'var(--hot)')}<span class="num">${bf.hp}</span><span>You</span>${bar(bf.me / 100)}<span class="num">${bf.me}</span></div><p class="sm soft" style="margin-top:8px">${esc(bf.msg)}</p></div>`;
  if (bf.hp <= 0 || bf.me <= 0) { const won = bf.hp <= 0; if (!bf.dead) { bf.dead = true; if (won) { const first = !S.bosses[id]; S.bosses[id] = day(); setTimeout(() => { gain(first ? b.hp * 2 : 15, b.skills); unlock('boss'); }); } } return stage + `<div class="pad"><h1>${won ? 'Defeated' : 'Overrun'}</h1><p>${won ? `${title(b.name)} fades back into the logs.` : 'The cards you missed are due again now.'}</p>${btn('go', won ? 'Fight again' : 'Try again', '', 'go wide', 'data-again')}${btn('back', 'Back to arena', '', 'wide')}</div>`; }
  const c = !bf.pool.length || (b.skills.includes('frameworks') && Math.random() < .5) ? K.techCard({ random: Math.random, pick: x => x[Math.floor(Math.random() * x.length)], sample: (x, n) => shuffle([...x]).slice(0, n) }) : bf.pool.pop(), t0 = Date.now();
  ask(c, { quick: true, done(ok) { cardResult(c.id, ok); if (ok) { const fast = Date.now() - t0 < 10000; bf.combo++; const hit = 10 + (fast ? 5 : 0) + Math.min(10, 2 * (bf.combo - 1)); bf.hp = Math.max(0, bf.hp - hit); bf.msg = `Hit for ${hit}${fast ? ', with a speed bonus' : ''}${bf.combo > 1 ? `. Combo ${bf.combo}` : ''}.`; } else { bf.combo = 0; bf.me = Math.max(0, bf.me - b.bite); bf.msg = `${title(b.name)} strikes for ${b.bite}.`; buzz(80); $('.stage .art').classList.add('shake'); } }, next() { draw(); $('#main').scrollTop = 0; } });
  return stage + `<div class="pad">${askHtml()}</div>`;
};
V.boss.title = id => title(C.bosses.find(b => b.id === id).name);

/* Dead Reckoning */
let ir = null;
A.irnew = () => { ir = null; draw(); };
V.ir = () => {
  if (!ir) { const seed = S.crew || rid() + rid(); ir = { s: new Sim(seed), log: [['', 'ANT-1 is slewing by itself and a satellite pass starts soon. Restore control and keep it. You are on ws-ir. Every command costs time. Killing what you see first may not be enough: find what brings it back.']], line: '' }; }
  if (ir.won) { const s = ir.s; return `<div class="dish">${ART.dish(160)}<h1>Control restored</h1></div><div class="pad"><div class="score"><span>Commands</span>${bar(Math.min(1, s.cmds / 40))}<span class="num">${s.cmds}</span><span>Reinfections</span>${bar(Math.min(1, s.reinf / 4), 'var(--hot)')}<span class="num">${s.reinf}</span><span>Services broken</span>${bar(Math.min(1, s.coll / 4), 'var(--hot)')}<span class="num">${s.coll}</span></div><p>It hid on ${s.lair} as ${s.mech === 'service' ? s.unit : 'a cron job'}, run by ${s.user}.</p>${s.lair === 'ws-ir' ? '<p>That was your own workstation. The defender’s systems are always in scope.</p>' : ''}${s.reinf ? '<p>Order matters: disable the persistence, then remove the payload, then the access.</p>' : ''}${btn('irnew', 'New incident', '', 'go wide')}${btn('back', 'Done', '', 'wide')}</div>`; }
  return `<div class="fit ops"><div class="dish" id="dish">${ART.dish(ir.s.az)}<div><h3 id="irh"></h3><p class="sm soft" id="irs"></p></div></div><div class="term" id="term"></div>${wide() ? '<aside id="intel"></aside>' : ''}<div class="dock"><div class="chips" id="irc"></div><form class="row" id="irf"><input type="text" class="mono" id="cmd" aria-label="Command" placeholder="Type a command or pick one" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" value="${esc(ir.line)}"><button class="btn" type="button" data-a="irclear" style="flex:none">Clear</button><button class="btn go" style="flex:none">Run</button></form></div></div>`;
};
V.ir.title = () => 'Dead Reckoning';
const USERS = ['root', 'svc_antcal', 'svc_backup', 'mlopez', 'fieldtech'];
const toks = s => esc(s).replace(/&#39;/g, "'").split(/(\s+|'|(?<=\d),|>)/).map(w => { const x = w.replace(/^\(|[.,:)]+$/g, ''); return x.length > 3 && !x.includes('&#') && (USERS.includes(x) || (/[\/@._-]/.test(x) && /[a-z\d]/i.test(x) && !/^[-+\d:x~]+$/.test(x) && !/^\w+=/.test(x))) ? w.replace(x, `<button class="tok" data-a="tok" data-v="${x}">${x}</button>`) : w; }).join('');
After.ir = () => { if (!ir.won) paintIr(); };
function paintIr() {
  const s = ir.s; $('#term').innerHTML = ir.log.map(([k, t]) => `<p class="${k}">${k === 'me' ? esc(t) : toks(t)}</p>`).join(''); $('#term').scrollTop = 1e6; $('#turn').style.transform = `rotate(${s.az - 160}deg)`;
  $('#irh').textContent = s.up ? 'Uncommanded motion' : 'Antenna holding'; $('#irh').className = s.up ? 'hot' : 'ice'; $('#irs').textContent = `On ${s.at}. ${s.cmds} commands used`;
  const plc = s.at === 'acu-plc1', c = ['Verify clean', 'hosts', 'flows', ...Object.keys(s.ip).filter(h => h !== s.at).map(h => 'ssh ' + h), 'ps', 'systemctl list', 'crontab -l', 'journalctl', ...(plc ? ['docker ps', 'ls /home/acu/.ssh'] : []), 'ls /', 'cat …', 'ls …', 'systemctl cat …', 'systemctl stop …', 'systemctl disable …', 'crontab -r -u …', ...(plc ? ['docker logs …', 'docker stop …', 'docker rm …', 'delkey …'] : [])];
  const at = $('#irc').scrollLeft; $('#irc').innerHTML = c.map((x, i) => `<button class="chip ${i ? 'k' : ''}" data-a="cmd" data-v="${x}">${x}</button>`).join(''); $('#irc').scrollLeft = at; DESK.intel(ir);
}
A.cmd = v => { if (v === 'Verify clean') return irRun('verify'); if (v.endsWith('…')) { $('#cmd').value = ir.line = v.slice(0, -1); toast('Now pick a name in the output', 1500); } else irRun(v); };
A.tok = v => { const i = $('#cmd'); if (!i.value.trim()) i.value = v.endsWith('/') ? 'ls ' : v.startsWith('/') ? 'cat ' : v.endsWith('.service') ? 'systemctl cat ' : ''; const w = i.value.trimEnd().split(' '); if (i.value && !i.value.endsWith(' ') && w.length > 1) w.pop(); i.value = ir.line = (w.join(' ') + ' ' + v).trim(); };
A.irclear = () => { $('#cmd').value = ir.line = ''; };
function irRun(l) {
  l = tidy(l).trim().replace(/^--(?=[a-z]\b)/, '-').replace(/ --(?=[ru]\b)/g, ' -'); if (!l) return; const s = ir.s; ir.log.push(['me', `${s.at} $ ${l}`]); ir.line = ''; $('#cmd').value = '';
  if (l.toLowerCase() === 'verify') { const left = s.left(); if (!left.length) { ir.won = true; const f = S.daily.ir !== day(), raw = s.points(); S.daily.ir = day(); draw(); gain(f ? raw : raw / 4, ['hunt']); if (!s.reinf) unlock('clean_evict'); return; } s.cmds += 3; ir.log.push(['bad', 'NOT CLEAN\n' + left.join('\n')]); buzz(60); }
  else { ir.log.push(['', s.run(l)]); const a = s.tick(); if (a) { ir.log.push(['bad', 'REINFECTED. ' + a]); buzz(120); $('#dish').classList.remove('shake'); void $('#dish').offsetWidth; $('#dish').classList.add('shake'); } }
  ir.log = ir.log.slice(-60); paintIr();
}

/* Detection Forge */
let fg = null, fgMode = 'python';
const forgePaid = job => { const x = C.forge[job].xp; return Math.max(Math.trunc(x / 2 * (S.forge[job] || 0) ** 2), Math.trunc(x * (S.forgePy[job] || 0) ** 2)); };   // the two ways to build a detector share one award
const nice = v => v >= 100 ? Math.round(v) : v >= 10 ? Math.round(v * 2) / 2 : Math.round(v * 10) / 10;
V.forge = job => {
  if (wide() && fgMode !== 'sliders') return DESK.forge(job);
  const F = FORGE[job], j = C.forge[job], d = forgeFeatures(job, C, 'practice');
  fg = { job, d, max: {}, res: null }; for (const [k] of F.feats) fg.max[k] = Math.max(1, Math.min(7200, ...[Math.max(...d.list.map(x => x[1][k]))])); fg.rules = S.rules[job] ||= Object.fromEntries(F.feats.map(([k]) => [k, { on: false, op: '>=', v: nice(k === 'gap' ? 60 : fg.max[k] / 4) }]));
  return `<div class="pad">${wide() ? DESK.forgeTabs() : ''}<h1>${esc(j.title)}</h1><p>Catch ${esc(j.want)}</p><div class="say" id="live" aria-live="polite"></div><p class="soft sm">Each dot is one of the ${F.noun}. Orange dots are hostile, pale dots are benign. Everything between the line and the arrow side is caught.</p>${F.feats.map(([k, n]) => `<div class="feat" id="f-${k}"><button class="sw" data-a="fon" data-v="${k}">${esc(n)}</button><canvas></canvas><div class="row"><button class="btn mono" data-a="fop" data-v="${k}"></button><input type="range" id="r-${k}" min="0" max="1000" data-f="${k}" aria-label="${esc(n)} threshold"><span class="num" style="min-width:4.5em;text-align:right"></span></div></div>`).join('')}<div class="row">${btn('fire', 'Fire', '', 'go')}${btn('py', 'See as Python')}</div><div id="fres"></div><p class="soft sm">${wide() ? 'Sliders pay half the award. Write the detector yourself in Python for all of it.' : 'Pays half the award. The other half is for writing the detector yourself in Python, on a computer.'}</p></div>`;
};
V.forge.title = () => 'Detection Forge';
const toV = (k, p) => nice(Math.expm1(p / 1000 * Math.log1p(fg.max[k]))), toP = (k, v) => 1000 * Math.log1p(Math.min(v, fg.max[k])) / Math.log1p(fg.max[k]);
const f1Html = s => `<div class="score"><span>Precision</span>${bar(s.p, 'var(--hot)')}<span class="num">${Math.round(s.p * 100)}%</span><span>Recall</span>${bar(s.r)}<span class="num">${Math.round(s.r * 100)}%</span></div>`;
function paintForge(slide) {
  const { d, rules, job } = fg, truth = new Set(d.truth), hits = forgeHits(d.list, rules), s = K.score(hits, d.truth), any = Object.values(rules).some(r => r.on);
  $('#live').innerHTML = `<p><b>Practice:</b> ${any ? `flags ${hits.length} ${FORGE[job].noun}, ${s.tp} of ${d.truth.length} hostile` : 'switch on a feature to start'}</p>${f1Html(s)}${K.explain(hits, { decoys: d.decoys }).map(n => `<p class="sm">${esc(n)}</p>`).join('')}`;
  for (const [k] of FORGE[job].feats) {
    const el = $('#f-' + k), r = rules[k], cv = el.querySelector('canvas'), W = cv.clientWidth, x2 = devicePixelRatio || 1; el.querySelector('.sw').setAttribute('aria-pressed', r.on); el.querySelector('.row').hidden = !r.on; el.querySelector('[data-a=fop]').textContent = r.op === '>=' ? 'at least' : 'at most'; el.querySelector('.num').textContent = r.v; if (slide !== k) $('#r-' + k).value = toP(k, r.v);
    cv.width = W * x2; cv.height = 58 * x2; const g = cv.getContext('2d'), X = v => 10 + (W - 20) * toP(k, v) / 1000; g.scale(x2, x2);
    if (r.on) { g.fillStyle = '#14565c'; r.op === '>=' ? g.fillRect(X(r.v), 0, W, 58) : g.fillRect(0, 0, X(r.v), 58); }
    const ben = d.list.filter(e => !truth.has(e[0])), step = Math.max(1, Math.floor(ben.length / 260)), dot = (e, i, c, z) => { g.fillStyle = c; g.beginPath(); g.arc(X(e[1][k]), 9 + (i * 17) % 41, z, 0, 7); g.fill(); };
    ben.filter((_, i) => i % step === 0).forEach((e, i) => dot(e, i, 'rgba(175,211,207,.5)', 2.6)); d.list.filter(e => truth.has(e[0])).forEach((e, i) => dot(e, i, '#ff6d3f', 4)); if (r.on) { g.fillStyle = '#f7f0e1'; g.fillRect(X(r.v) - 1, 0, 2, 58); }
  }
}
After.forge = job => wide() && fgMode !== 'sliders' ? DESK.afterForge(job) : paintForge();
A.fon = k => { fg.rules[k].on = !fg.rules[k].on; save(); paintForge(); }; A.fop = k => { const r = fg.rules[k]; r.op = r.op === '>=' ? '<=' : '>='; save(); paintForge(); };
A.py = () => { const t = forgePy(fg.job, fg.rules, C.forge[fg.job].title); sheet(`<h2>The same rule in Python</h2><p class="soft">It runs as is in the Python Forge on a computer.</p><pre>${esc(t)}</pre>${wide() ? btn('pyopen', 'Open in the editor', '', 'go wide') : ''}${btn('pycopy', 'Copy', '', wide() ? 'wide' : 'go wide')}${btn('shut', 'Done', '', 'wide')}`); };
A.pycopy = () => { A.shut(); copy(forgePy(fg.job, fg.rules, C.forge[fg.job].title), 'Detector'); };
A.fire = () => {
  const job = fg.job, j = C.forge[job]; if (!Object.values(fg.rules).some(r => r.on)) return toast('Switch on a feature first'); $('#fres').innerHTML = '<p class="soft">Detector live…</p>';
  setTimeout(() => { if (fg?.job !== job || !$('#fres')) return; const rs = ['range-a', 'range-b', 'range-c'].map((s, i) => { const d = forgeFeatures(job, C, s), h = forgeHits(d.list, fg.rules); return { n: 'Range ' + 'ABC'[i], notes: K.explain(h, { decoys: d.decoys }), ...K.score(h, d.truth) }; }), f = Math.min(...rs.map(r => r.f));
    $('#fres').innerHTML = `<div class="say"><p class="big ${f >= .95 ? 'ice' : 'hot'}">${f.toFixed(2)}</p><p>F1 on your worst range.</p><div class="score">${rs.map(r => `<span>${r.n}</span>${bar(r.f)}<span class="num">${r.f.toFixed(2)}</span>`).join('')}</div>${[...new Set(rs.flatMap(r => r.notes))].slice(0, 4).map(n => `<p class="sm">${esc(n)}</p>`).join('')}</div>`; $('#fres').scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
    const paid = forgePaid(job); S.forge[job] = Math.max(S.forge[job] || 0, Math.round(f * 1e4) / 1e4); const more = forgePaid(job) - paid; save(); if (more > 0) gain(more, j.skills); if (f >= .95) unlock('forge90'); }, 60);
};

/* ------------------------------------------------ record */
V.record = () => { const r = rank(); return `<div class="pad"><h1>${esc(S.name || 'Record')}</h1><p class="soft">${esc(r.name)}, ${S.xp} XP. Best streak ${S.best} day${S.best === 1 ? '' : 's'}.</p><h2>Skills</h2><div class="score">${Object.entries(C.skills).map(([k, n]) => `<span>${esc(n)}</span>${bar(Math.min(1, (S.skills[k] || 0) / 1200))}<span class="num">${Math.min(100, Math.floor((S.skills[k] || 0) / 12))}%</span>`).join('')}</div>
<h2>Courses</h2><div class="score">${LEARN.courses.map(c => { const p = coursePart(c); return `<span>${esc(c.title)}</span>${bar(p.n / p.of)}<span class="num">${p.passed ? p.best + '%' : p.n + '/' + p.of}</span>`; }).join('')}</div>
<h2>Reports</h2>${S.reports.length ? `<ul class="list">${[...S.reports].reverse().map(x => item('go', 'case|' + x.id, `<span class="ring" style="--w:${x.final || 0}%">${x.final ? K.letter(x.final) : ''}</span>`, x.id, `${x.day}. Checks ${x.score}${x.final ? `, final ${x.final}` : ', awaiting review'}`, '', !cases[x.id])).join('')}</ul>` : '<p class="soft">None yet. Reports are the closest thing here to the real job.</p>'}
<h2>Badges</h2><div class="badges">${Object.entries(C.badges).map(([k, [n, h]]) => `<div class="${S.badges[k] ? 'got' : ''}"><b>${esc(n)}</b>${esc(h)}</div>`).join('')}</div>
<h2>Crew</h2><p class="soft">Operators who enter the same crew name get the same evidence, here and in the terminal game with --crew.</p><input type="text" id="crew" maxlength="24" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="No crew" aria-label="Crew name" value="${esc(S.crew)}">${btn('crew', 'Save crew', '', 'wide')}
<h2>Move your progress</h2><p class="soft">Save a file here, then load it in the terminal game with: import, and the file name. To bring terminal progress here, choose the file that its export command makes. The better result of each is kept.</p>${btn('savegame', 'Save my progress', '', 'wide', DESK.canSave ? '' : 'hidden')}<label class="btn wide">Choose a save file<input type="file" id="savefile" accept=".json,application/json" class="vh"></label>
<p class="sm soft">${{ connecting: 'Connecting to your account…', saved: 'Progress is saved to your Claude account and follows you between devices.', device: 'Progress is saved in this browser only.', error: 'The last save to your account failed. This device still has it.' }[cloud.state]} ATT&amp;CK ${T.attack_version} and ATLAS ${T.atlas_version} are works of The MITRE Corporation. SQL runs on SQLite through sql.js.</p></div>`; };
A.crew = () => { S.crew = $('#crew').value.trim(); save(); toast(S.crew ? `Crew ${S.crew} set for new missions and cases` : 'Playing solo'); };
A.loadsave = async (_, el) => { const f = el.files[0]; el.value = ''; if (!f) return; try { const d = JSON.parse(await f.text()); if (!d || typeof d.xp !== 'number' || !d.skills || !d.done) throw 0; if (!d.forgePy && !d.learn) { d.forgePy = d.forge || {}; d.forge = {}; }   /* terminal 1.0 had Python detectors only */ const o = { ...fresh(), ...d, t: 0, reports: (d.reports || []).map(r => Array.isArray(r) ? { id: String(r[1]), day: String(r[0]), score: +r[2] || 0, final: r[3] ?? null } : r) }; for (const k of ['log', 'seen_intro']) delete o[k]; const x = S.xp; S = { ...fresh(), ...merge(S, o) }; save(); draw(); toast(`Save merged. ${x} XP is now ${S.xp} XP`, 4000); } catch { toast('That is not a Ghostline save file', 4000); } };

/* ------------------------------------------------ events */
document.addEventListener('click', e => {
  if (e.target.id === 'veil') return A.shut(); const el = e.target.closest('[data-a]'); if (!el || el.disabled) return;
  if (el.hasAttribute('data-again')) return draw(); A[el.dataset.a]?.(el.dataset.v, el);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#veil').hidden) A.shut(); if (e.target.id === 'q' && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) A.run(); if (e.target.id === 'name' && e.key === 'Enter') A.enlist(); if (view[0] === 'signal' && !so.over && { ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1 }[e.key]) { e.preventDefault(); A.judge({ ArrowLeft: 'n', ArrowRight: 's', ArrowUp: 'i' }[e.key]); } });
document.addEventListener('change', e => { if (e.target.id === 'savefile') A.loadsave('', e.target); });
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'irf') irRun($('#cmd').value); });
let typing = 0;
document.addEventListener('input', e => {
  const t = e.target; if (t.id === 'find') $('#hits').innerHTML = hitsHtml(t.value); else if (t.id === 'q') S.sql[con.key] = t.value; else if (t.id === 'cmd') ir.line = t.value;
  else if (t.dataset.f) { fg.rules[t.dataset.f].v = toV(t.dataset.f, +t.value); clearTimeout(typing); typing = setTimeout(save, 600); paintForge(t.dataset.f); } else if (t.dataset.sec) { count(cases[view[1]]); clearTimeout(typing); typing = setTimeout(flush, 500); }
});
document.addEventListener('toggle', e => { if (e.target.dataset?.s && e.target.open && view[0] === 'case') cases[view[1]].openSec = e.target.dataset.s; }, true);
addEventListener('pagehide', () => { flush(); if (S.name) { disk.set('save', S); } });
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (isTab(h) && S.name && h !== view[0]) go(h); });
addEventListener('resize', () => { if (view[0] === 'forge' && $('#live')) paintForge(); });

/* ------------------------------------------------ start */
(async () => {
  try {
    const load = async f => { const r = await fetch('data/' + f); if (!r.ok) throw new Error(f); return r.json(); };
    [C, T] = await Promise.all([load('content.json'), load('techniques.json')]);
  } catch { $('#main').innerHTML = '<div class="pad"><h2>Ghostline did not load</h2><p>Check your connection and open the page again.</p></div>'; return; }
  K = initCore(C, T); Object.assign(C.badges, LEARN.badges); S = { ...S, ...disk.get('save') }; for (const id of disk.get('cases') || []) { const c = disk.get('case:' + id); if (c) cases[id] = c; }
  DESK.init({ $, esc, rich, btn, bar, item, pic, ring, toast, sheet, copy, go, draw, save, saveCase, gain, unlock, flush, cardDue, allCards, rank, streak, addTo, caseTitle, textOf, reportHtml, count, paintSubmit, pinned, openCon, paintCols, paintRes, forgePaid, coursePart, doneIn, title, plural, reduced, day, irRun, toks, tidy, A, C, K, T, TABS, get S() { return S; }, get con() { return con; }, get view() { return view; }, get cases() { return cases; }, get tab() { return tab; }, set tab(v) { tab = v; }, get ch() { return ch; }, get ir() { return ir; }, get fg() { return fg; }, set fgMode(v) { fgMode = v; }, get fgMode() { return fgMode; }, wide });
  big.addEventListener('change', () => { flush(); draw(); });
  $('#nav').innerHTML = TABS.map(([k, n]) => `<button data-a="tab" data-v="${k}"><svg viewBox="0 0 24 24"><path d="${ART.icons[k]}"/></svg>${n}</button>`).join('') + '<div id="me"></div>';
  const boot = d => { const h = location.hash.slice(1); if (d?.view?.[0] === 'case' && cases[d.view[1]]) { stack = [[['cases'], 0]]; tab = d.tab; view = d.view; } else if (S.name && isTab(d?.view?.[0] || h)) view = [d?.view?.[0] || h]; draw(); connect(); };
  const hot = window.claude?.hot; hot?.snapshot?.(() => { flush(); return { view, tab }; }); hot?.ready ? hot.ready(boot) : boot(hot?.data);
})();
}
