/* Small hands-on models used inside lessons. Each one draws into the element it is given and handles its own input. */
{
const slider = (id, label, min, max, val, step = 1) => `<label class="wl" for="${id}"><span>${label}</span><output class="num"></output></label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}">`;
const on = (el, draw) => { el.oninput = draw; draw(); };
const set = (el, id, text) => { el.querySelector(`label[for=${id}] output`).textContent = text; el.querySelector('#' + id).setAttribute('aria-valuetext', text); };
const seg = (el, names, pick) => { el.insertAdjacentHTML('afterbegin', `<div class="seg">${names.map((n, i) => `<button data-i="${i}" aria-pressed="${!i}">${n}</button>`).join('')}</div>`); el.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; el.querySelectorAll('.seg button').forEach(x => x.setAttribute('aria-pressed', x === b)); pick(+b.dataset.i); }; pick(0); };

/* labelled dots for the threshold plot: 46 benign and 14 hostile, overlapping a little */
const dots = seed => { const r = new Rand('tune:' + seed), bell = () => (r.random() + r.random() + r.random() + r.random() - 2) / 2, out = []; for (let i = 0; i < 60; i++) { const bad = i < 14; out.push({ bad, x: Math.min(.98, Math.max(.02, (bad ? .7 : .36) + bell() * (bad ? .5 : .62))), y: .12 + .76 * r.random() }); } return out; };
const judge = (pts, at) => { const hit = pts.filter(p => p.x >= at), tp = hit.filter(p => p.bad).length, bad = pts.filter(p => p.bad).length; return { p: hit.length ? tp / hit.length : 0, r: tp / bad, wrong: hit.length - tp, missed: bad - tp }; };
const plot = (pts, at) => `<svg viewBox="0 0 340 120" role="img" aria-label="${pts.length} accounts by score, with the threshold at ${Math.round(at * 100)}"><rect width="340" height="120" rx="10" fill="#042a2f"/><rect x="${at * 340}" width="${340 - at * 340}" height="120" fill="#125d63"/>${pts.map(p => `<circle cx="${(p.x * 340).toFixed(1)}" cy="${(p.y * 120).toFixed(1)}" r="4.5" fill="${p.bad ? '#ff6d3f' : '#afd3cf'}"/>`).join('')}<path d="M${at * 340} 0V120" stroke="#f7f0e1" stroke-width="2.5"/></svg>`;
const tune = (el, seed) => {
  const pts = dots(seed); el.innerHTML = `<div class="plot"></div>${slider('tune', 'Threshold', 0, 100, 50)}<p class="sm soft say2"></p>`;
  on(el, () => { const at = +el.querySelector('#tune').value / 100, j = judge(pts, at); el.querySelector('.plot').innerHTML = plot(pts, at); set(el, 'tune', String(Math.round(at * 100))); el.querySelector('.say2').innerHTML = `Precision <b class="num">${Math.floor(j.p * 100)}%</b> with ${j.wrong} wrongly flagged. Recall <b class="num">${Math.floor(j.r * 100)}%</b> with ${j.missed} missed.`; });
};

