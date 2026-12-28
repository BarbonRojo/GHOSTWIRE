"""Seeded scenario generators.

Each world returns a World: SQL schema, rows, and ground truth. The same (kind, seed) always gives the same
world, so a crew can race on one seed. Every name, address and actor is fictional. IPs come from the
documentation and benchmarking ranges (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24, 198.18.0.0/15) or
RFC 1918, and domains end in .example, .test or .invalid.
"""
import csv, random, sqlite3
from pathlib import Path

DAY = 86400
T0 = 1796083200            # 2026-12-01 00:00:00 UTC


class World:
    def __init__(self, kind, seed):
        self.kind, self.seed = kind, str(seed)
        self.schema, self.rows, self.truth, self.decoys, self.notes = {}, {}, {}, {}, {}

    def table(self, name, cols, rows, note=""):
        self.schema[name], self.rows[name], self.notes[name] = cols, rows, note

    def db(self, path=":memory:"):
        con = sqlite3.connect(str(path))
        for t, cols in self.schema.items():
            con.execute("CREATE TABLE %s (%s)" % (t, ", ".join("%s %s" % c for c in cols)))
            con.executemany("INSERT INTO %s VALUES (%s)" % (t, ",".join("?" * len(cols))), self.rows[t])
        con.commit()
        return con

    def dicts(self, t):
        names = [c[0] for c in self.schema[t]]
        return [dict(zip(names, r)) for r in self.rows[t]]

    def export(self, folder):
        folder = Path(folder)
        folder.mkdir(parents=True, exist_ok=True)
        db = folder / "evidence.db"
        if db.exists():
            db.unlink()
        self.db(db).close()
        for t, cols in self.schema.items():
            with open(folder / (t + ".csv"), "w", newline="", encoding="utf-8") as f:
                w = csv.writer(f)
                w.writerow([c[0] for c in cols])
                w.writerows(self.rows[t])


def _hex(r, n):
    return "".join(r.choice("0123456789abcdef") for _ in range(n))


def _uniq(r, used, make):
    while True:
        v = make()
        if v not in used:
            used.add(v)
            return v


def _shuffled(r, xs):
    xs = list(xs)
    r.shuffle(xs)
    return xs


