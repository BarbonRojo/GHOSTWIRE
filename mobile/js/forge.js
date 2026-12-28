/* Detection Forge for touch: turn features on, move thresholds, and get the same rule as real Python. */
{
const g = globalThis, group = (rows, i) => { const m = new Map(); for (const r of rows) { const k = r[i]; if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
const mean = a => a.reduce((x, y) => x + y, 0) / a.length, sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
const pct = (a, f) => 100 * a.filter(f).length / a.length, count = (rows, i) => { const m = {}; for (const r of rows) m[r[i]] = (m[r[i]] || 0) + 1; return m; };
const col = (w, t) => Object.fromEntries(w.schema[t].map((c, i) => [c[0], i]));
g.FORGE = {
  tempo: { noun: 'sessions', feats: [['calls', 'Calls in the session', 1], ['gap', 'Median seconds between calls', 1], ['tools', 'Calls that use a tool, %'], ['offense', 'Calls on offensive topics, %']],
    py: `OFFENSE = {"recon", "exploit_dev", "credential_access", "lateral_movement"}

def features(tables):
    rows = defaultdict(list)
    for q in tables["requests"]:
        rows[q["session_id"]].append(q)
    for key, qs in rows.items():
        ts = sorted(q["ts_ms"] for q in qs)
        gaps = sorted((b - a) / 1000 for a, b in zip(ts, ts[1:])) or [99999]
        yield key, dict(calls=len(qs), gap=gaps[len(gaps) // 2],
                        tools=100 * sum(q["tool_calls"] > 0 for q in qs) / len(qs),
                        offense=100 * sum(q["topic"] in OFFENSE for q in qs) / len(qs))`,
    run(w) { const c = col(w, 'requests'), off = new Set(['recon', 'exploit_dev', 'credential_access', 'lateral_movement']); return [...group(w.rows.requests, c.session_id)].map(([k, q]) => { const t = q.map(x => x[c.ts_ms]).sort((a, b) => a - b), gp = t.slice(1).map((x, i) => (x - t[i]) / 1000).sort((a, b) => a - b); return [k, { calls: q.length, gap: gp.length ? gp[gp.length >> 1] : 99999, tools: pct(q, x => x[c.tool_calls] > 0), offense: pct(q, x => off.has(x[c.topic])) }]; }); } },
  hydra: { noun: 'accounts', feats: [['pay', 'Accounts sharing its payment fingerprint'], ['client', 'Accounts sharing its TLS fingerprint'], ['ip', 'Accounts sharing its signup address'], ['out', 'Average output tokens', 1], ['extract', 'Reasoning-extraction prompts, %']],
    py: `def features(tables):
    rows, users = defaultdict(list), defaultdict(set)
    for q in tables["requests"]:
        rows[q["account_id"]].append(q)
        users[q["ja4"]].add(q["account_id"])
    pays = Counter(a["payment_fp"] for a in tables["accounts"])
    ips = Counter(a["signup_ip"] for a in tables["accounts"])
    for a in tables["accounts"]:
        qs = rows.get(a["account_id"])
        if qs:
            yield a["account_id"], dict(pay=pays[a["payment_fp"]], ip=ips[a["signup_ip"]],
                                        client=max(len(users[q["ja4"]]) for q in qs),
                                        out=sum(q["out_tok"] for q in qs) / len(qs),
                                        extract=100 * sum(q["topic"] == "reasoning_extraction" for q in qs) / len(qs))`,
    run(w) { const c = col(w, 'requests'), a = col(w, 'accounts'), by = group(w.rows.requests, c.account_id), pays = count(w.rows.accounts, a.payment_fp), ips = count(w.rows.accounts, a.signup_ip), us = {}; for (const q of w.rows.requests) (us[q[c.ja4]] ||= new Set()).add(q[c.account_id]);
      return w.rows.accounts.filter(x => by.has(x[0])).map(x => { const q = by.get(x[0]); return [x[0], { pay: pays[x[a.payment_fp]], ip: ips[x[a.signup_ip]], client: Math.max(...q.map(r => us[r[c.ja4]].size)), out: mean(q.map(r => r[c.out_tok])), extract: pct(q, r => r[c.topic] === 'reasoning_extraction') }]; }); } },
  beacon: { noun: 'destinations', feats: [['flows', 'Connections', 1], ['hosts', 'Internal hosts that contact it'], ['jitter', 'Gap variation, % of the mean', 1], ['size', 'Request size variation, % of the mean', 1]],
    py: `def features(tables):
    rows = defaultdict(list)
    for c in tables["conn"]:
        rows[c["dst"]].append(c)
    for key, cs in rows.items():
        ts = sorted(c["ts"] for c in cs)
        gaps = [b - a for a, b in zip(ts, ts[1:])] or [0]
        sizes = [c["orig_bytes"] for c in cs]
        yield key, dict(flows=len(cs), hosts=len({c["src"] for c in cs}),
                        jitter=100 * pstdev(gaps) / (mean(gaps) or 1), size=100 * pstdev(sizes) / (mean(sizes) or 1))`,
    run(w) { const c = col(w, 'conn'); return [...group(w.rows.conn, c.dst)].map(([k, q]) => { const t = q.map(x => x[c.ts]).sort((a, b) => a - b), gp = t.slice(1).map((x, i) => x - t[i]), s = q.map(x => x[c.orig_bytes]); if (!gp.length) gp.push(0); return [k, { flows: q.length, hosts: new Set(q.map(x => x[c.src])).size, jitter: 100 * sd(gp) / (mean(gp) || 1), size: 100 * sd(s) / (mean(s) || 1) }]; }); } },
  crowd: { noun: 'accounts', feats: [['cohort', 'Accounts created within three hours of it'], ['followers', 'Followers', 1], ['slogan', 'Posts sharing a slogan or hashtag, %'], ['auto', 'Posts sent by a scheduler, %']],
    py: `def features(tables):
    rows = defaultdict(list)
    for p in tables["posts"]:
        rows[p["handle"]].append(p)
    born = [a["created_at"] for a in tables["accounts"]]
    for a in tables["accounts"]:
        ps = rows.get(a["handle"])
        if ps:
            yield a["handle"], dict(cohort=sum(abs(b - a["created_at"]) <= 10800 for b in born), followers=a["followers"],
                                    slogan=100 * sum("#" in p["text"] or p["text"].endswith("!!") for p in ps) / len(ps),
                                    auto=100 * sum(p["client"].startswith("scheduler") for p in ps) / len(ps))`,
    run(w) { const c = col(w, 'posts'), by = group(w.rows.posts, c.handle), born = w.rows.accounts.map(a => a[1]); return w.rows.accounts.filter(a => by.has(a[0])).map(a => { const p = by.get(a[0]); return [a[0], { cohort: born.filter(b => Math.abs(b - a[1]) <= 10800).length, followers: a[2], slogan: pct(p, x => x[c.text].includes('#') || x[c.text].endsWith('!!')), auto: pct(p, x => x[c.client].startsWith('scheduler')) }]; }); } },
  personas: { noun: 'handles', feats: [['linked', 'Handles in its cluster by PGP key or wallet'], ['escrow', 'Handles paid through the same escrow'], ['sales', 'Listings'], ['rep', 'Reputation']],
    py: `def features(tables):
    group = {u["handle"]: u["handle"] for u in tables["users"]}
    def root(h):
        while group[h] != h:
            h = group[h]
        return h
    seen, escrow, sales = {}, defaultdict(set), Counter()
    links = [(u["handle"], u["pgp_fp"]) for u in tables["users"]] + [(l["handle"], l["wallet"]) for l in tables["listings"]]
    for handle, key in links:
        if key:
            group[root(handle)] = root(seen.setdefault(key, handle))
    for l in tables["listings"]:
        sales[l["handle"]] += 1
        if l["escrow_wallet"]:
            escrow[l["escrow_wallet"]].add(l["handle"])
    size = Counter(root(h) for h in group)
    for u in tables["users"]:
        h = u["handle"]
        yield h, dict(linked=size[root(h)], escrow=max([len(s) for s in escrow.values() if h in s] or [0]), sales=sales[h], rep=u["reputation"])`,
    run(w) { const U = w.rows.users, L = w.rows.listings, grp = {}, seen = {}, esc = {}, sales = {}, size = {}; for (const u of U) grp[u[1]] = u[1]; const root = h => { while (grp[h] !== h) h = grp[h]; return h; };
      for (const [h, k] of [...U.map(u => [u[1], u[3]]), ...L.map(l => [l[3], l[6]])]) if (k) grp[root(h)] = root(seen[k] ||= h);
      for (const l of L) { sales[l[3]] = (sales[l[3]] || 0) + 1; if (l[7]) (esc[l[7]] ||= new Set()).add(l[3]); } for (const h in grp) size[root(h)] = (size[root(h)] || 0) + 1;
      return U.map(u => [u[1], { linked: size[root(u[1])], escrow: Math.max(0, ...Object.values(esc).filter(s => s.has(u[1])).map(s => s.size)), sales: sales[u[1]] || 0, rep: u[5] }]); } },
};
const cache = {};
g.forgeFeatures = (job, C, seed) => cache[job + seed] ||= (() => { const w = buildWorld(C.forge[job].world, seed); return { list: FORGE[job].run(w), truth: C.forge[job].truth.flatMap(k => w.truth[k]), decoys: w.decoys }; })();
g.forgeHits = (list, rules) => { const on = Object.entries(rules).filter(r => r[1].on); return on.length ? list.filter(([, f]) => on.every(([k, r]) => r.op === '>=' ? f[k] >= r.v : f[k] <= r.v)).map(x => x[0]) : []; };
g.forgePy = (job, rules, title) => { const on = Object.entries(rules).filter(r => r[1].on); return `"""${title}: detector exported from GHOSTLINE mobile."""\nfrom collections import Counter, defaultdict\nfrom statistics import mean, pstdev\n\n\n${FORGE[job].py}\n\n\ndef detect(tables):\n    return {key for key, f in features(tables)\n            if ${on.map(([k, r]) => `f["${k}"] ${r.op} ${r.v}`).join('\n            and ') || 'False'}}\n`; };
}
