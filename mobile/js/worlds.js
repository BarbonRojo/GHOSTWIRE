/* Seeded scenario generators, a line-for-line port of ghostline/worlds.py. Every draw from r must stay in the same
   order as the Python, or seeds stop matching. All names, addresses and actors are fictional. */
{
const g = globalThis, DAY = 86400, T0 = 1796083200, int = Math.trunc;
const rnd = (x, n) => Number(x.toFixed(n));
const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
const hex = (r, n) => { let s = ''; while (n--) s += '0123456789abcdef'[r.below(16)]; return s; };
const uniq = (r, used, make) => { for (;;) { const v = make(); if (!used.has(v)) { used.add(v); return v; } } };
const cmp = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; return 0; };
const sorted = xs => [...xs].sort(cmp), by = i => (a, b) => a[i] - b[i];
const table = (w, name, cols, rows, note) => { w.schema[name] = cols.split(' ').map(c => { const [n, t] = c.split(':'); return [n, { i: 'INTEGER', r: 'REAL' }[t] || 'TEXT']; }); w.rows[name] = rows; w.notes[name] = note; };
const world = (kind, seed) => ({ kind, seed: String(seed), schema: {}, rows: {}, notes: {}, truth: {}, decoys: {} });

function llmapi(seed) {
  const r = new Rand('llmapi:' + seed), w = world('llmapi', seed), ids = new Set(), keys = new Set(), ips = new Set();
  const acct = () => uniq(r, ids, () => 'acc_' + hex(r, 6)), key = () => uniq(r, keys, () => 'key_' + hex(r, 6));
  const ip = () => uniq(r, ips, () => { const a = r.pick([18, 19]), b = r.int(0, 255), c = r.int(1, 254); return `198.${a}.${b}.${c}`; });
  const CC = 'US US US GB DE CA FR JP BR IN AU NL'.split(' '), ISP = ['Metro Broadband', 'Civic Fiber', 'Northline Telecom', 'Harbor Cable', 'Atlas Mobile'];
  const MAIL = ['gmail.example', 'outlook.example', 'corp.example', 'studio.example', 'univ.example'], UA = ['sdk-python/1.4', 'sdk-typescript/1.9', 'web-app/5.2', 'sdk-java/3.0', 'curl/8.6'];
  const TOPIC = ['coding', 'writing', 'support', 'analysis', 'translation', 'education'], A = [], K = [], Q = [];
  const account = (days, o = {}) => {
    const a = acct(), s = o.signup || ip();
    const row = [a, int(T0 - days * DAY + r.int(0, DAY - 1)), o.mail || r.pick(MAIL), o.pay || 'pay_' + hex(r, 8), s, o.isp || r.pick(ISP), o.cc || r.pick(CC), o.plan || r.pick(['free', 'pro', 'pro', 'api', 'api'])];
    A.push(row);
    const k = key();
    K.push([k, a, row[1] + r.int(60, 7200)]);
    const ja4 = o.ja4 || 't13d' + hex(r, 8);
    return { a, k, ip: s, isp: row[5], cc: row[6], ja4, ua: r.pick(UA), topic: r.pick(TOPIC) };
  };
  const req = (p, ts, o = {}) => {
    const v = (n, d) => n in o ? o[n] : d;
    Q.push([0, int(ts * 1000), p.a, p.k, v('ip', p.ip), v('isp', p.isp), v('cc', p.cc), v('ua', p.ua), v('ja4', p.ja4), v('sess', 's_' + hex(r, 8)), v('tpl', 'tpl_' + hex(r, 8)),
      v('topic', p.topic), v('tin', r.int(80, 3000)), v('tout', r.int(50, 1500)), v('tools', 0), v('ref', r.random() < 0.004 ? 1 : 0)]);
  };
  const human = (p, n) => {
    while (n > 0) {
      let t = T0 + r.int(0, 13) * DAY; t += int(Math.max(0, Math.min(86000, r.gauss(15, 3.5) * 3600)));
      const s = 's_' + hex(r, 8), tpl = 'tpl_' + hex(r, 8), m = Math.min(n, r.int(1, 8));
      for (let i = 0; i < m; i++) {
        const x = r.random() < .5 ? tpl : 'tpl_' + hex(r, 8), tools = r.random() < .15 ? 1 : 0;
        req(p, t, { sess: s, tpl: x, tools });
        t += r.uniform(15, 400); n--;
      }
    }
  };
  const people = range(0, 170).map(() => account(r.int(5, 500)));
  for (const p of people) human(p, r.int(8, 60));
  const nat = ip(), uni = range(0, 14).map(() => account(r.int(20, 90), { cc: 'US', isp: 'State University', mail: 'univ.example', signup: nat, plan: 'pro' }));
  for (const p of uni) human(p, r.int(10, 35));
  const ev = account(400, { cc: 'US', isp: 'Cloudfield Hosting', mail: 'corp.example', plan: 'api' }), etpl = 'tpl_' + hex(r, 8);
  for (let i = 0; i < 1500; i++) { const t = T0 + 2 * DAY + i * 40 + r.uniform(0, 9), tout = r.int(5, 60), tin = r.int(900, 1400); req(ev, t, { tpl: etpl, topic: 'evaluation', sess: 's_eval' + String(int(i / 100)).padStart(3, '0'), tout, tin }); }
  const ci = account(210, { cc: 'DE', isp: 'Cloudfield Hosting', mail: 'corp.example', plan: 'api' });
  for (let j = 0; j < 8; j++) { let t = T0 + (j + 2) * DAY + 3 * 3600; for (let i = 0; i < 60; i++) { req(ci, t, { sess: 's_ci000' + j, topic: 'coding', tools: 1, tout: r.int(80, 700) }); t += r.uniform(.5, 2.5); } }
  const rw = account(300, { cc: 'GB', mail: 'corp.example', plan: 'pro' });
  'GB GB FR FR DE JP JP AU AU GB'.split(' ').forEach((cc, d) => { const x = ip(); for (let i = 0; i < 6; i++) req(rw, T0 + (d + 1) * DAY + 9 * 3600 + i * 900, { ip: x, cc, isp: 'Hotel WiFi', topic: 'writing' }); });
  const pt = account(320, { cc: 'US', mail: 'corp.example', plan: 'pro' });
  pt.topic = 'exploit_dev'; human(pt, 70);
  for (const [mail, isp] of [['proton.example', 'BulletVPS'], ['mailbox-temp.example', 'Atlas Mobile'], ['mailbox-temp.example', 'ResiProxy Mesh'], ['proton.example', 'Civic Fiber']]) { const p = account(r.int(3, 200), { mail, isp }); human(p, r.int(10, 30)); }
  for (let n = r.int(4, 11); n--;) account(r.int(1, 60));
  const rs = account(26, { cc: 'NL', isp: 'BulletVPS', mail: 'proton.example', plan: 'api' });
  const ends = range(0, 58).map(() => [ip(), r.pick([...CC, 'VN', 'ID', 'TR', 'UA']), r.pick([...UA, 'OpenCat/2', 'chatbox/1.1', 'relay-client/0.3']), 't13d' + hex(r, 8)]);
  for (let i = 0; i < 1300; i++) { const e = r.pick(ends), t = T0 + r.uniform(1, 13) * DAY, isp = r.pick(ISP), topic = r.pick(TOPIC); req(rs, t, { ip: e[0], cc: e[1], ua: e[2], ja4: e[3], isp, topic }); }
  const sk = r.pick(people.filter(p => ['US', 'GB', 'CA', 'DE'].includes(p.cc))), thief = ip(), t0 = T0 + r.uniform(7, 9) * DAY, beef = 't13dbeef' + hex(new Rand(seed), 4);
  for (let i = 0; i < 240; i++) { const t = t0 + i * r.uniform(60, 240), topic = r.random() < .7 ? 'exploit_dev' : 'recon', ref = r.random() < .35 ? 1 : 0; req(sk, t, { ip: thief, isp: 'BulletVPS', cc: 'MD', ja4: beef, ua: 'python-requests/2.31', topic, ref }); }
  const tpls = range(0, 3).map(() => 'tpl_' + hex(r, 8)), ja4 = 't13d' + hex(r, 8), pays = range(0, 4).map(() => 'pay_' + hex(r, 8)), ban = 6 * DAY + r.int(6, 18) * 3600, pools = [];
  const sizes = [r.int(16, 20), r.int(12, 15)];
  sizes.forEach((size, n) => {
    const pool = range(0, size).map(() => { const d = r.uniform(3, 9), cc = r.pick(['US', 'SG', 'US']), pay = r.pick(pays); return account(d, { cc, isp: 'ResiProxy Mesh', mail: 'mailbox-temp.example', pay, plan: 'api', ja4 }); });
    pools.push(pool);
    const [a, b] = n === 0 ? [0, ban] : [ban + r.int(1, 4) * 3600, 13 * DAY];
    for (const p of pool) for (let i = 0, m = r.int(70, 100); i < m; i++) {
      const t = T0 + r.uniform(a, b), x = i % 9 === 0 ? ip() : p.ip, tpl = r.pick(tpls), topic = r.random() < .8 ? 'reasoning_extraction' : 'coding', tin = r.int(180, 420), tout = r.int(2800, 7900), ref = r.random() < .06 ? 1 : 0;
      req(p, t, { ip: x, tpl, topic, tin, tout, ref });
    }
  });
  const ag = account(11, { cc: 'RO', isp: 'BulletVPS', mail: 'proton.example', plan: 'api' }), agent_sessions = [];
  for (let j = 0; j < 5; j++) {
    let t = T0 + r.uniform(3, 12) * DAY; const s = 's_' + hex(r, 8);
    agent_sessions.push(s);
    for (let i = 0, m = r.int(110, 170); i < m; i++) { const topic = r.pick(['recon', 'exploit_dev', 'credential_access', 'lateral_movement']), tout = r.int(40, 500), ref = r.random() < .08 ? 1 : 0; req(ag, t, { sess: s, tools: 1, topic, tout, ref }); t += r.uniform(.3, 2.2); }
  }
  Q.sort(by(1)); Q.forEach((q, i) => { q[0] = i + 1; });
  const bans = pools[0].map(p => [p.a, int(T0 + ban + r.int(0, 900)), 'automated: extraction classifier']);
  table(w, 'accounts', 'account_id created_at:i email_domain payment_fp signup_ip signup_isp country plan', sorted(A), 'One row per customer account. created_at is epoch seconds.');
  table(w, 'api_keys', 'key_id account_id created_at:i', sorted(K), 'Keys issued to accounts.');
  table(w, 'requests', 'req_id:i ts_ms:i account_id key_id ip isp country user_agent ja4 session_id prompt_tpl topic in_tok:i out_tok:i tool_calls:i refused:i', Q,
    'One row per model call. ts_ms is epoch MILLIseconds. prompt_tpl is a hash of the prompt with variables removed. topic is a classifier label.');
  table(w, 'bans', 'account_id banned_at:i reason', sorted(bans), 'Accounts already actioned.');
  const both = new Set(pools.flat().map(p => p.a));
  w.truth = { reseller: [rs.a], stolen: [sk.a], hydra1: pools[0].map(p => p.a), hydra2: pools[1].map(p => p.a), agent: [ag.a], agent_sessions, thief_ip: [thief], templates: tpls, ja4: [ja4], payments: [...new Set(A.filter(a => both.has(a[0])).map(a => a[3]))].sort() };
  w.decoys = { university: uni.map(p => p.a), evaluator: [ev.a], ci_agent: [ci.a], traveller: [rw.a], pentester: [pt.a], ci_sessions: range(0, 8).map(j => 's_ci000' + j) };
  return w;
}