# =====================================================================================================
def llmapi(seed):
    """Telemetry from a fictional model provider. Five abuse patterns, four benign look-alikes."""
    r = random.Random("llmapi:%s" % seed)
    w = World("llmapi", seed)
    ids, keys, ips = set(), set(), set()
    acct = lambda: _uniq(r, ids, lambda: "acc_" + _hex(r, 6))
    key = lambda: _uniq(r, keys, lambda: "key_" + _hex(r, 6))
    # 198.18.0.0/15 is reserved for benchmarking: plenty of room, and never a real host
    ip = lambda: _uniq(r, ips, lambda: "198.%d.%d.%d" % (r.choice((18, 19)), r.randint(0, 255), r.randint(1, 254)))
    CC = ["US", "US", "US", "GB", "DE", "CA", "FR", "JP", "BR", "IN", "AU", "NL"]
    ISP = ["Metro Broadband", "Civic Fiber", "Northline Telecom", "Harbor Cable", "Atlas Mobile"]
    MAIL = ["gmail.example", "outlook.example", "corp.example", "studio.example", "univ.example"]
    UA = ["sdk-python/1.4", "sdk-typescript/1.9", "web-app/5.2", "sdk-java/3.0", "curl/8.6"]
    TOPIC = ["coding", "writing", "support", "analysis", "translation", "education"]
    A, K, Q = [], [], []
    rid = [0]

    def account(days, cc=None, isp=None, mail=None, pay=None, plan=None, ja4=None, signup=None):
        a = acct()
        s = signup or ip()
        A.append([a, int(T0 - days * DAY + r.randint(0, DAY - 1)), mail or r.choice(MAIL), pay or "pay_" + _hex(r, 8),
                  s, isp or r.choice(ISP), cc or r.choice(CC), plan or r.choice(["free", "pro", "pro", "api", "api"])])
        k = key()
        K.append([k, a, A[-1][1] + r.randint(60, 7200)])
        return dict(a=a, k=k, ip=s, isp=A[-1][5], cc=A[-1][6], ja4=ja4 or "t13d" + _hex(r, 8), ua=r.choice(UA), topic=r.choice(TOPIC))

    def req(p, ts, **o):
        rid[0] += 1
        g = lambda n, d: o[n] if n in o else d
        Q.append([rid[0], int(ts * 1000), p["a"], g("k", p["k"]), g("ip", p["ip"]), g("isp", p["isp"]), g("cc", p["cc"]),
                  g("ua", p["ua"]), g("ja4", p["ja4"]), g("sess", "s_" + _hex(r, 8)), g("tpl", "tpl_" + _hex(r, 8)),
                  g("topic", p["topic"]), g("tin", r.randint(80, 3000)), g("tout", r.randint(50, 1500)),
                  g("tools", 0), g("ref", 1 if r.random() < 0.004 else 0)])

    def human(p, n, days=(0, 14)):
        """Office-hours sessions with minutes between turns."""
        while n > 0:
            t = T0 + r.randint(days[0], days[1] - 1) * DAY + int(max(0, min(86000, r.gauss(15, 3.5) * 3600)))
            s, tpl = "s_" + _hex(r, 8), "tpl_" + _hex(r, 8)
            for _ in range(min(n, r.randint(1, 8))):
                req(p, t, sess=s, tpl=tpl if r.random() < .5 else "tpl_" + _hex(r, 8), tools=1 if r.random() < .15 else 0)
                t += r.uniform(15, 400)
                n -= 1

    people = [account(r.randint(5, 500)) for _ in range(170)]
    for p in people:
        human(p, r.randint(8, 60))

    # --- decoy 1: university NAT. Many accounts, one address, one ISP.
    nat = ip()
    uni = [account(r.randint(20, 90), cc="US", isp="State University", mail="univ.example", signup=nat, plan="pro") for _ in range(14)]
    for p in uni:
        human(p, r.randint(10, 35))
    # --- decoy 2: honest bulk evaluator. Huge volume, one template, one stable identity.
    ev = account(400, cc="US", isp="Cloudfield Hosting", mail="corp.example", plan="api")
    tpl = "tpl_" + _hex(r, 8)
    for i in range(1500):
        req(ev, T0 + 2 * DAY + i * 40 + r.uniform(0, 9), tpl=tpl, topic="evaluation", sess="s_eval%03d" % (i // 100), tout=r.randint(5, 60), tin=r.randint(900, 1400))
    # --- decoy 3: coding agent in CI. Machine tempo, benign topic.
    ci = account(210, cc="DE", isp="Cloudfield Hosting", mail="corp.example", plan="api")
    for j in range(8):
        t = T0 + (j + 2) * DAY + 3 * 3600
        for i in range(60):
            req(ci, t, sess="s_ci%04d" % j, topic="coding", tools=1, tout=r.randint(80, 700))
            t += r.uniform(.5, 2.5)
    # --- decoy 4: road warrior. One key, several countries, but slow and sequential.
    rw = account(300, cc="GB", mail="corp.example", plan="pro")
    for d, c in enumerate(["GB", "GB", "FR", "FR", "DE", "JP", "JP", "AU", "AU", "GB"]):
        x = ip()
        for i in range(6):
            req(rw, T0 + (d + 1) * DAY + 9 * 3600 + i * 900, ip=x, cc=c, isp="Hotel WiFi", topic="writing")

    # --- decoy 5: authorised penetration tester. Scary topics, human pace, long history.
    pt = account(320, cc="US", mail="corp.example", plan="pro")
    pt["topic"] = "exploit_dev"
    human(pt, 70)
    # --- decoy 6: ordinary people who happen to use private mail or a cheap VPS.
    for m, i in (("proton.example", "BulletVPS"), ("mailbox-temp.example", "Atlas Mobile"), ("mailbox-temp.example", "ResiProxy Mesh"), ("proton.example", "Civic Fiber")):
        human(account(r.randint(3, 200), mail=m, isp=i), r.randint(10, 30))

    for _ in range(r.randint(4, 11)):          # registered, never used
        account(r.randint(1, 60))

    # === threat 1: reseller. One key, a crowd of end users behind it at the same time.
    rs = account(26, cc="NL", isp="BulletVPS", mail="proton.example", plan="api")
    ends = [(ip(), r.choice(CC + ["VN", "ID", "TR", "UA"]), r.choice(UA + ["OpenCat/2", "chatbox/1.1", "relay-client/0.3"]), "t13d" + _hex(r, 8)) for _ in range(58)]
    for i in range(1300):
        e = r.choice(ends)
        req(rs, T0 + r.uniform(1, 13) * DAY, ip=e[0], cc=e[1], ua=e[2], ja4=e[3], isp=r.choice(ISP), topic=r.choice(TOPIC))
    # === threat 2: stolen key. A good customer whose key turns on them.
    sk = r.choice([p for p in people if p["cc"] in ("US", "GB", "CA", "DE")])
    thief_ip, t_isp, t0 = ip(), "BulletVPS", T0 + r.uniform(7, 9) * DAY
    for i in range(240):
        req(sk, t0 + i * r.uniform(60, 240), ip=thief_ip, isp=t_isp, cc="MD", ja4="t13d" + "beef" + _hex(random.Random(seed), 4), ua="python-requests/2.31",
            topic="exploit_dev" if r.random() < .7 else "recon", ref=1 if r.random() < .35 else 0)
    # === threat 3: hydra. Pool 1 is banned, pool 2 takes the same traffic within hours. Distillation prompts.
    tpls = ["tpl_" + _hex(r, 8) for _ in range(3)]
    ja4, pays = "t13d" + _hex(r, 8), ["pay_" + _hex(r, 8) for _ in range(4)]
    ban = 6 * DAY + r.randint(6, 18) * 3600
    pools = []
    for n, size in ((1, r.randint(16, 20)), (2, r.randint(12, 15))):
        pool = [account(r.uniform(3, 9), cc=r.choice(["US", "SG", "US"]), isp="ResiProxy Mesh", mail="mailbox-temp.example", pay=r.choice(pays), plan="api", ja4=ja4) for _ in range(size)]
        pools.append(pool)
        a, b = (0, ban) if n == 1 else (ban + r.randint(1, 4) * 3600, 13 * DAY)
        for p in pool:
            for i in range(r.randint(70, 100)):
                req(p, T0 + r.uniform(a, b), ip=ip() if i % 9 == 0 else p["ip"], tpl=r.choice(tpls), topic="reasoning_extraction" if r.random() < .8 else "coding",
                    tin=r.randint(180, 420), tout=r.randint(2800, 7900), ref=1 if r.random() < .06 else 0)
    # === threat 4: agentic intrusion. Tool calls at machine tempo against someone else's network.
    ag = account(11, cc="RO", isp="BulletVPS", mail="proton.example", plan="api")
    agent_sessions = []
    for j in range(5):
        t, s = T0 + r.uniform(3, 12) * DAY, "s_" + _hex(r, 8)
        agent_sessions.append(s)
        for i in range(r.randint(110, 170)):
            req(ag, t, sess=s, tools=1, topic=r.choice(["recon", "exploit_dev", "credential_access", "lateral_movement"]), tout=r.randint(40, 500), ref=1 if r.random() < .08 else 0)
            t += r.uniform(.3, 2.2)

    Q.sort(key=lambda x: x[1])
    for i, q in enumerate(Q, 1):
        q[0] = i
    bans = [[p["a"], int(T0 + ban + r.randint(0, 900)), "automated: extraction classifier"] for p in pools[0]]
    w.table("accounts", [("account_id", "TEXT"), ("created_at", "INTEGER"), ("email_domain", "TEXT"), ("payment_fp", "TEXT"), ("signup_ip", "TEXT"),
                         ("signup_isp", "TEXT"), ("country", "TEXT"), ("plan", "TEXT")], sorted(A), "One row per customer account. created_at is epoch seconds.")
    w.table("api_keys", [("key_id", "TEXT"), ("account_id", "TEXT"), ("created_at", "INTEGER")], sorted(K), "Keys issued to accounts.")
    w.table("requests", [("req_id", "INTEGER"), ("ts_ms", "INTEGER"), ("account_id", "TEXT"), ("key_id", "TEXT"), ("ip", "TEXT"), ("isp", "TEXT"), ("country", "TEXT"),
                         ("user_agent", "TEXT"), ("ja4", "TEXT"), ("session_id", "TEXT"), ("prompt_tpl", "TEXT"), ("topic", "TEXT"), ("in_tok", "INTEGER"),
                         ("out_tok", "INTEGER"), ("tool_calls", "INTEGER"), ("refused", "INTEGER")], Q,
            "One row per model call. ts_ms is epoch MILLIseconds. prompt_tpl is a hash of the prompt with variables removed. topic is a classifier label.")
    w.table("bans", [("account_id", "TEXT"), ("banned_at", "INTEGER"), ("reason", "TEXT")], sorted(bans), "Accounts already actioned.")
    w.truth = dict(reseller=[rs["a"]], stolen=[sk["a"]], hydra1=[p["a"] for p in pools[0]], hydra2=[p["a"] for p in pools[1]], agent=[ag["a"]],
                   agent_sessions=agent_sessions, thief_ip=[thief_ip], templates=tpls, ja4=[ja4], payments=sorted({a[3] for a in A if a[0] in {p["a"] for q in pools for p in q}}))
    w.decoys = dict(university=[p["a"] for p in uni], evaluator=[ev["a"]], ci_agent=[ci["a"]], traveller=[rw["a"]], pentester=[pt["a"]],
                    ci_sessions=["s_ci%04d" % j for j in range(8)])
    return w


# =====================================================================================================
def enclave(seed):
    """A fictional satellite ground-station network: IT hosts, an antenna controller, and a patient intruder."""
    r = random.Random("enclave:%s" % seed)
    w = World("enclave", seed)
    net = "10.%d.%d." % (r.randint(20, 90), r.randint(1, 250))
    n = _shuffled(r, range(20, 200))
    names = ["ws-ops1", "ws-ops2", "ws-ops3", "ws-eng1", "ws-eng2", "ws-ir", "srv-file", "srv-hist", "srv-dc", "hmi-ant1", "acu-plc1", "acu-plc2", "srv-patch"]
    H = {h: net + str(n[i]) for i, h in enumerate(names)}
    gw = net + "1"
    role = {"ws": "workstation", "srv": "server", "hmi": "operator interface", "acu": "antenna controller"}
    conn, dns, mb, au = [], [], [], []
    ext = lambda: "%s.%d" % (r.choice(["192.0.2", "198.51.100", "203.0.113"]), r.randint(2, 254))
    hosts = [h for h in names if h[:3] in ("ws-", "srv")]
    benign = {d: ext() for d in ["mail.corp.example", "updates.vendor.example", "cdn.news.example", "docs.partner.example", "weather.met.example", "time.ntp.example", "telemetry.edr.example"]}
    c = lambda t, s, d, p, proto, svc, dur, ob, rb: conn.append([0, round(t, 3), s, d, p, proto, svc, round(dur, 2), int(ob), int(rb)])
    for d in range(5):
        for h in hosts:
            for _ in range(r.randint(30, 60)):
                t = T0 + d * DAY + max(0, min(86399, r.gauss(14, 3) * 3600))
                q = r.choice(["mail.corp.example", "cdn.news.example", "docs.partner.example", "weather.met.example"])
                dns.append([round(t, 3), H[h], q, "A", benign[q]])
                c(t + .05, H[h], benign[q], 443, "tcp", "ssl", r.expovariate(1 / 20), r.lognormvariate(7.5, 1), r.lognormvariate(9.5, 1.3))
    span = 5 * DAY
    # decoys: EDR check-in and NTP are more regular than the implant
    for h in hosts:
        t = T0 + r.uniform(0, 300)
        while t < T0 + span:
            c(t, H[h], benign["telemetry.edr.example"], 443, "tcp", "ssl", .4, 610, 240)
            t += 1800 + r.uniform(-1, 1)
    for h in names:
        t = T0 + r.uniform(0, 1024)
        while t < T0 + span:
            c(t, H[h], benign["time.ntp.example"], 123, "udp", "ntp", .02, 48, 48)
            t += 4096
    # threat: beacon with jitter from an engineering workstation
    vic = r.choice(["ws-eng1", "ws-eng2"])
    c2d, c2 = r.choice(["cdn-metrics", "static-assets", "fontcache", "sync-edge"]) + "-%s.example" % _hex(r, 4), ext()
    while c2 in benign.values():
        c2 = ext()
    period, t = r.choice([420, 540, 660]), T0 + r.uniform(.4, .9) * DAY
    start = t
    k = 0
    while t < T0 + span:
        if k % 12 == 0:
            dns.append([round(t - .1, 3), H[vic], c2d, "A", c2])
        c(t, H[vic], c2, 443, "tcp", "ssl", r.uniform(.3, .9), r.randint(280, 330), r.randint(150, 190))
        t += period * r.uniform(.82, 1.18)
        k += 1
    # threat: DNS tunnel exfil from the historian; decoy: long but few CDN labels
    tun = "ns-%s.invalid" % _hex(r, 5)
    t = T0 + 3.2 * DAY
    for _ in range(620):
        dns.append([round(t, 3), H["srv-hist"], _hex(r, 44) + "." + tun, "TXT", ""])
        t += r.uniform(1, 25)
    for _ in range(90):
        dns.append([round(T0 + r.uniform(0, 5) * DAY, 3), H[r.choice(hosts)], "a%s.edge.cdn.news.example" % _hex(r, 24), "A", benign["cdn.news.example"]])
    # modbus: HMI polls and slews; the engineering host is allowed to write in its window; rogue writes come from ws-ir
    rogue = "ws-ir"
    t = T0
    while t < T0 + span:
        for p in ("acu-plc1", "acu-plc2"):
            mb.append([round(t, 3), H["hmi-ant1"], H[p], 3, "read_holding_registers", 100, None])
        t += 120
    for d in range(5):
        for _ in range(r.randint(8, 14)):
            mb.append([round(T0 + d * DAY + r.uniform(8, 20) * 3600, 3), H["hmi-ant1"], H[r.choice(["acu-plc1", "acu-plc2"])], 6, "write_single_register", r.choice([101, 102]), r.randint(0, 359)])
    for _ in range(9):
        mb.append([round(T0 + 2 * DAY + r.uniform(13, 14) * 3600, 3), H["ws-eng1"], H["acu-plc2"], 6, "write_single_register", 110, r.randint(1, 9)])
    t = T0 + 4 * DAY + r.uniform(1, 3) * 3600
    for _ in range(140):
        mb.append([round(t, 3), H[rogue], H["acu-plc1"], r.choice([5, 6]), "write", r.choice([101, 102, 17]), r.randint(0, 359)])
        t += r.expovariate(1 / 40)
    # auth: service account walks from the victim to the historian to the IR box to the PLC
    acct = "svc_" + r.choice(["backup", "antcal", "sync"])
    for d in range(5):
        for h in ["ws-ops1", "ws-ops2", "ws-ops3", "ws-eng1", "ws-eng2"]:
            for _ in range(r.randint(2, 5)):
                au.append([round(T0 + d * DAY + r.gauss(13, 2.5) * 3600, 3), H[h], H[r.choice(["srv-file", "srv-dc", "srv-patch"])], h.replace("ws-", ""), "kerberos", "success" if r.random() < .96 else "failure"])
        au.append([round(T0 + d * DAY + 2 * 3600, 3), H["srv-patch"], H["srv-file"], acct, "ssh-key", "success"])
    for i, (s, dst) in enumerate([(vic, "srv-hist"), ("srv-hist", "srv-file"), ("srv-hist", rogue), (rogue, "acu-plc1")]):
        tt = T0 + (2.6 + i * .42) * DAY + r.uniform(0, 3000)
        if i == 0:
            for _ in range(7):
                au.append([round(tt - r.uniform(60, 900), 3), H[s], H[dst], acct, "password", "failure"])
        au.append([round(tt, 3), H[s], H[dst], acct, "ssh-key", "success"])
    conn.sort(key=lambda x: x[1])
    for i, x in enumerate(conn, 1):
        x[0] = i
    w.table("hosts", [("ip", "TEXT"), ("name", "TEXT"), ("role", "TEXT")], [[H[h], h, role[h.split("-")[0]]] for h in names] + [[gw, "gw", "router"]], "Asset inventory.")
    w.table("conn", [("uid", "INTEGER"), ("ts", "REAL"), ("src", "TEXT"), ("dst", "TEXT"), ("dport", "INTEGER"), ("proto", "TEXT"), ("service", "TEXT"), ("duration", "REAL"),
                     ("orig_bytes", "INTEGER"), ("resp_bytes", "INTEGER")], conn, "Zeek-style flow records. ts is epoch seconds.")
    w.table("dns", [("ts", "REAL"), ("src", "TEXT"), ("query", "TEXT"), ("qtype", "TEXT"), ("answer", "TEXT")], sorted(dns), "DNS queries.")
    w.table("modbus", [("ts", "REAL"), ("src", "TEXT"), ("dst", "TEXT"), ("func", "INTEGER"), ("func_name", "TEXT"), ("register", "INTEGER"), ("value", "INTEGER")],
            sorted(mb, key=lambda x: x[0]), "Modbus/TCP commands to antenna controllers. Function 3 reads; 5 and 6 write.")
    w.table("auth", [("ts", "REAL"), ("src", "TEXT"), ("dst", "TEXT"), ("user", "TEXT"), ("method", "TEXT"), ("result", "TEXT")], sorted(au), "Logons between internal hosts.")
    w.truth = dict(victim=[H[vic]], c2_ip=[c2], c2_domain=[c2d], tunnel=[tun], tunnel_src=[H["srv-hist"]], rogue_writer=[H[rogue]], account=[acct], period=[period], start=[int(start)])
    w.decoys = dict(edr=[benign["telemetry.edr.example"]], ntp=[benign["time.ntp.example"]], maintenance=[H["ws-eng1"]] if vic != "ws-eng1" else [], hmi=[H["hmi-ant1"]], cdn=["cdn.news.example"])
    return w


# =====================================================================================================
def social(seed):
    """A small social network with one coordinated network hiding beside a real fandom and an honest bot."""
    r = random.Random("social:%s" % seed)
    w = World("social", seed)
    A, P, used = [], [], set()
    first = "ana ben cora dev eli fay gus hana ivan june kai lena milo nora omar pia quin rosa sam tess uma vic wes xena yuri zoe".split()
    noun = "reads bakes hikes codes paints runs sails knits films gardens cycles sings".split()
    h = lambda: _uniq(r, used, lambda: "@%s_%s%d" % (r.choice(first), r.choice(noun), r.randint(1, 999)))
    bots = lambda: _uniq(r, used, lambda: "@%s%s%05d" % (r.choice(first), r.choice(first), r.randint(10000, 99999)))
    pid = [0]

    def post(a, t, text, url="", client="app"):
        pid[0] += 1
        P.append([0, int(t), a, text, url, client])

    chat = ["Coffee first, inbox later.", "Anyone else watching the match tonight?", "New sourdough attempt. It is flat again.", "Trail was muddy but worth it.",
            "Bus is late. Again.", "Finished the book club pick early.", "Looking for a good dentist in Port Mirel.", "My cat has opinions about the vacuum.",
            "Rain until Thursday, apparently.", "Three meetings that could have been one note."]
    real = []
    for _ in range(150):
        a = h()
        real.append(a)
        A.append([a, int(T0 - r.uniform(60, 2500) * DAY), r.randint(20, 900), r.randint(20, 1400), "app"])
        for _ in range(r.randint(3, 16)):
            t = T0 + r.randint(0, 9) * DAY + max(0, min(86399, r.gauss(16, 4) * 3600))
            post(a, t, r.choice(chat) if r.random() < .85 else "The harbor tunnel vote is next week. Still reading both sides.")
    # decoy: fan community. Same slogan, same hour, but old accounts with their own lives.
    fans = r.sample(real, 24)
    for d in (2, 5, 8):
        for a in fans:
            if r.random() < .8:
                post(a, T0 + d * DAY + 20 * 3600 + r.uniform(0, 2400), r.choice(["GO TIDEBREAKERS!!", "Go Tidebreakers! #tidebreakers", "tidebreakers all night #tidebreakers"]))
    # decoy: declared news bot
    A.append(["@portmirel_newswire_bot", int(T0 - 900 * DAY), 12000, 3, "newswire-api"])
    for i in range(120):
        post("@portmirel_newswire_bot", T0 + i * 7200, "Headline %d: Port Mirel council agenda update." % i, "https://newswire.example/%d" % i, "newswire-api")
    # threat: the network
    net = [bots() for _ in range(r.randint(20, 28))]
    base = T0 - r.uniform(20, 35) * DAY
    for a in net:
        A.append([a, int(base + r.uniform(0, 3) * 3600), r.randint(0, 25), r.randint(300, 900), "app"])
    sites = ["https://mirel-truth.example", "https://harbor-herald.example"]
    A1 = ["Port Mirel families", "Local taxpayers", "Our dock workers", "People I trust"]
    B1 = ["deserve the truth about", "are being lied to about", "never agreed to", "will pay for"]
    C1 = ["the harbor tunnel.", "the tunnel deal.", "the harbor tunnel contract."]
    D1 = ["Read this before you vote.", "Share before it is deleted.", "Why is nobody covering this?"]
    waves = []
    for d in range(1, 10):
        for hr in r.sample([1, 2, 3, 7, 8, 9], 3):
            t = T0 + d * DAY + hr * 3600 + r.uniform(0, 900)
            waves.append(int(t))
            line = "%s %s %s %s" % (r.choice(A1), r.choice(B1), r.choice(C1), r.choice(D1))
            for a in net:
                if r.random() < .55:
                    txt = line if r.random() < .5 else line.replace(".", "!") if r.random() < .5 else line + " #OpenTheBooks"
                    post(a, t + r.uniform(0, 150), txt, r.choice(sites) + "/" + _hex(random.Random("%s%d" % (seed, d)), 6), "scheduler/0.9")
    for a in net:
        for _ in range(r.randint(1, 3)):
            post(a, T0 + r.uniform(0, 9) * DAY, r.choice(chat))
    # near miss: a real user who shared one of their links once
    sharer = r.choice([a for a in real if a not in fans])
    post(sharer, T0 + 4 * DAY + 12 * 3600, "Is this true? Seems thin on sources.", sites[0] + "/share", "app")
    P.sort(key=lambda x: x[1])
    for i, x in enumerate(P, 1):
        x[0] = i
    w.table("accounts", [("handle", "TEXT"), ("created_at", "INTEGER"), ("followers", "INTEGER"), ("following", "INTEGER"), ("signup_client", "TEXT")], sorted(A), "One row per account. Epoch seconds.")
    w.table("posts", [("post_id", "INTEGER"), ("ts", "INTEGER"), ("handle", "TEXT"), ("text", "TEXT"), ("url", "TEXT"), ("client", "TEXT")], P, "Public posts over ten days.")
    w.truth = dict(network=net, sites=["mirel-truth.example", "harbor-herald.example"], waves=waves)
    w.decoys = dict(fans=fans, newsbot=["@portmirel_newswire_bot"], sharer=[sharer])
    return w


# =====================================================================================================
def market(seed):
    """Three fictional underground forums trading stolen AI access. One seller, several names, one impostor."""
    r = random.Random("market:%s" % seed)
    w = World("market", seed)
    used, U, P, L = set(), [], [], []
    adj, nn = "grey null cold rust salt void pale iron zero dusk".split(), "heron vector monk fox ledger otter prism wasp kite anvil".split()
    nick = lambda: _uniq(r, used, lambda: r.choice(adj) + r.choice(["", "_", "."]) + r.choice(nn) + r.choice(["", str(r.randint(2, 99))]))
    F = ["harbor", "cellar", "nightdesk"]
    wal, pg, tox = (lambda: "bc1q" + _hex(r, 18) + "zz"), (lambda: _hex(r, 16).upper()), (lambda: _hex(r, 24).upper())
    pid = [0]

    def user(f, n, joined, pgp, contact, rep):
        U.append([f, n, int(joined), pgp, contact, rep])

    def post(f, n, t, body):
        pid[0] += 1
        P.append([0, int(t), f, n, body])

    def listing(f, n, t, item, price, wallet, escrow):
        L.append([0, int(t), f, n, item, price, wallet, escrow])

    escrow = {f: wal() for f in F}
    items = ["VPN lifetime accounts", "Streaming combo list", "RDP access, small business", "Residential proxy traffic, 50 GB", "Aged mail accounts x100", "SMS verification credits"]
    chatter = ["Vouch, fast delivery.", "Is escrow down again?", "Price check please.", "Mods, close this thread.", "Need a reseller for EU traffic.", "Got burned last week, use escrow."]
    for f in F:
        for _ in range(26):
            n, jt = nick(), T0 - r.uniform(30, 900) * DAY
            user(f, n, jt, pg() if r.random() < .5 else "", tox() if r.random() < .5 else "", r.randint(0, 80))
            for _ in range(r.randint(1, 5)):
                post(f, n, T0 + r.uniform(0, 13) * DAY, r.choice(chatter))
            if r.random() < .5:
                listing(f, n, T0 + r.uniform(0, 13) * DAY, r.choice(items), r.randint(5, 250), wal(), escrow[f] if r.random() < .8 else "")
    # threat: one operator, three names. Links: PGP across A-B, wallet across B-C, plus a writing habit.
    n1, n2, n3 = nick(), nick(), nick()
    key, w1, w2, w3, tx = pg(), wal(), wal(), wal(), tox()
    user("harbor", n1, T0 - 210 * DAY, key, tx, 64)
    user("cellar", n2, T0 - 95 * DAY, key, "", 22)
    user("nightdesk", n3, T0 - 12 * DAY, "", tox(), 3)
    tick = ["kindly", "same day replace"]
    ai = ["LLM API keys, high tier, tested daily", "AI chat relay, unlimited, pay per month", "Verified AI provider accounts x20", "Bulk LLM keys, cloud billed, fresh"]
    for f, n, ws in (("harbor", n1, [w1, w2]), ("cellar", n2, [w2]), ("nightdesk", n3, [w2, w3])):
        for i in range(r.randint(4, 6)):
            t = T0 + r.uniform(0, 13) * DAY
            listing(f, n, t, r.choice(ai), r.choice([40, 60, 90, 150, 300]), ws[i % len(ws)], escrow[f])
            post(f, n, t + 600, "Fresh stock, checked every morning 06:00. %s read rules , no refund but %s ." % (tick[0].capitalize(), tick[1]))
    # decoy: impostor copies the best-known name on another forum. Different key, different wallet.
    imp = n1 + r.choice(["_official", ".real"])
    user("nightdesk", imp, T0 - 4 * DAY, pg(), tox(), 0)
    listing("nightdesk", imp, T0 + 10 * DAY, "LLM API keys, high tier, tested daily", 15, wal(), "")
    post("nightdesk", n3, T0 + 10.5 * DAY, "%s is not me , scammer ." % imp)
    # decoy: a rival AI-access seller with no links
    riv = nick()
    user("cellar", riv, T0 - 300 * DAY, pg(), tox(), 41)
    rw = wal()
    for _ in range(3):
        listing("cellar", riv, T0 + r.uniform(0, 13) * DAY, "AI image credits, resale", r.randint(10, 50), rw, escrow["cellar"])
    P.sort(key=lambda x: x[1])
    L.sort(key=lambda x: x[1])
    for rows in (P, L):
        for i, x in enumerate(rows, 1):
            x[0] = i
    w.table("users", [("forum", "TEXT"), ("handle", "TEXT"), ("joined", "INTEGER"), ("pgp_fp", "TEXT"), ("contact", "TEXT"), ("reputation", "INTEGER")], sorted(U), "Forum profiles. An empty field means not shown.")
    w.table("posts", [("post_id", "INTEGER"), ("ts", "INTEGER"), ("forum", "TEXT"), ("handle", "TEXT"), ("body", "TEXT")], P, "Thread replies.")
    w.table("listings", [("listing_id", "INTEGER"), ("ts", "INTEGER"), ("forum", "TEXT"), ("handle", "TEXT"), ("item", "TEXT"), ("price_usd", "INTEGER"), ("wallet", "TEXT"), ("escrow_wallet", "TEXT")], L,
            "Sales posts. wallet is the seller's payment address; escrow_wallet belongs to the forum.")
    w.truth = dict(personas=[n1, n2, n3], pgp=[key], shared_wallet=[w2], wallets=[w1, w2, w3])
    w.decoys = dict(impostor=[imp], rival=[riv], escrow=list(escrow.values()))
    return w


WORLDS = dict(llmapi=llmapi, enclave=enclave, social=social, market=market)
_cache = {}


def build(kind, seed):
    k = (kind, str(seed))
    if k not in _cache:
        if len(_cache) > 6:
            _cache.clear()
        _cache[k] = WORLDS[kind](seed)
    return _cache[k]
