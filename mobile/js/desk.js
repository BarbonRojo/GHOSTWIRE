/* The desktop workspace: SQL and Python editors, the case bench, link chart, search, keys and the installed app's window.
   app.js calls in through DESK and hands over what it shares in init(). Nothing here runs on a phone-sized screen. */
{
let G, $, esc, btn, A, apple = /Mac|iPhone|iPad/.test(navigator.platform), desktop = null, downloads = null;
const mod = () => apple ? '⌘' : 'Ctrl+';
const KW = 'SELECT FROM WHERE GROUP BY HAVING ORDER LIMIT JOIN LEFT INNER ON USING WITH AS AND OR NOT IN IS NULL LIKE BETWEEN CASE WHEN THEN ELSE END DISTINCT UNION ALL EXCEPT INTERSECT DESC ASC OVER PARTITION ROWS PRECEDING FOLLOWING EXISTS CAST INTEGER REAL TEXT VALUES'.split(' ');
const FN = 'COUNT SUM AVG MIN MAX LAG LEAD ROW_NUMBER RANK DENSE_RANK FIRST_VALUE LAST_VALUE NTILE ROUND ABS LENGTH SUBSTR INSTR REPLACE LOWER UPPER TRIM COALESCE IFNULL NULLIF IIF DATE DATETIME TIME STRFTIME UNIXEPOCH GROUP_CONCAT PRINTF TYPEOF'.split(' ');
const PK = 'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case'.split(' ');
const PF = 'abs all any bool dict enumerate filter float frozenset int isinstance len list map max min next print range reversed round set sorted str sum tuple zip Counter defaultdict mean median pstdev stdev tables'.split(' ');

/* ------------------------------------------------ code editor: a textarea over a coloured copy of its text */
const RX = { sql: /(--[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:[^']|'')*'?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)/g, py: /(#[^\n]*)|("""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|[fr]?"(?:\\.|[^"\\\n])*"?|[fr]?'(?:\\.|[^'\\\n])*'?)|(\b\d[\d_.]*\b)|([A-Za-z_]\w*)/g };
const sets = { sql: [new Set(KW), new Set(FN)], py: [new Set(PK), new Set(PF)] };
const paint = (text, lang) => { let out = '', at = 0; for (const m of text.matchAll(RX[lang])) { const w = lang === 'sql' ? m[0].toUpperCase() : m[0], c = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'n' : sets[lang][0].has(w) ? 'k' : sets[lang][1].has(w) ? 'f' : ''; out += esc(text.slice(at, m.index)) + (c ? `<i class="${c}">${esc(m[0])}</i>` : esc(m[0])); at = m.index + m[0].length; } return out + esc(text.slice(at)) + '\n'; };
const editorHtml = (id, label, text) => `<div class="code"><div class="gut" aria-hidden="true"></div><div class="pane"><pre aria-hidden="true"></pre><textarea id="${id}" aria-label="${label}" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" wrap="off">${esc(text)}</textarea></div><ul class="ac" role="listbox" hidden></ul></div>`;
const editors = new WeakMap();
function editor(ta, { lang, words, run, change }) {
  const box = ta.closest('.code'), pre = box.querySelector('pre'), gut = box.querySelector('.gut'), ac = box.querySelector('.ac'); let list = [], sel = 0, free = false;
  const sync = () => { pre.style.transform = `translate(${-ta.scrollLeft}px,${-ta.scrollTop}px)`; gut.firstChild && (gut.firstChild.style.transform = `translateY(${-ta.scrollTop}px)`); };
  const show = () => { pre.innerHTML = paint(ta.value, lang); gut.innerHTML = `<div>${ta.value.split('\n').map((_, i) => i + 1).join('<br>')}</div>`; sync(); };
  const type = t => { ta.focus(); if (!document.execCommand('insertText', false, t)) { ta.setRangeText(t, ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input', { bubbles: true })); } };
  const hide = () => { ac.hidden = true; list = []; };
  const word = () => ta.value.slice(0, ta.selectionStart).match(/[A-Za-z_]\w*$/)?.[0] || '';
  const mark = () => { ac.innerHTML = list.map((w, i) => `<li role="option" aria-selected="${i === sel}" data-i="${i}"><span>${esc(w[0])}</span><small>${esc(w[1])}</small></li>`).join(''); ac.children[sel]?.scrollIntoView({ block: 'nearest' }); };
  const suggest = () => {
    const w = word(), low = w.toLowerCase(), before = ta.value.slice(0, ta.selectionStart); if (w.length < 2 || /\w/.test(ta.value[ta.selectionStart] || '')) return hide();
    const seen = new Set(); list = words().filter(x => x[0].toLowerCase().startsWith(low) && x[0].toLowerCase() !== low && !seen.has(x[0]) && seen.add(x[0])).slice(0, 8); if (!list.length) return hide();
    const ls = before.split('\n'), cs = getComputedStyle(ta), cw = editor.cw ||= (() => { const c = document.createElement('canvas').getContext('2d'); c.font = cs.font; return c.measureText('0'.repeat(50)).width / 50; })(), lh = parseFloat(cs.lineHeight), p = ta.parentNode;
    sel = 0; ac.hidden = false; mark(); const y = 10 + ls.length * lh - ta.scrollTop; ac.style.left = Math.min(p.offsetLeft + p.clientWidth - 250, p.offsetLeft + 12 + (ls.at(-1).length - w.length) * cw - ta.scrollLeft) + 'px'; ac.style.top = y + 'px';
  };
  const take = i => { const w = word(); ta.selectionStart -= w.length; type(list[i][0]); hide(); };
  ta.addEventListener('input', e => { typed = performance.now(); show(); change?.(ta.value); if (e.inputType?.startsWith('insert') || e.inputType === 'deleteContentBackward') suggest(); else hide(); });
  let typed = 0; ta.addEventListener('scroll', () => { sync(); if (ac.hidden) return; if (performance.now() - typed < 250) suggest(); else hide(); }); ta.addEventListener('blur', () => setTimeout(hide, 150)); ta.addEventListener('click', hide);
  ac.onmousedown = e => { const li = e.target.closest('li'); if (li) { e.preventDefault(); take(+li.dataset.i); } };
  ta.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.stopPropagation(); hide(); return run(); }
    if (!ac.hidden) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length; return mark(); } if (e.key === 'Tab' || (e.key === 'Enter' && lang === 'sql' && sel)) { e.preventDefault(); return take(sel); } if (e.key === 'Escape') { e.stopPropagation(); return hide(); } }
    if (e.key === 'Escape') { free = true; return; }                       // Escape, then Tab, leaves the editor by keyboard
    if (e.key === 'Tab' && !free) { e.preventDefault(); const n = lang === 'py' ? 4 : 2, a = ta.selectionStart, b = ta.selectionEnd; if (a === b && !e.shiftKey) type(' '.repeat(n)); else { const s = ta.value.lastIndexOf('\n', a - 1) + 1, old = ta.value.slice(s, b), t = old.split('\n').map(l => e.shiftKey ? l.replace(new RegExp(`^ {1,${n}}`), '') : ' '.repeat(n) + l).join('\n'); if (t !== old) { ta.setSelectionRange(s, b); type(t); ta.setSelectionRange(a === b ? s + t.length : s, s + t.length); } } return; }
    if (e.key !== 'Shift') free = false;
    if (e.key === 'Enter') { const l = ta.value.slice(0, ta.selectionStart).split('\n').at(-1), pad = l.match(/^ */)[0] + (lang === 'py' && /:\s*(#.*)?$/.test(l) ? '    ' : ''); hide(); if (pad) { e.preventDefault(); type('\n' + pad); } }
  });
  show(); const api = { type, show }; editors.set(ta, api); return api;
}

/* ------------------------------------------------ small pop-up menu */
let popFrom = null;
const shut = () => { const p = $('#pop'); if (p.hidden) return; p.hidden = true; popFrom?.isConnected && popFrom.focus?.({ preventScroll: true }); };
function pop(x, y, html, from) { const p = $('#pop'); popFrom = from; p.innerHTML = html; p.hidden = false; const r = p.getBoundingClientRect(); p.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px'; p.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px'; p.querySelector('button')?.focus({ preventScroll: true }); }
const mi = (a, label, v = '') => `<button role="menuitem" data-a="${a}" data-v="${esc(v)}">${label}</button>`;

/* ------------------------------------------------ SQL lab */
const HIST = {};
const con = () => `<div class="lab"><aside class="tree" id="tree" aria-label="Tables"></aside><div class="work">${editorHtml('q', 'SQL query', G.S.sql[G.con.key] || '')}<div class="row tools">${btn('run', `Run <kbd>${mod()}↵</kbd>`, '', G.con.submit ? '' : 'go')}${G.con.submit ? btn('answer', 'Submit', '', 'go') : ''}<span class="gap"></span>${btn('hist', 'History')}${btn('copytable', 'Copy table')}</div><div id="res" aria-live="polite"></div></div></div>`;
function tree() {
  const c = G.con, w = c.w; $('#tree').innerHTML = Object.entries(w.schema).map(([t, cols]) => `<details ${t === c.table ? 'open' : ''}><summary>${t}<span>${w.rows[t].length}</span></summary><p class="soft">${esc(w.notes[t])}</p>${btn('dpeek', 'Look at 50 rows', t, 'mini2')}<ul>${cols.map(([n, k]) => `<li><button data-a="put" data-v="${n}" title="Insert ${n}"><b>${n}</b><small>${k.toLowerCase()}</small></button></li>`).join('')}</ul></details>`).join('');
  const ta = $('#q'); if (!editors.has(ta)) { const words = [...Object.keys(w.schema).map(t => [t, 'table']), ...Object.entries(w.schema).flatMap(([t, cs]) => cs.map(x => [x[0], t])), ...KW.map(k => [k, 'keyword']), ...FN.map(f => [f, 'function'])]; editor(ta, { lang: 'sql', words: () => words, run: () => G.con.submit && G.ch && !G.ch.over && G.con.res?.sql === G.tidy(ta.value).trim().replace(/;+$/, '') ? A.answer() : A.run() }); }
}
const ran = (k, q) => { const h = HIST[k] ||= []; const i = h.indexOf(q); if (i >= 0) h.splice(i, 1); h.unshift(q); h.length = Math.min(h.length, 20); };
const setEditor = t => { const q = $('#q'); q.select(); editors.get(q).type(t); };
function cell(v, el) {
  const [i, j] = v.split(',').map(Number), c = G.con, x = c.res.rows[i][j], s = String(x ?? ''); c.cell = [c.res.cols[j], x]; const r = el.getBoundingClientRect(); el.tabIndex = -1;
  pop(r.left, r.bottom + 2, `<p class="mono">${esc(s) || 'empty'}</p>${c.pins && s ? mi('pin', c.pins.includes(s) ? 'Unpin' : 'Pin as evidence', s) : ''}${mi('usecell', 'Filter on this value')}${mi('copycell', 'Copy value')}`, el);
}

/* ------------------------------------------------ case bench: evidence on the left, report, links and grade on the right */
const TB = [['report', 'Report'], ['links', 'Link chart'], ['submit', 'Grade']];
const split = () => { try { return +localStorage.getItem('ghostline:split') || 44; } catch { return 44; } };
const bench = (c, x) => {
  G.openCon(x.world, 'case:' + c.seed, 'case:' + c.id, { pins: c.pins, onpin: () => { G.saveCase(c); pinsNow(c); } }); if (!TB.some(t => t[0] === G.tab)) G.tab = 'report';
  return `<div class="bench" style="--right:${split()}%"><section class="left"><p class="ask">${esc(x.ask)}</p>${con()}</section><div class="bar2" role="separator" aria-orientation="vertical" aria-label="Resize the panels" aria-valuemin="28" aria-valuemax="65" aria-valuenow="${split()}" tabindex="0"></div><section class="right"><div class="seg">${TB.map(([k, n]) => `<button data-a="ctab" data-v="${k}">${n}</button>`).join('')}</div><p class="sm ice" id="pinned">${G.pinned(c)}</p><div id="cbody"></div></section></div>`;
};
function pinsNow(c) { $('#pinned').textContent = G.pinned(c); document.querySelectorAll('[data-a=addpins]').forEach(b => { b.disabled = !c.pins.length; b.textContent = c.pins.length ? `Add from ${c.pins.length} pinned` : 'Nothing pinned yet'; }); if (G.tab === 'links') chart(c); }
function side() {
  if (G.view[0] !== 'case' || !$('.bench')) return false; const c = G.cases[G.view[1]], t = G.tab; document.querySelectorAll('.right .seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === t));
  if (t === 'report') { $('#cbody').innerHTML = G.reportHtml(c); G.count(c); } else if (t === 'links') chart(c); else G.paintSubmit(); $('.right').scrollTop = 0; return true;
}
function afterBench() {
  G.paintCols(); G.paintRes(); side(); const b = $('.bar2'), box = $('.bench'), set = v => { v = Math.max(28, Math.min(65, v)); box.style.setProperty('--right', v + '%'); b.setAttribute('aria-valuenow', Math.round(v)); try { localStorage.setItem('ghostline:split', v.toFixed(1)); } catch {} };
  b.onpointerdown = e => { b.setPointerCapture(e.pointerId); b.onpointermove = m => { const r = box.getBoundingClientRect(); set(100 * (r.right - m.clientX) / r.width); }; }; b.onpointerup = b.onpointercancel = () => { b.onpointermove = null; };
  b.onkeydown = e => { const d = { ArrowLeft: 2, ArrowRight: -2 }[e.key]; if (d) { e.preventDefault(); set(+b.getAttribute('aria-valuenow') + d); } };
}

/* Link chart: draws only what the evidence says about the values you pinned, and how many others share each detail. */
const LINKS = {
  llmapi: [['accounts', 'account_id', 'payment_fp', 'payment'], ['accounts', 'account_id', 'signup_ip', 'signup address'], ['requests', 'account_id', 'ja4', 'client'], ['requests', 'account_id', 'ip', 'address'], ['requests', 'account_id', 'prompt_tpl', 'template'], ['requests', 'account_id', 'session_id', 'session', 1]],
  enclave: [['conn', 'src', 'dst', 'flows'], ['dns', 'src', 'query', 'query', 1], ['dns', 'query', 'answer', 'resolves to', 1], ['auth', 'src', 'dst', 'logon'], ['auth', 'user', 'src', 'logon from'], ['modbus', 'src', 'dst', 'Modbus']],
  social: [['posts', 'handle', 'url', 'link'], ['posts', 'handle', 'client', 'client'], ['accounts', 'handle', 'signup_client', 'signup client']],
  market: [['users', 'handle', 'pgp_fp', 'PGP key'], ['users', 'handle', 'contact', 'contact'], ['listings', 'handle', 'wallet', 'wallet'], ['listings', 'handle', 'escrow_wallet', 'escrow']],
};
function links(w, pins) {
  const set = new Set(pins), hubs = new Map();
  for (const [t, a, b, name, only] of LINKS[w.kind || G.con.kind]) {
    const cs = w.schema[t].map(c => c[0]), i = cs.indexOf(a), j = cs.indexOf(b), all = new Map(), pop = new Set(w.rows[t].map(r => r[i])).size; if (i < 0 || j < 0) continue;
    for (const r of w.rows[t]) { const x = String(r[i] ?? ''), y = String(r[j] ?? ''); if (!x || !y) continue; let s = all.get(y); if (!s) all.set(y, s = new Set()); s.add(x); }
    for (const [y, s] of all) { const mine = [...s].filter(x => set.has(x)); if (!mine.length || (!set.has(y) && (only || mine.length < 2))) continue; const k = y, h = hubs.get(k) || { id: y, name, all: 0, of: 1, to: new Set(), pin: set.has(y) }; if (s.size >= h.all) { h.all = s.size; h.of = pop; h.name = name; } mine.forEach(x => h.to.add(x)); hubs.set(k, h); }
  }
  return [...hubs.values()].sort((a, b) => a.all / a.of - b.all / b.of || b.to.size - a.to.size).slice(0, 26);
}
function chart(c) {
  const el = $('#cbody'), pins = c.pins.slice(0, 60); if (pins.length < 2) { el.innerHTML = '<h2>Nothing to link yet</h2><p class="soft">Pin two or more results: click a cell on the left, then Pin as evidence. The chart shows which details they share, and how many others share them too.</p>'; return; }
  const H = links(G.con.w, pins), nodes = new Map(); pins.forEach(p => nodes.set(p, { id: p, pin: true })); H.forEach(h => nodes.set(h.id, { ...nodes.get(h.id), ...h, hub: true }));
  const N = [...nodes.values()], E = H.flatMap(h => [...h.to].map(x => [nodes.get(x), nodes.get(h.id)])).filter(e => e[0] && e[0] !== e[1]), r = new Rand('chart'), W = 640, Hh = 560; N.forEach((n, i) => { const a = i * 2.4; n.x = W / 2 + Math.cos(a) * (60 + i * 4) + r.random(); n.y = Hh / 2 + Math.sin(a) * (50 + i * 3.4); });
  for (let k = 0; k < 260; k++) { const cool = 1 - k / 260; for (const a of N) { a.vx = (W / 2 - a.x) * .014; a.vy = (Hh / 2 - a.y) * .02; } for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) { const a = N[i], b = N[j], dx = a.x - b.x, dy = a.y - b.y, d = Math.max(12, Math.hypot(dx, dy)), f = (a.hub || b.hub ? 5200 : 4200) / (d * d); a.vx += f * dx / d * 4; a.vy += f * dy / d * 4; b.vx -= f * dx / d * 4; b.vy -= f * dy / d * 4; } for (const [a, b] of E) { const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - 130) * .05; a.vx += f * dx / d; a.vy += f * dy / d; b.vx -= f * dx / d; b.vy -= f * dy / d; } for (const n of N) { n.x = Math.max(16, Math.min(W - 16, n.x + n.vx * cool)); n.y = Math.max(16, Math.min(Hh - 16, n.y + n.vy * cool)); } }
  const fit = (k, lo, hi) => { const v = N.map(n => n[k]), a = Math.min(...v), b = Math.max(...v); N.forEach(n => { n[k] = b - a < 1 ? (lo + hi) / 2 : lo + (n[k] - a) / (b - a) * (hi - lo); }); }; fit('x', 40, W - 130); fit('y', 36, Hh - 36);
  const cut = s => s.length > 24 ? s.slice(0, 11) + '…' + s.slice(-10) : s, few = pins.length <= 14;
  el.innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${G.plural(H.length, 'shared detail')} between ${pins.length} pinned values">${E.map(([a, b]) => `<path d="M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}" data-h="${N.indexOf(b)}"/>`).join('')}${N.map((n, i) => n.hub ? `<g data-n="${i}" class="hub"><rect x="${n.x - 9}" y="${n.y - 9}" width="18" height="18" rx="4" fill="${n.all > n.of * .2 ? '#afd3cf' : '#ff6d3f'}" ${n.pin ? 'stroke="#f7f0e1" stroke-width="3"' : ''}/><title>${esc(`${n.name} ${n.id}`)}</title></g>` : `<g data-n="${i}"><circle cx="${n.x}" cy="${n.y}" r="6" fill="#8ee6de"/><title>${esc(n.id)}</title></g>`).join('')}${few ? N.filter(n => !n.hub).map(n => `<text x="${n.x > W - 150 ? n.x - 11 : n.x + 11}" y="${n.y + 4.5}" ${n.x > W - 150 ? 'text-anchor="end"' : ''}>${esc(cut(n.id))}</text>`).join('') : ''}</svg>
<p class="soft sm">Round: your pins. Square: a detail they share. Orange means at most one in five have it, pale means it is common. Rare is a lead, not proof: check who else is behind it.${c.pins.length > 60 ? ' The first 60 pins are drawn.' : ''}</p>
${H.length ? `<div class="scroll"><table class="read"><thead><tr><th>Shared detail</th><th>Your pins</th><th>Everyone</th></tr></thead><tbody>${H.map(h => `<tr data-hub="${N.indexOf(nodes.get(h.id))}"><td><span class="soft">${esc(h.name)}</span><br><span class="mono sm">${esc(cut(h.id))}</span></td><td>${h.to.size}</td><td>${h.all} of ${h.of}</td></tr>`).join('')}</tbody></table></div>` : '<p>Your pins share nothing in this data. That is a finding too.</p>'}`;
  const hot = i => el.querySelectorAll('path').forEach(p => p.classList.toggle('on', p.dataset.h === i)); el.querySelectorAll('[data-hub]').forEach(t => { t.onmouseenter = () => hot(t.dataset.hub); t.onmouseleave = () => hot(''); }); el.querySelectorAll('.hub').forEach(g => { g.onmouseenter = () => hot(g.dataset.n); g.onmouseleave = () => hot(''); });
}

/* ------------------------------------------------ Python Forge */
const TABLES = { tempo: ['requests'], hydra: ['accounts', 'requests'], beacon: ['conn'], crowd: ['accounts', 'posts'], personas: ['users', 'listings'] };
const starter = (job, w) => `"""${G.C.forge[job].title}

Return ${G.C.forge[job].want.replace(/\. /g, '.\n')}

tables is a dict. Each value is a list of dicts:
${TABLES[job].map(t => `  ${t}: ${w.schema[t].map(c => c[0]).join(', ')}`).join('\n').replace(/(.{70,90}?), /g, '$1,\n      ')}

It is scored on data you have not seen, so do not hardcode IDs.
"""
from collections import Counter, defaultdict
from statistics import mean, pstdev


def detect(tables):
    hits = set()
    for row in tables["${TABLES[job][0]}"]:
        pass  # your logic here
    return hits
`;
const py = {
  w: null, n: 0, wait: {}, state: 'off',
  say() { const e = $('#pystate'); if (e) e.textContent = { off: '', load: 'Python is starting…', dead: 'Python could not start here. Use the sliders, or the terminal game.' }[this.state] ?? `Python ${this.state}, sandboxed. It cannot reach your files.`; },
  start() { if (this.w) return; this.state = 'load'; try { const w = this.w = new Worker('js/pyworker.js', { type: 'module' }); w.onmessage = ({ data: d }) => { if (w !== this.w) return; if (d.ready) { this.state = d.ready; this.say(); } else if (d.dead) this.fail(); else { this.wait[d.id]?.(d); delete this.wait[d.id]; } }; w.onerror = e => { e.preventDefault?.(); if (w === this.w) this.fail(); }; } catch { this.fail(); } this.say(); },
  fail() { this.state = 'dead'; this.w?.terminate(); this.w = null; for (const k in this.wait) this.wait[k]({ err: 'Python could not start here.', hits: [], out: '' }); this.wait = {}; this.say(); },
  stop(msg) { this.w?.terminate(); this.w = null; const ws = Object.values(this.wait); this.wait = {}; ws.forEach(f => f({ err: msg, hits: [], out: '' })); this.start(); },
  async run(source, sets) { this.start(); if (!this.w) return { err: 'Python could not start here.', hits: [], out: '' }; const boot = Date.now(); while (this.state === 'load' && Date.now() - boot < 90000) await new Promise(r => setTimeout(r, 60)); if (this.state === 'load') this.fail(); if (!this.w) return { err: 'Python could not start here.', hits: [], out: '' }; return new Promise(ok => { const id = ++this.n, t = setTimeout(() => this.stop('Your detector ran longer than 30 seconds. Look for a loop inside a loop over requests.'), 30000); this.wait[id] = d => { clearTimeout(t); ok(d); }; this.w.postMessage({ id, source, sets: JSON.stringify(sets) }); }); },
};
let fj = null;
const forgeTabs = () => `<div class="seg fmode">${[['python', 'Python'], ['sliders', 'Sliders']].map(([k, n]) => `<button data-a="fmode" data-v="${k}" aria-pressed="${G.fgMode === k}">${n}</button>`).join('')}</div>`;
const forge = job => {
  const j = G.C.forge[job], w = buildWorld(j.world, 'practice'); fj = { job, j, w, busy: false }; const src = G.S.py[job] ?? starter(job, w);
  return `<div class="fgx"><section class="brief">${forgeTabs()}<h1>${esc(j.title)}</h1><p>Write <code>detect(tables)</code> so that it returns ${esc(j.want)}</p><p class="soft sm">Test on practice data as often as you like. Fire scores you on three ranges you have not seen, and your worst range counts. Up to ${j.xp} XP.</p><div class="score"><span>Best in Python</span>${G.bar(G.S.forgePy[job] || 0)}<span class="num">${(G.S.forgePy[job] || 0).toFixed(2)}</span><span>Best with sliders</span>${G.bar(G.S.forge[job] || 0)}<span class="num">${(G.S.forge[job] || 0).toFixed(2)}</span></div><h2>Your data</h2><div class="tree">${TABLES[job].map((t, i) => `<details ${i ? '' : 'open'}><summary>${t}<span>${w.rows[t].length}</span></summary><p class="soft">${esc(w.notes[t])}</p><ul>${w.schema[t].map(([n, k], x) => `<li><button data-a="pyput" data-v="${n}" title="Insert ${n}"><b>${n}</b><small>${esc(String(w.rows[t][0][x] ?? 'empty').slice(0, 22))}</small></button></li>`).join('')}</ul></details>`).join('')}</div></section><section class="edit">${editorHtml('py', 'Python detector', src)}<div class="row tools">${btn('pytest', `Test <kbd>${mod()}↵</kbd>`)}${btn('pyfire', 'Fire', '', 'go')}<span class="gap"></span>${btn('pyreset', 'Start over')}${btn('pysave', 'Save .py', '', '', downloads ? '' : 'hidden')}</div><p class="soft sm" id="pystate"></p><div id="pyout" aria-live="polite"></div></section></div>`;
};
let keep = 0;
const afterForge = job => { const words = [...TABLES[job].map(t => [t, 'table']), ...TABLES[job].flatMap(t => fj.w.schema[t].map(c => [c[0], t])), ...PK.map(k => [k, 'keyword']), ...PF.map(k => [k, 'name'])]; editor($('#py'), { lang: 'py', words: () => words, run: () => A.pytest(), change: v => { G.S.py[job] = v; clearTimeout(keep); keep = setTimeout(G.save, 900); } }); py.start(); py.say(); };
const dicts = (w, job) => Object.fromEntries(TABLES[job].map(t => { const c = w.schema[t].map(x => x[0]); return [t, w.rows[t].map(r => Object.fromEntries(c.map((n, i) => [n, r[i]])))]; }));
const names = (xs, w) => xs.length ? `<span class="mono sm">${xs.slice(0, 8).map(esc).join(', ')}${xs.length > 8 ? ` and ${xs.length - 8} more` : ''}</span>` : 'none';
async function shoot(fire) {
  const f = fj; if (f.busy) return; const src = G.tidy($('#py').value.replace(/[\u2013\u2014]/g, '-')); f.busy = true; document.querySelectorAll('[data-a=pytest],[data-a=pyfire]').forEach(b => { b.disabled = true; }); $('#pyout').innerHTML = `<p class="soft">${py.state === 'load' ? 'Starting Python, then running…' : 'Running…'}</p>`;
  await new Promise(r => setTimeout(r, 30)); const seeds = fire ? ['range-a', 'range-b', 'range-c'] : ['practice'], ws = seeds.map(s => s === 'practice' ? f.w : buildWorld(f.j.world, s)), r = await py.run(src, ws.map(w => dicts(w, f.job)));
  f.busy = false; if (fj !== f || !$('#pyout')) return; document.querySelectorAll('[data-a=pytest],[data-a=pyfire]').forEach(b => { b.disabled = false; });
  const rs = r.hits.map((h, i) => { const truth = f.j.truth.flatMap(k => ws[i].truth[k]).map(String); return { n: fire ? 'Range ' + 'ABC'[i] : 'Practice', ...G.K.score(h, truth), notes: G.K.explain(h, ws[i]), miss: truth.filter(x => !h.includes(x)), extra: h.filter(x => !truth.includes(x)) }; });
  let h = r.err ? `<pre class="bad">${esc(r.err)}</pre>` : '';
  if (!r.err) { const worst = Math.min(...rs.map(x => x.f)); h = `<div class="say">${fire ? `<p class="big ${worst >= .95 ? 'ice' : 'hot'}">${worst.toFixed(2)}</p><p>F1 on your worst range.</p>` : ''}<div class="scroll"><table class="read"><thead><tr><th>Data</th><th>Precision</th><th>Recall</th><th>F1</th></tr></thead><tbody>${rs.map(x => `<tr><td>${x.n}</td><td>${Math.floor(x.p * 100)}%</td><td>${Math.floor(x.r * 100)}%</td><td>${x.f.toFixed(2)}</td></tr>`).join('')}</tbody></table></div>${[...new Set(rs.flatMap(x => x.notes))].slice(0, 4).map(n => `<p class="sm">${esc(n)}</p>`).join('')}${fire ? '' : `<p>Missed: ${names(rs[0].miss)}</p><p>Wrongly flagged: ${names(rs[0].extra)}</p>`}</div>`; }
  if (r.out) h += `<p class="soft sm">Printed</p><pre>${esc(r.out)}</pre>`; $('#pyout').innerHTML = h;
  if (fire && !r.err) { const v = Math.min(...rs.map(x => x.f)), paid = G.forgePaid(f.job), copied = /exported from GHOSTLINE/.test(src), box = copied ? G.S.forge : G.S.forgePy; box[f.job] = Math.max(box[f.job] || 0, Math.round(v * 1e4) / 1e4); G.save(); const more = G.forgePaid(f.job) - paid; if (more > 0) G.gain(more, f.j.skills); if (v >= .95) G.unlock('forge90'); if (copied) $('#pyout').insertAdjacentHTML('beforeend', '<p class="soft sm">This is the slider export, so it pays the slider award. Write your own for the rest.</p>'); }
}

/* ------------------------------------------------ Dead Reckoning side panel */
function intel(ir) {
  const el = $('#intel'); if (!el) return; const s = ir.s, found = [...new Set([...document.querySelectorAll('#term .tok')].map(t => t.dataset.v))].reverse().slice(0, 18);
  el.innerHTML = `<h3>Network</h3><ul class="hosts">${Object.entries(s.ip).map(([h, ip]) => `<li><button data-a="cmd" data-v="ssh ${h}" ${h === s.at ? 'aria-current="true"' : ''}><b>${h}</b><small>${h === s.at ? 'you are here' : esc(ip)}</small></button></li>`).join('')}</ul><h3>Seen so far</h3><p class="soft sm">Click a name to put it in the command.</p><div class="found">${found.map(t => `<button class="chip k" data-a="tok" data-v="${esc(t)}">${esc(t)}</button>`).join('') || '<p class="soft sm">Nothing yet</p>'}</div>`;
}
let hi = -1;
function irKey(e) {
  const c = G.ir.log.filter(l => l[0] === 'me').map(l => l[1].split(' $ ').slice(1).join(' $ ')).reverse(), i = e.target;
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); hi = Math.max(-1, Math.min(c.length - 1, hi + (e.key === 'ArrowUp' ? 1 : -1))); i.value = G.ir.line = c[hi] || ''; }
  else if (e.key === 'Tab' && i.value.trim() && !e.shiftKey) { const w = i.value.split(' '), last = w.pop(); if (!last) return; const pool = [...new Set([...document.querySelectorAll('#term .tok')].map(t => t.dataset.v).concat(Object.keys(G.ir.s.ip), ['systemctl', 'journalctl', 'crontab', 'docker', 'hosts', 'flows', 'verify', 'delkey', 'status', 'disable', 'stop', 'list']))].filter(x => x.startsWith(last)); if (!pool.length) return; e.preventDefault(); let p = pool[0]; for (const x of pool) while (!x.startsWith(p)) p = p.slice(0, -1); i.value = G.ir.line = [...w, p].join(' ') + (pool.length === 1 && !p.endsWith('/') ? ' ' : ''); }
  else if (e.key !== 'Shift') hi = -1;
}

/* ------------------------------------------------ search and jump */
let pal = { list: [], at: 0 };
const places = () => { const { C, S } = G; return [
  ...G.TABS.map(([k, n], i) => [n, `Page ${i + 1}`, () => G.go(k)]), ...LEARN.courses.flatMap(c => [[c.title, 'Course', () => G.go('course', c.id)], ...c.lessons.map(l => [l.title, `Lesson, ${c.title}`, () => A.lesson(l.id)]), [`Quiz: ${c.title}`, 'Quiz', () => A.exam(c.id)]]),
  ...C.missions.map(m => [m.title, `Mission, ${G.doneIn(m)} of ${m.challenges.length}`, () => A.mission(m.id)]), ...Object.values(G.cases).map(c => [G.caseTitle(c), `Your case ${c.id}`, () => G.go('case', c.id)]), ...Object.entries(C.cases).map(([k, c]) => [`New case: ${c.title}`, 'Investigation', () => A.open(k)]), ...Object.entries(C.drills).map(([k, c]) => [c.title, 'Writing drill', () => A.open(k)]),
  ...Object.entries(C.forge).map(([k, j]) => [j.title, 'Detection Forge', () => G.go('forge', k)]), ['Dead Reckoning', 'Live response', () => G.go('ir')], ['Daily run', S.daily.run === G.day() ? 'Done today' : 'Ready', () => S.daily.run === G.day() ? G.toast('Done for today. A new one appears at midnight') : A.daily()], ['Card review', `${G.allCards().filter(c => G.cardDue(c.id)).length} due`, () => A.review()], ['Signal or noise', 'Arena', () => A.signal()],
  ...C.bosses.filter(b => S.xp >= b.need).map(b => [G.title(b.name), 'Boss', () => G.go('boss', b.id)]), ['Keyboard shortcuts', 'Help', () => A.keys()]]; };
function find(q) {
  const ws = q.toLowerCase().split(/\s+/).filter(Boolean), hit = pal.all.map(p => { const t = (p[0] + ' ' + p[1]).toLowerCase(); return ws.every(w => t.includes(w)) ? [p, p[0].toLowerCase().startsWith(ws[0] || '') ? 0 : 1] : null; }).filter(Boolean).sort((a, b) => a[1] - b[1]).map(x => x[0]).slice(0, ws.length ? 9 : 12);
  const tech = q.trim().length > 2 ? G.K.tech.find(q).slice(0, 6).map(t => [`${t.id} ${t.name}`, t.stale || 'Technique, Enter to copy', () => G.copy(`${t.id} ${t.name}`, t.id)]) : []; pal.list = [...hit, ...tech]; pal.at = 0; show();
}
const show = () => { $('#found').innerHTML = pal.list.map((p, i) => `<li role="option" id="pal-${i}" aria-selected="${i === pal.at}" data-a="palgo" data-v="${i}"><b>${esc(p[0])}</b><small>${esc(p[1])}</small></li>`).join('') || '<li class="soft">Nothing matches</li>'; $('#palq').setAttribute('aria-activedescendant', 'pal-' + pal.at); $('#found').children[pal.at]?.scrollIntoView({ block: 'nearest' }); };
const KEYS = () => [[`${mod()}K`, 'Search or jump to anything'], ['1 to 6', 'Switch page'], [`${mod()}↵`, 'Run the query, then submit it. In the Forge, test the detector'], ['A to H', 'Pick an answer'], ['Enter', 'Check or continue'], ['Esc', 'Close, or go back'], ['Esc, then Tab', 'Leave the code editor'], ['↑ and Tab', 'Earlier commands and completion in Dead Reckoning'], ['?', 'This list']];

/* ------------------------------------------------ the app around the page */
const icon = (px, plain) => { const c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d'); g.scale(px / 256, px / 256); g.fillStyle = '#06363c'; g.beginPath(); g.roundRect(12, 12, 232, 232, 52); g.fill(); g.save(); g.clip(); g.fillStyle = '#125d63'; g.beginPath(); g.arc(128, 120, 92, 0, 7); g.fill(); g.fillStyle = '#042a2f'; g.fillRect(0, 196, 256, 60); g.restore();
  const ghost = new Path2D('M70 200C68 110 82 48 128 48S188 110 186 200l-14 14-15-13-15 14-14-14-14 14-15-14-15 13Z'); g.fillStyle = '#f7f0e1'; g.fill(ghost); g.fillStyle = '#042a2f'; for (const x of [109, 147]) { g.beginPath(); g.ellipse(x, 108, 9, 13, 0, 0, 7); g.fill(); } g.beginPath(); g.ellipse(128, 140, 7, 9, 0, 0, 7); g.fill(); g.strokeStyle = '#ff6d3f'; g.lineWidth = 9; g.lineJoin = 'round'; g.stroke(new Path2D('M12 200H70C68 110 82 48 128 48S188 110 186 200H244')); return c.toDataURL('image/png'); };
async function connect(use) {
  use('downloads')?.then(d => { downloads = d; document.querySelectorAll('[data-a=pysave], [data-a=savegame]').forEach(b => { b.hidden = !d; }); });
  desktop = await use('desktop'); if (!desktop) return;
  if (desktop.window) {                                                     // running as the installed app
    desktop.app?.dock.setIcon(icon(256)).catch(() => {}); badge();
    desktop.window.setOptions({ width: 1380, height: 880, minWidth: 420, minHeight: 600, backgroundColor: '#042a2f' }).catch(() => {});
    const m = (label, accelerator, click) => ({ label, accelerator, click });
    desktop.Menu?.setApplicationMenu([{ role: 'editMenu' }, { label: 'Go', submenu: [...G.TABS.map(([k, n], i) => m(n, `CmdOrCtrl+${i + 1}`, () => { G.S.name && G.go(k); })), { type: 'separator' }, m('Search or jump', 'CmdOrCtrl+K', () => A.palette()), { label: 'Back', accelerator: 'CmdOrCtrl+[', click: () => { if (!$('#back').hidden) A.back(); } }] }, { role: 'windowMenu' }]).catch(() => {}); return;
  }
  const st = await desktop.install?.state().catch(() => 'unavailable'), b = $('#inst'); if (st === 'available' || (st === 'installed' && desktop.install.open)) { b.hidden = false; b.textContent = st === 'installed' ? 'Open the app' : 'Install the app'; b.dataset.v = st; }
}
const badge = () => { const n = G.allCards().filter(c => G.S.cards[c.id] && G.cardDue(c.id)).length; desktop?.app?.dock?.setBadge(n ? String(n) : '').catch(() => {}); };
function head() {
  $('#jump').hidden = !G.S.name; $('#jump kbd').textContent = mod() + 'K'; const r = G.rank(), me = $('#me'); if (me && G.S.name) me.innerHTML = `<b>${esc(G.S.name)}</b><small>${esc(r.name)}</small>${G.bar(r.part)}<small>${r.hi ? `${r.hi - G.S.xp} XP to go` : 'Top rank'}, ${G.streak()}-day streak</small>`; if (desktop?.window) badge();
}
const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range';
function keys(e) {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k' && G.S.name) { e.preventDefault(); return $('#palq') && !$('#veil').hidden ? A.shut() : A.palette(); }
  if (e.target.id === 'palq') { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); pal.at = (pal.at + d + pal.list.length) % (pal.list.length || 1); show(); } else if (e.key === 'Enter') { e.preventDefault(); A.palgo(pal.at); } return; }
  if (e.target.id === 'cmd' && G.wide()) return irKey(e);
  if (!$('#pop').hidden) { if (e.key === 'Escape') { e.stopImmediatePropagation(); return shut(); } const d = { ArrowDown: 1, ArrowUp: -1 }[e.key], b = [...document.querySelectorAll('#pop button')]; if (d) { e.preventDefault(); b[(b.indexOf(document.activeElement) + d + b.length) % b.length].focus(); } return; }
  if (!$('#veil').hidden && e.key === 'Enter' && !typing(e) && !/^(BUTTON|A|SUMMARY)$/.test(e.target.tagName)) { const b = $('#sheet .btn.go'); if (b) { e.preventDefault(); return b.click(); } }
  if (!$('#veil').hidden || e.metaKey || e.ctrlKey || e.altKey || typing(e) || !G.S.name || !G.wide()) return;
  const n = 'abcdefgh'.indexOf(e.key.toLowerCase()), opts = document.querySelectorAll('.opt');
  if (n >= 0 && opts[n]) { e.preventDefault(); opts[n].click(); }
  else if (e.key === 'Enter' && !/^(BUTTON|A|SUMMARY)$/.test(e.target.tagName)) { const b = $('[data-a=next]') || $('[data-a=check]') || document.querySelector('[data-a=step][data-v="1"]') || $('.btn.go'); if (b) { e.preventDefault(); b.click(); } }
  else if (e.key === 'Escape' && !$('#back').hidden) A.back(); else if (e.key === '?') A.keys(); else if (/^[1-6]$/.test(e.key) && !opts.length) G.go(G.TABS[e.key - 1][0]);
}

globalThis.DESK = { con, tree, ran, cell, shut, bench, afterBench, side, forge, afterForge, forgeTabs, intel, connect: use => { connect(use).catch(() => {}); }, head, links,
  init(api) {
    G = api; ({ $, esc, btn, A } = api); const put = A.put, use = A.usecell, copy = A.copycell, undo = A.undo;
    Object.assign(A, {
      put: v => { const q = $('#q'); if (!G.wide() || !editors.has(q)) return put(v); const pre = q.value.slice(0, q.selectionStart); editors.get(q).type((/[\w)]$/.test(pre) && /^\w/.test(v) ? ' ' : '') + v); },
      dpeek: t => { G.con.table = t; setEditor(`SELECT * FROM ${t} LIMIT 50`); A.run(); },
      usecell: () => { if (!G.wide()) return use(); shut(); const [c, x] = G.con.cell; A.put(`${c} = ${typeof x === 'number' ? x : `'${String(x ?? '').replace(/'/g, "''")}'`} `); }, copycell: () => { if (!G.wide()) return copy(); shut(); G.copy(String(G.con.cell[1] ?? ''), 'Value'); },
      hist: (_, el) => { const h = HIST[G.con.key] || [], r = el.getBoundingClientRect(); if (!h.length) return G.toast('Queries you run are listed here'); pop(r.left, r.bottom + 4, `<div class="hist">${h.map((q, i) => mi('histgo', esc(q.replace(/\s+/g, ' ').slice(0, 110)), i)).join('')}</div>`, el); }, histgo: i => { shut(); setEditor(HIST[G.con.key][i]); },
      copytable: () => { const r = G.con.res; if (!r?.rows.length) return G.toast('Run a query first'); G.copy([r.cols, ...r.rows].map(x => x.map(v => String(v ?? '').replace(/[\t\n]/g, ' ')).join('\t')).join('\n'), G.plural(r.rows.length, 'row')); },
      fmode: v => { G.fgMode = v; G.draw(); }, pytest: () => shoot(false), pyfire: () => shoot(true), pyput: v => editors.get($('#py')).type(v),
      pyreset: () => G.sheet(`<h2>Start over?</h2><p>This replaces your ${esc(fj.j.title)} detector with the empty starter.</p>${btn('pyclear', 'Replace it', '', 'go wide')}${btn('shut', 'Keep mine', '', 'wide')}`), pyclear: () => { A.shut(); delete G.S.py[fj.job]; G.save(); G.draw(); },
      pyopen: () => { const f = G.fg, t = forgePy(f.job, f.rules, G.C.forge[f.job].title), old = G.S.py[f.job]; if (old && old !== t) return G.sheet(`<h2>Replace your detector?</h2><p>The editor already holds a ${esc(G.C.forge[f.job].title)} detector. Opening this rule replaces it.</p>${btn('pyswap', 'Replace it', '', 'go wide')}${btn('shut', 'Keep mine', '', 'wide')}`); A.pyswap(); }, pyswap: () => { const f = G.fg; A.shut(); G.S.py[f.job] = forgePy(f.job, f.rules, G.C.forge[f.job].title); G.save(); G.fgMode = 'python'; G.draw(); },
      pysave: () => downloads.save({ filename: `${fj.job}_detector.py`, data: $('#py').value }).then(() => G.toast('Saved'), () => {}),
      savegame: () => { const { t, ...d } = G.S; downloads.save({ filename: `ghostline-${(d.name || 'save').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'save'}.json`, data: JSON.stringify(d, null, 1) }).then(() => G.toast('Progress saved as a file'), () => G.toast('No file was saved')); },
      savemd: () => { G.flush(); const c = G.cases[G.view[1]]; downloads.save({ filename: c.id + '.md', data: G.textOf(c) }).then(() => G.toast('Saved'), () => {}); },
      palette: () => { if (!G.S.name) return; shut(); pal.all = places(); G.sheet('<input type="search" id="palq" role="combobox" aria-expanded="true" aria-controls="found" aria-label="Search" placeholder="Lesson, mission, case or technique" autocomplete="off" spellcheck="false"><ul id="found" role="listbox"></ul>'); $('#palq').focus(); $('#palq').oninput = e => find(e.target.value); find(''); },
      palgo: i => { const p = pal.list[i]; if (!p) return; A.shut(); G.flush(); p[2](); }, keys: () => G.sheet(`<h2>Keyboard shortcuts</h2><table class="read keys"><tbody>${KEYS().map(k => `<tr><td><kbd>${k[0]}</kbd></td><td>${k[1]}</td></tr>`).join('')}</tbody></table>${btn('shut', 'Done', '', 'wide')}`),
      install: async v => { const b = $('#inst'), r = await desktop.install[v === 'installed' ? 'open' : 'request']().catch(() => 'failed'); if (r === 'installed') { b.textContent = 'Installed'; b.disabled = true; G.toast('Ghostline is installing. Find it with your other apps', 5000); } else if (r === 'failed' || r === 'unavailable') G.toast('That did not work. Try Install as app in the menu of this page', 5000); },
    });
    document.addEventListener('keydown', keys, true); document.addEventListener('pointerdown', e => { if (!$('#pop').hidden && !e.target.closest('#pop')) $('#pop').hidden = true; });
    document.addEventListener('contextmenu', e => { const td = G.wide() && e.target.closest('td[data-a=cell]'); if (td) { e.preventDefault(); cell(td.dataset.v, td); } });
  }, get canSave() { return !!downloads; } };
}