function enclave(seed) {
  const r = new Rand('enclave:' + seed), w = world('enclave', seed), n1 = r.int(20, 90), n2 = r.int(1, 250), net = `10.${n1}.${n2}.`, n = r.shuffle(range(20, 200));
  const names = 'ws-ops1 ws-ops2 ws-ops3 ws-eng1 ws-eng2 ws-ir srv-file srv-hist srv-dc hmi-ant1 acu-plc1 acu-plc2 srv-patch'.split(' '), H = {};
  names.forEach((h, i) => { H[h] = net + n[i]; });
  const role = { ws: 'workstation', srv: 'server', hmi: 'operator interface', acu: 'antenna controller' }, conn = [], dns = [], mb = [], au = [];
  const ext = () => { const a = r.pick(['192.0.2', '198.51.100', '203.0.113']); return a + '.' + r.int(2, 254); };
  const hosts = names.filter(h => h.startsWith('ws-') || h.startsWith('srv')), benign = {};
  for (const d of 'mail.corp updates.vendor cdn.news docs.partner weather.met time.ntp telemetry.edr'.split(' ')) benign[d + '.example'] = ext();
  const c = (t, s, d, p, proto, svc, dur, ob, rb) => conn.push([0, rnd(t, 3), s, d, p, proto, svc, rnd(dur, 2), int(ob), int(rb)]);
  for (let d = 0; d < 5; d++) for (const h of hosts) for (let m = r.int(30, 60); m--;) {
    const t = T0 + d * DAY + Math.max(0, Math.min(86399, r.gauss(14, 3) * 3600)), q = r.pick(['mail.corp.example', 'cdn.news.example', 'docs.partner.example', 'weather.met.example']);
    dns.push([rnd(t, 3), H[h], q, 'A', benign[q]]);
    const e = r.expo(1 / 20), o = r.lognorm(7.5, 1), b = r.lognorm(9.5, 1.3);
    c(t + .05, H[h], benign[q], 443, 'tcp', 'ssl', e, o, b);
  }
  const span = 5 * DAY;
  for (const h of hosts) { let t = T0 + r.uniform(0, 300); while (t < T0 + span) { c(t, H[h], benign['telemetry.edr.example'], 443, 'tcp', 'ssl', .4, 610, 240); t += 1800 + r.uniform(-1, 1); } }
  for (const h of names) { let t = T0 + r.uniform(0, 1024); while (t < T0 + span) { c(t, H[h], benign['time.ntp.example'], 123, 'udp', 'ntp', .02, 48, 48); t += 4096; } }
  const vic = r.pick(['ws-eng1', 'ws-eng2']), c2n = r.pick(['cdn-metrics', 'static-assets', 'fontcache', 'sync-edge']), c2d = c2n + '-' + hex(r, 4) + '.example';
  let c2 = ext(); while (Object.values(benign).includes(c2)) c2 = ext();
  const period = r.pick([420, 540, 660]); let t = T0 + r.uniform(.4, .9) * DAY; const start = t;
  for (let k = 0; t < T0 + span; k++) {
    if (k % 12 === 0) dns.push([rnd(t - .1, 3), H[vic], c2d, 'A', c2]);
    const a = r.uniform(.3, .9), o = r.int(280, 330), b = r.int(150, 190);
    c(t, H[vic], c2, 443, 'tcp', 'ssl', a, o, b); t += period * r.uniform(.82, 1.18);
  }
  const tun = `ns-${hex(r, 5)}.invalid`;
  t = T0 + 3.2 * DAY;
  for (let i = 0; i < 620; i++) { dns.push([rnd(t, 3), H['srv-hist'], hex(r, 44) + '.' + tun, 'TXT', '']); t += r.uniform(1, 25); }
  for (let i = 0; i < 90; i++) { const a = rnd(T0 + r.uniform(0, 5) * DAY, 3), h = H[r.pick(hosts)]; dns.push([a, h, `a${hex(r, 24)}.edge.cdn.news.example`, 'A', benign['cdn.news.example']]); }
  const rogue = 'ws-ir';
  for (t = T0; t < T0 + span; t += 120) for (const p of ['acu-plc1', 'acu-plc2']) mb.push([t, H['hmi-ant1'], H[p], 3, 'read_holding_registers', 100, null]);
  for (let d = 0; d < 5; d++) for (let m = r.int(8, 14); m--;) { const a = rnd(T0 + d * DAY + r.uniform(8, 20) * 3600, 3), p = H[r.pick(['acu-plc1', 'acu-plc2'])], reg = r.pick([101, 102]); mb.push([a, H['hmi-ant1'], p, 6, 'write_single_register', reg, r.int(0, 359)]); }
  for (let i = 0; i < 9; i++) { const a = rnd(T0 + 2 * DAY + r.uniform(13, 14) * 3600, 3); mb.push([a, H['ws-eng1'], H['acu-plc2'], 6, 'write_single_register', 110, r.int(1, 9)]); }
  t = T0 + 4 * DAY + r.uniform(1, 3) * 3600;
  for (let i = 0; i < 140; i++) { const f = r.pick([5, 6]), reg = r.pick([101, 102, 17]); mb.push([rnd(t, 3), H[rogue], H['acu-plc1'], f, 'write', reg, r.int(0, 359)]); t += r.expo(1 / 40); }
  const acct = 'svc_' + r.pick(['backup', 'antcal', 'sync']);
  for (let d = 0; d < 5; d++) {
    for (const h of ['ws-ops1', 'ws-ops2', 'ws-ops3', 'ws-eng1', 'ws-eng2']) for (let m = r.int(2, 5); m--;) { const a = rnd(T0 + d * DAY + r.gauss(13, 2.5) * 3600, 3), x = H[r.pick(['srv-file', 'srv-dc', 'srv-patch'])]; au.push([a, H[h], x, h.replace('ws-', ''), 'kerberos', r.random() < .96 ? 'success' : 'failure']); }
    au.push([T0 + d * DAY + 2 * 3600, H['srv-patch'], H['srv-file'], acct, 'ssh-key', 'success']);
  }
  [[vic, 'srv-hist'], ['srv-hist', 'srv-file'], ['srv-hist', rogue], [rogue, 'acu-plc1']].forEach(([s, d], i) => {
    const tt = T0 + (2.6 + i * .42) * DAY + r.uniform(0, 3000);
    if (i === 0) for (let k = 0; k < 7; k++) au.push([rnd(tt - r.uniform(60, 900), 3), H[s], H[d], acct, 'password', 'failure']);
    au.push([rnd(tt, 3), H[s], H[d], acct, 'ssh-key', 'success']);
  });
  conn.sort(by(1)); conn.forEach((x, i) => { x[0] = i + 1; });
  table(w, 'hosts', 'ip name role', [...names.map(h => [H[h], h, role[h.split('-')[0]]]), [net + '1', 'gw', 'router']], 'Asset inventory.');
  table(w, 'conn', 'uid:i ts:r src dst dport:i proto service duration:r orig_bytes:i resp_bytes:i', conn, 'Zeek-style flow records. ts is epoch seconds.');
  table(w, 'dns', 'ts:r src query qtype answer', sorted(dns), 'DNS queries.');
  table(w, 'modbus', 'ts:r src dst func:i func_name register:i value:i', mb.sort(by(0)), 'Modbus/TCP commands to antenna controllers. Function 3 reads; 5 and 6 write.');
  table(w, 'auth', 'ts:r src dst user method result', sorted(au), 'Logons between internal hosts.');
  w.truth = { victim: [H[vic]], c2_ip: [c2], c2_domain: [c2d], tunnel: [tun], tunnel_src: [H['srv-hist']], rogue_writer: [H[rogue]], account: [acct], period: [period], start: [int(start)] };
  w.decoys = { edr: [benign['telemetry.edr.example']], ntp: [benign['time.ntp.example']], maintenance: vic !== 'ws-eng1' ? [H['ws-eng1']] : [], hmi: [H['hmi-ant1']], cdn: ['cdn.news.example'] };
  return w;
}