const W = {
  group(el) {
    const rows = [['ana', 'coding'], ['bo', 'recon'], ['ana', 'writing'], ['bo', 'recon'], ['cy', 'coding'], ['bo', 'coding'], ['ana', 'coding'], ['bo', 'recon']]; el.innerHTML = '<div class="piles"></div><pre class="wrap"></pre>';
    seg(el, ['Raw rows', 'By account', 'By topic'], i => {
      const card = r => `<span class="mini">${r[0]}, ${r[1]}</span>`, keys = i ? [...new Set(rows.map(r => r[i - 1]))] : [];
      el.querySelector('.piles').innerHTML = i ? keys.map(k => { const g = rows.filter(r => r[i - 1] === k); return `<div class="pile"><b>${k}</b><span class="num">COUNT(*) = ${g.length}</span>${g.map(card).join('')}</div>`; }).join('') : `<div class="pile">${rows.map(card).join('')}</div>`;
      el.querySelector('pre').textContent = i ? `SELECT ${['account', 'topic'][i - 1]}, COUNT(*)\nFROM requests\nGROUP BY ${['account', 'topic'][i - 1]}` : 'SELECT account, topic\nFROM requests';
    });
  },
  keys(el) {
    const S = [['Traveller', 'One client, moving between countries. It is never in two places at once.', [[0, 4, 'DE'], [5, 9, 'FR'], [10, 14, 'JP'], [15, 19, 'US']].map(([a, b, c]) => ({ a, b, c, k: 0 }))],
      ['Stolen key', 'The owner carries on as normal. A second client starts and overlaps with them.', [{ a: 0, b: 19, c: 'CA', k: 0 }, { a: 11, b: 19, c: 'RO', k: 1 }]],
      ['Reseller', 'Many clients at the same time, in many places. This key serves a crowd.', Array.from({ length: 9 }, (_, i) => ({ a: [0, 3, 1, 6, 2, 8, 4, 5, 0][i], b: [9, 15, 19, 17, 12, 19, 14, 19, 7][i], c: ['BR', 'IN', 'US', 'VN', 'PL', 'NG', 'ID', 'MX', 'TR'][i], k: i }))]];
    const col = ['#8ee6de', '#ff6d3f', '#f7f0e1', '#ffc15e', '#5cc0ff', '#c9a7ff', '#9ad97a', '#ff9fb4', '#afd3cf']; el.innerHTML = '<div class="plot"></div><p class="sm"></p>';
    seg(el, S.map(s => s[0]), i => { const L = S[i][2], h = Math.max(110, L.length * 20 + 14); el.querySelector('.plot').innerHTML = `<svg viewBox="0 0 340 ${h}" role="img" aria-label="${S[i][0]}: ${new Set(L.map(x => x.k)).size} client programs over 20 days"><rect width="340" height="${h}" rx="10" fill="#042a2f"/>${L.map((x, n) => { const y = i === 0 ? 48 : 16 + n * (h - 24) / L.length; return `<rect x="${12 + x.a * 16}" y="${y}" width="${(x.b - x.a) * 16}" height="14" rx="4" fill="${col[x.k]}"/><text x="${17 + x.a * 16}" y="${y + 11.5}" font-size="12" font-weight="600" fill="#042a2f">${x.c}</text>`; }).join('')}</svg>`; el.querySelector('p').textContent = S[i][1]; });
  },
  pr: el => tune(el, 3),
  base(el) {
    const N = [10, 50, 100, 500, 1000, 5000, 10000], A = [90, 95, 98, 99, 99.5, 99.9]; el.innerHTML = `<div class="dots100" role="img"></div><p class="say2"></p>${slider('rare', 'Hostile accounts', 0, 6, 4)}${slider('acc', 'Detector accuracy', 0, 5, 3)}`;
    on(el, () => { const n = N[+el.querySelector('#rare').value], a = A[+el.querySelector('#acc').value] / 100, real = 100 * a / (a + (1 - a) * (n - 1)), k = Math.round(real), g = el.querySelector('.dots100'); g.innerHTML = Array.from({ length: 100 }, (_, i) => `<i class="${i < k ? 'bad' : ''}"></i>`).join(''); g.setAttribute('aria-label', `${k} of 100 alerts are real`); el.querySelector('.say2').innerHTML = `<b class="ice">${k < 1 ? 'Fewer than 1' : k} in 100 alerts ${k === 1 ? 'is' : 'are'} real.</b>`; set(el, 'rare', `1 in ${n.toLocaleString('en')}`); set(el, 'acc', A[+el.querySelector('#acc').value] + '%'); });
  },
  word(el) {
    const R = [[5, 'Almost no chance', '1 to 5%'], [20, 'Very unlikely', '5 to 20%'], [45, 'Unlikely', '20 to 45%'], [55, 'Roughly even chance', '45 to 55%'], [80, 'Likely', '55 to 80%'], [95, 'Very likely', '80 to 95%'], [100, 'Almost certain', '95 to 99%']]; el.innerHTML = `<p class="say2 bigw"></p>${slider('prob', 'Probability', 1, 99, 65)}`;
    on(el, () => { const v = +el.querySelector('#prob').value, r = R.find(r => v < r[0]) || R[6]; el.querySelector('.say2').innerHTML = `<b>${r[1]}</b><br><span class="num">${r[2]}</span>`; set(el, 'prob', v + '%'); });
  },
  diamond(el) {
    const P = [['Adversary', 'Who set this server up? Check registration details, the times it was managed and reused account names. Weakest evidence, so go slowly.'], ['Infrastructure', 'You are here: 203.0.113.7. What else lives on it? Look for other domains, the same certificate, the same hosting account.'], ['Victim', 'Which of our hosts, and which partners, contacted this address? This finds victims who do not know yet.'], ['Capability', 'What talked to it? Pull the file that made the connection, then search for that file elsewhere.']], xy = [[170, 26], [292, 110], [170, 194], [48, 110]];
    el.innerHTML = `<div class="dia"><svg viewBox="0 0 340 220" aria-hidden="true"><path d="M170 26L292 110L170 194L48 110ZM170 26V194M48 110H292" fill="none" stroke="#23666c" stroke-width="2.5"/></svg>${P.map((p, i) => `<button data-i="${i}" style="left:${xy[i][0] / 3.4}%;top:${xy[i][1] / 2.2}%">${p[0]}</button>`).join('')}</div><p class="say"></p>`;
    const pick = i => { el.querySelectorAll('[data-i]').forEach((b, n) => b.setAttribute('aria-pressed', n === i)); el.querySelector('.say').textContent = P[i][1]; }; el.onclick = e => { const b = e.target.closest('[data-i]'); if (b) pick(+b.dataset.i); }; pick(1);
  },
  beacon(el) {
    const r = new Rand('beacon'), noise = Array.from({ length: 24 }, () => r.random() * 2 - 1); el.innerHTML = `<div class="plot"></div>${slider('jit', 'Jitter', 0, 90, 0, 5)}<p class="sm soft say2"></p>`;
    on(el, () => { const j = +el.querySelector('#jit').value / 100, g = noise.map(n => 1 + n * j), m = g.reduce((a, b) => a + b) / g.length, sd = Math.sqrt(g.reduce((a, b) => a + (b - m) ** 2, 0) / g.length), sum = m * g.length; let x = 0; el.querySelector('.plot').innerHTML = `<svg viewBox="0 0 340 64" role="img" aria-label="24 connections over time"><rect width="340" height="64" rx="10" fill="#042a2f"/>${g.map(v => { x += v; return `<path d="M${(8 + 322 * x / sum).toFixed(1)} 14V50" stroke="#ff6d3f" stroke-width="3"/>`; }).join('')}</svg>`; const cv = sd / m; set(el, 'jit', `${Math.round(j * 100)}%`); el.querySelector('.say2').innerHTML = `Variation <b class="num">${cv.toFixed(2)}</b>. ${cv < .1 ? 'As steady as a clock. Easy to see, and most clocks are harmless.' : cv < .3 ? 'Looser, and still far steadier than a person.' : 'Timing alone no longer gives it away. Rarity still does.'}`; });
  },
};
globalThis.WIDGETS = W; globalThis.TUNE = { mount: tune, dots, judge };
}