function social(seed) {
  const r = new Rand('social:' + seed), w = world('social', seed), A = [], P = [], used = new Set();
  const first = 'ana ben cora dev eli fay gus hana ivan june kai lena milo nora omar pia quin rosa sam tess uma vic wes xena yuri zoe'.split(' '), noun = 'reads bakes hikes codes paints runs sails knits films gardens cycles sings'.split(' ');
  const h = () => uniq(r, used, () => { const a = r.pick(first), b = r.pick(noun); return `@${a}_${b}${r.int(1, 999)}`; });
  const bots = () => uniq(r, used, () => { const a = r.pick(first), b = r.pick(first); return `@${a}${b}${r.int(10000, 99999)}`; });
  const post = (a, t, text, url = '', client = 'app') => P.push([0, int(t), a, text, url, client]);
  const chat = ['Coffee first, inbox later.', 'Anyone else watching the match tonight?', 'New sourdough attempt. It is flat again.', 'Trail was muddy but worth it.', 'Bus is late. Again.', 'Finished the book club pick early.', 'Looking for a good dentist in Port Mirel.', 'My cat has opinions about the vacuum.', 'Rain until Thursday, apparently.', 'Three meetings that could have been one note.'];
  const real = [];
  for (let i = 0; i < 150; i++) {
    const a = h(); real.push(a);
    const c = int(T0 - r.uniform(60, 2500) * DAY), f = r.int(20, 900); A.push([a, c, f, r.int(20, 1400), 'app']);
    for (let m = r.int(3, 16); m--;) { let t = T0 + r.int(0, 9) * DAY; t += Math.max(0, Math.min(86399, r.gauss(16, 4) * 3600)); const x = r.random() < .85; post(a, t, x ? r.pick(chat) : 'The harbor tunnel vote is next week. Still reading both sides.'); }
  }
  const fans = r.sample(real, 24);
  for (const d of [2, 5, 8]) for (const a of fans) if (r.random() < .8) { const t = T0 + d * DAY + 20 * 3600 + r.uniform(0, 2400); post(a, t, r.pick(['GO TIDEBREAKERS!!', 'Go Tidebreakers! #tidebreakers', 'tidebreakers all night #tidebreakers'])); }
  const nb = '@portmirel_newswire_bot';
  A.push([nb, T0 - 900 * DAY, 12000, 3, 'newswire-api']);
  for (let i = 0; i < 120; i++) post(nb, T0 + i * 7200, `Headline ${i}: Port Mirel council agenda update.`, 'https://newswire.example/' + i, 'newswire-api');
  const net = range(0, r.int(20, 28)).map(bots), base = T0 - r.uniform(20, 35) * DAY;
  for (const a of net) { const c = int(base + r.uniform(0, 3) * 3600), f = r.int(0, 25); A.push([a, c, f, r.int(300, 900), 'app']); }
  const sites = ['https://mirel-truth.example', 'https://harbor-herald.example'];
  const A1 = ['Port Mirel families', 'Local taxpayers', 'Our dock workers', 'People I trust'], B1 = ['deserve the truth about', 'are being lied to about', 'never agreed to', 'will pay for'], C1 = ['the harbor tunnel.', 'the tunnel deal.', 'the harbor tunnel contract.'], D1 = ['Read this before you vote.', 'Share before it is deleted.', 'Why is nobody covering this?'], waves = [];
  for (let d = 1; d < 10; d++) for (const hr of r.sample([1, 2, 3, 7, 8, 9], 3)) {
    const t = T0 + d * DAY + hr * 3600 + r.uniform(0, 900); waves.push(int(t));
    const line = [r.pick(A1), r.pick(B1), r.pick(C1), r.pick(D1)].join(' ');
    for (const a of net) if (r.random() < .55) {
      const txt = r.random() < .5 ? line : r.random() < .5 ? line.replaceAll('.', '!') : line + ' #OpenTheBooks', tt = t + r.uniform(0, 150), s = r.pick(sites);
      post(a, tt, txt, s + '/' + hex(new Rand(`${seed}${d}`), 6), 'scheduler/0.9');
    }
  }
  for (const a of net) for (let m = r.int(1, 3); m--;) { const t = T0 + r.uniform(0, 9) * DAY; post(a, t, r.pick(chat)); }
  const sharer = r.pick(real.filter(a => !fans.includes(a)));
  post(sharer, T0 + 4 * DAY + 12 * 3600, 'Is this true? Seems thin on sources.', sites[0] + '/share');
  P.sort(by(1)); P.forEach((x, i) => { x[0] = i + 1; });
  table(w, 'accounts', 'handle created_at:i followers:i following:i signup_client', sorted(A), 'One row per account. Epoch seconds.');
  table(w, 'posts', 'post_id:i ts:i handle text url client', P, 'Public posts over ten days.');
  w.truth = { network: net, sites: ['mirel-truth.example', 'harbor-herald.example'], waves };
  w.decoys = { fans, newsbot: [nb], sharer: [sharer] };
  return w;
}

function market(seed) {
  const r = new Rand('market:' + seed), w = world('market', seed), used = new Set(), U = [], P = [], L = [];
  const adj = 'grey null cold rust salt void pale iron zero dusk'.split(' '), nn = 'heron vector monk fox ledger otter prism wasp kite anvil'.split(' ');
  const nick = () => uniq(r, used, () => { const a = r.pick(adj), b = r.pick(['', '_', '.']), c = r.pick(nn), d = String(r.int(2, 99)); return a + b + c + r.pick(['', d]); });
  const F = ['harbor', 'cellar', 'nightdesk'], wal = () => 'bc1q' + hex(r, 18) + 'zz', pg = () => hex(r, 16).toUpperCase(), tox = () => hex(r, 24).toUpperCase();
  const user = (f, n, j, ...x) => U.push([f, n, int(j), ...x]), post = (f, n, t, b) => P.push([0, int(t), f, n, b]), listing = (f, n, t, ...x) => L.push([0, int(t), f, n, ...x]);
  const escrow = {}; for (const f of F) escrow[f] = wal();
  const items = ['VPN lifetime accounts', 'Streaming combo list', 'RDP access, small business', 'Residential proxy traffic, 50 GB', 'Aged mail accounts x100', 'SMS verification credits'], chatter = ['Vouch, fast delivery.', 'Is escrow down again?', 'Price check please.', 'Mods, close this thread.', 'Need a reseller for EU traffic.', 'Got burned last week, use escrow.'];
  for (const f of F) for (let i = 0; i < 26; i++) {
    const n = nick(), jt = T0 - r.uniform(30, 900) * DAY, p = r.random() < .5 ? pg() : '', c = r.random() < .5 ? tox() : '';
    user(f, n, jt, p, c, r.int(0, 80));
    for (let m = r.int(1, 5); m--;) { const t = T0 + r.uniform(0, 13) * DAY; post(f, n, t, r.pick(chatter)); }
    if (r.random() < .5) { const t = T0 + r.uniform(0, 13) * DAY, it = r.pick(items), pr = r.int(5, 250), wa = wal(); listing(f, n, t, it, pr, wa, r.random() < .8 ? escrow[f] : ''); }
  }
  const n1 = nick(), n2 = nick(), n3 = nick(), key = pg(), w1 = wal(), w2 = wal(), w3 = wal(), tx = tox();
  user('harbor', n1, T0 - 210 * DAY, key, tx, 64); user('cellar', n2, T0 - 95 * DAY, key, '', 22); user('nightdesk', n3, T0 - 12 * DAY, '', tox(), 3);
  const ai = ['LLM API keys, high tier, tested daily', 'AI chat relay, unlimited, pay per month', 'Verified AI provider accounts x20', 'Bulk LLM keys, cloud billed, fresh'];
  for (const [f, n, ws] of [['harbor', n1, [w1, w2]], ['cellar', n2, [w2]], ['nightdesk', n3, [w2, w3]]]) for (let i = 0, m = r.int(4, 6); i < m; i++) {
    const t = T0 + r.uniform(0, 13) * DAY, it = r.pick(ai); listing(f, n, t, it, r.pick([40, 60, 90, 150, 300]), ws[i % ws.length], escrow[f]);
    post(f, n, t + 600, 'Fresh stock, checked every morning 06:00. Kindly read rules , no refund but same day replace .');
  }
  const imp = n1 + r.pick(['_official', '.real']);
  user('nightdesk', imp, T0 - 4 * DAY, pg(), tox(), 0); listing('nightdesk', imp, T0 + 10 * DAY, 'LLM API keys, high tier, tested daily', 15, wal(), '');
  post('nightdesk', n3, T0 + 10.5 * DAY, `${imp} is not me , scammer .`);
  const riv = nick(); user('cellar', riv, T0 - 300 * DAY, pg(), tox(), 41);
  const rw = wal(); for (let i = 0; i < 3; i++) { const t = T0 + r.uniform(0, 13) * DAY; listing('cellar', riv, t, 'AI image credits, resale', r.int(10, 50), rw, escrow.cellar); }
  for (const rows of [P, L]) { rows.sort(by(1)); rows.forEach((x, i) => { x[0] = i + 1; }); }
  table(w, 'users', 'forum handle joined:i pgp_fp contact reputation:i', sorted(U), 'Forum profiles. An empty field means not shown.');
  table(w, 'posts', 'post_id:i ts:i forum handle body', P, 'Thread replies.');
  table(w, 'listings', 'listing_id:i ts:i forum handle item price_usd:i wallet escrow_wallet', L, "Sales posts. wallet is the seller's payment address; escrow_wallet belongs to the forum.");
  w.truth = { personas: [n1, n2, n3], pgp: [key], shared_wallet: [w2], wallets: [w1, w2, w3] };
  w.decoys = { impostor: [imp], rival: [riv], escrow: Object.values(escrow) };
  return w;
}

const make = { llmapi, enclave, social, market }, cache = new Map();
g.buildWorld = (kind, seed) => {
  const k = kind + '|' + seed;
  if (!cache.has(k)) { if (cache.size > 3) cache.clear(); cache.set(k, make[kind](String(seed))); }
  return cache.get(k);
};
}
