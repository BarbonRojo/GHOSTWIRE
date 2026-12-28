"""Fast modes: Signal or Noise, Boss Battles, card review and the daily run."""
import random, time
from . import engine, techniques, ui
from .store import today

# ---------------------------------------------------------------- Signal or Noise
def _alert(r):
    """One generated alert: (lines, verdict, reason). Verdict is s(ignal), n(oise) or i(nvestigate)."""
    n, host = r.randint, "ws-%03d" % r.randint(1, 400)
    ip = "%s.%d" % (r.choice(["192.0.2", "198.51.100", "203.0.113"]), r.randint(2, 254))
    age, many = n(500, 1600), n(900, 9000)
    return r.choice([
        lambda: (["IOC match: %s, feed entry %d days old" % (ip, age), "%d internal hosts contacted it this month" % many, "ASN: large CDN"], "n", "Old indicator, shared infrastructure, seen everywhere."),
        lambda: (["%s: winword.exe started powershell.exe -enc ..." % host, "Outbound to %s, first seen today" % ip, "1 host in the fleet"], "s", "Office spawning encoded PowerShell with a rare destination."),
        lambda: (["%s contacted %s every %d s, jitter 0.1%%" % (host, ip, n(30, 60) * 60), "%d hosts do the same" % many, "Process: signed EDR agent"], "n", "Regular, but it is the whole fleet and a known agent."),
        lambda: (["%s contacted %s every ~%d min, jitter 18%%" % (host, ip, n(6, 14)), "1 host in the fleet, domain registered 9 days ago", "Process: rundll32.exe"], "s", "Rare, young, automated, wrong process."),
        lambda: (["Modbus write to acu-plc%d from hmi-ant1" % n(1, 4), "During a scheduled pass", "Operator logged on"], "n", "The expected host doing its job at the expected time."),
        lambda: (["Modbus write to acu-plc%d from %s" % (n(1, 4), host), "02:%02d local, no maintenance window" % n(10, 59), "Host never wrote before"], "s", "New writer to a controller outside any window."),
        lambda: (["API key active from %d TLS fingerprints at once" % n(30, 90), "%d countries in one hour" % n(8, 22), "Account age %d days" % n(3, 25)], "s", "One key, a crowd of clients: resale."),
        lambda: (["API account sent %d calls with one template" % many, "One IP, one fingerprint, 400-day-old account", "Topic: evaluation"], "n", "High volume, stable identity, benign purpose."),
        lambda: (["API account: %d tool calls in 3 minutes" % n(90, 160), "Topic: coding, runs nightly at 03:00", "Corporate account, %d days old" % n(150, 700)], "n", "Machine tempo, but a build job."),
        lambda: (["API account: %d tool calls in 3 minutes" % n(90, 160), "Topics: recon, credential_access", "Account age %d days" % n(2, 14)], "s", "Machine tempo and offensive topics."),
        lambda: (["%s logged on with svc_backup" % host, "Usual source is srv-backup", "One event, no follow-on activity seen"], "i", "Odd but single. Ask the owner and look at the hour around it."),
        lambda: (["Sinkhole IP %s in proxy log" % ip, "%d hosts called it" % n(2, 4), "No endpoint data for them"], "i", "The server is harmless, the callers are the lead. Go look at them."),
        lambda: (["API key now used from a second country", "Same TLS fingerprint, 11 hours apart", "User is on a corporate plan"], "i", "Could be travel. Check for overlap before acting."),
        lambda: (["%d accounts posted the same slogan in an hour" % n(15, 60), "Account ages: 1 to 9 years", "A match had just ended"], "n", "Old accounts and a shared event: a fan base."),
        lambda: (["%d accounts posted near-identical text in 90 s" % n(15, 60), "All created on the same day", "Client: scheduler/0.9"], "s", "Batch-created, automated and synchronised."),
        lambda: (["New admin account created on srv-%02d" % n(1, 40), "Change ticket exists, approver on leave", "Creator: helpdesk"], "i", "The ticket may be real. Verify with a second person."),
    ])()


def signal(store, r=None):
    r = r or random.Random()
    ui.out()
    ui.box("SIGNAL OR NOISE", ["60 seconds. One key and Enter per alert:", "s = signal, act now     n = noise, close it     i = investigate, not enough yet", "Right +1, wrong -1. Five right in a row doubles your points."])
    ui.ask("Enter to start", allow_back=True)
    end, score, streak, seen, right, prev = time.time() + 60, 0, 0, 0, 0, None
    while time.time() < end:
        lines, v, why = _alert(r)
        while lines[0].split()[0:3] == prev:
            lines, v, why = _alert(r)
        prev = lines[0].split()[0:3]
        ui.out()
        ui.out(ui.style("  %2ds " % max(0, end - time.time()), "yel", "b") + ui.style("score %d%s" % (score, "  x2" if streak >= 5 else ""), "gry"))
        for ln in lines:
            ui.out(ui.style("  │ ", "cyn") + ln)
        a = ui.ask("s/n/i").lower()[:1]
        if time.time() > end:
            ui.say("Time. That last one does not count.", "gry")
            break
        seen += 1
        if a == v:
            streak += 1
            right += 1
            score += 2 if streak > 5 else 1
            ui.out(ui.style("  ✓ ", "grn", "b") + ui.style(why, "gry"))
        else:
            streak, score = 0, max(0, score - 1)
            ui.out(ui.style("  ✗ " + {"s": "Signal", "n": "Noise", "i": "Investigate"}[v] + ". ", "red", "b") + ui.style(why, "gry"))
    best = max(store.d["arcade"], score)
    ui.box("TIME", ["Score %d    Accuracy %d%%    Best %d" % (score, round(100 * right / max(1, seen)), best)], "yel")
    store.d["arcade"] = best
    first = store.d["daily"].get("arcade") != today()
    if score:
        store.d["daily"]["arcade"] = today()
        engine.gain(store, min(60, score * 4) if first else min(10, score), ["hunt", "abuse"], "Signal or Noise")
    if score >= 10:
        engine.unlock(store, "arcade")
    store.save()
    return score


# ---------------------------------------------------------------- questions from the technique tables
def technique_card(r):
    """Endless generated questions from the bundled ATT&CK/ATLAS data."""
    t = techniques.data()["t"]
    live = [k for k, v in t.items() if not v[2] and "." not in k.replace("AML.", "")]
    if r.random() < .25:
        rev = [k for k, v in t.items() if v[2].startswith("R:") and k.startswith("T") and techniques.get(techniques.current(k))[1] == "ok" and techniques.current(k) != k]
        k = r.choice(rev)
        ans = techniques.current(k)
        opts = [ans] + r.sample([x for x in live if x != ans and x[0] == "T"], 3)
        return dict(id="", skill="frameworks", q="%s (%s) was revoked. Which ID replaced it?" % (k, t[k][0]), options=["%s %s" % (o, t[o][0]) for o in opts], answer=0, why="Old reports keep old IDs alive. Check before you publish.")
    k = r.choice(live)
    names = {t[x][0]: x for x in live if x[:2] == k[:2] and t[x][0] != t[k][0]}      # same framework, one ID per name
    opts = [k] + r.sample(sorted(names.values()), 3)
    return dict(id="", skill="frameworks", q="What is %s?" % k, options=[t[o][0] for o in opts], answer=0, why="")


def quick(c, r, seconds=None):
    """Single-shot card. Returns True or False."""
    order = engine.ask_choice(c["q"], c["options"], r)
    while True:
        s = ui.ask()
        p = engine.letters(s, len(order)) if s else None
        if p and len(p) == 1:
            break
        ui.say("Answer with one letter.", "yel")
    ok = order[p[0]] == c["answer"]
    ui.out(ui.style("  ✓ Correct. " if ok else "  ✗ It is: %s. " % c["options"][c["answer"]], "grn" if ok else "red", "b") + ui.style(c.get("why", ""), "gry"))
    return ok


def review(store, limit=12):
    """Spaced repetition: due cards first, weakest box first."""
    r = random.Random()
    from .learn import review_cards
    due = [c for c in review_cards(store) if store.card_due(c["id"])]
    r.shuffle(due)
    due.sort(key=lambda c: (store.d["cards"].get(c["id"]) or [9])[0])
    if not due:
        ui.say("No cards are due. Come back tomorrow, or fight a boss.", "grn")
        return
    ui.say("%d cards due. This round: %d." % (len(due), min(limit, len(due))), "gry")
    n, skills = 0, set()
    try:
        for c in due[:limit]:
            ok = quick(c, r)
            store.card_result(c["id"], ok)
            if ok:
                n += 1
                skills.add(c["skill"])
    finally:                       # leaving early still banks what was answered
        store.save()
        if n:
            engine.gain(store, 5 * n, sorted(skills), "Card review")


# ---------------------------------------------------------------- bosses
BOSSES = [
    dict(id="static", name="THE STATIC", need=0, hp=60, bite=20, skills=["tradecraft"], line="You will never tell me from the noise.",
         art=["  .-~~~-.  ", " ( x   x ) ", "  \\ ~~~ /  ", " ~~|||||~~ "]),
    dict(id="hydra", name="HYDRA-9", need=800, hp=90, bite=20, skills=["sql", "python", "abuse"], line="Ban one of me. I have accounts to spare.",
         art=[" (o) (o) (o) ", "  \\   |   /  ", "   \\__|__/   ", "   /#####\\   "]),
    dict(id="puppet", name="THE PUPPETEER", need=1600, hp=100, bite=25, skills=["io", "darkweb", "writing"], line="Twenty voices. One hand.",
         art=["   __|__   ", "  /  |  \\  ", " o   o   o ", "/|\\ /|\\ /|\\"]),
    dict(id="cartographer", name="THE CARTOGRAPHER", need=2800, hp=120, bite=25, skills=["frameworks", "hunt"], line="I moved the map while you were reading it.",
         art=["  _______  ", " /  N    \\ ", "| W-+-E   |", " \\__S____/ "]),
]


def boss(store, pick=None):
    items = [(b["id"], b["name"], ("DEFEATED" if b["id"] in store.d.get("bosses", {}) else "%d HP" % b["hp"]) if store.d["xp"] >= b["need"] else "locked until %d XP" % b["need"]) for b in BOSSES]
    pick = pick or ui.menu("BOSSES", items)
    b = next(x for x in BOSSES if x["id"] == pick)
    if store.d["xp"] < b["need"]:
        ui.say("Locked. You need %d XP; you have %d." % (b["need"], store.d["xp"]), "yel")
        return
    r = random.Random()
    pool = [c for c in engine.cards() if c["skill"] in b["skills"]]
    r.shuffle(pool)
    hp, me, combo, used = b["hp"], 100, 0, 0
    ui.flash(b["name"], n=4)
    for ln in b["art"]:
        ui.out("        " + ui.style(ln, "red", "b"))
    ui.typed('"%s"' % b["line"], "red")
    while hp > 0 and me > 0:
        c = technique_card(r) if "frameworks" in b["skills"] and r.random() < .5 or used >= len(pool) else pool[used]
        if c["id"]:
            used += 1
        ui.out()
        ui.out("  %-16s %s %3d     YOU %s %3d%s" % (b["name"], ui.bar(hp / b["hp"], 16, "red"), hp, ui.bar(me / 100, 16), me, ui.style("   combo x%d" % combo, "yel") if combo > 1 else ""))
        t0 = time.time()
        ok = quick(c, r)
        fast = time.time() - t0 < 10
        if c["id"]:
            store.card_result(c["id"], ok)
        if ok:
            combo += 1
            hit = 10 + (5 if fast else 0) + min(10, 2 * (combo - 1))
            hp = max(0, hp - hit)
            ui.flash("HIT  -%d%s" % (hit, "  fast" if fast else ""), "grn", 2)
        else:
            combo = 0
            me = max(0, me - b["bite"])
            ui.flash("%s STRIKES  -%d" % (b["name"], b["bite"]), "red", 2)
    store.save()
    ui.out()
    if me <= 0:
        ui.box("OVERRUN", ["%s survives with %d HP. The cards you missed are due again now." % (b["name"], hp)], "red")
        return
    ui.fireworks(5)
    ui.box("DEFEATED", ["%s fades back into the logs. You had %d HP left." % (b["name"], me)], "grn")
    won = store.d.setdefault("bosses", {})
    first = b["id"] not in won
    won[b["id"]] = today()
    engine.gain(store, b["hp"] * 2 if first else 15, b["skills"], b["name"])
    engine.unlock(store, "boss")


# ---------------------------------------------------------------- daily run
def daily_plan(day):
    """Same plan for everyone on the same day: three card questions, two mappings, one query."""
    r = random.Random("daily:" + day)
    ms = {m["id"]: m for m in engine.load()[0] if not m.get("custom")}
    sql = [(m["id"], c["id"]) for m in ms.values() for c in m["challenges"] if c["type"] == "sql"]
    maps = [(m["id"], c["id"]) for m in ms.values() for c in m["challenges"] if c["type"] == "map"]
    return ms, r.sample(engine.cards(), 3), r.choice(maps), r.choice(sql), technique_card(r)


def daily(store):
    day = today()
    if store.d["daily"].get("run") == day:
        ui.say("Today's run is done. Streak: %d. A new one appears at midnight." % store.live_streak(), "grn")
        return
    ms, cs, mp, sq, tc = daily_plan(day)
    ui.box("DAILY RUN  " + day, ["Three cards, two frameworks questions and one query on fresh data.", "Everyone gets the same run today. Finish it to keep your streak."], "yel")
    r, pts = random.Random(), 0
    for c in cs + [tc]:
        ok = quick(c, r)
        pts += 8 if ok else 0
        if c["id"]:
            store.card_result(c["id"], ok)
    from . import worlds
    for mid, cid in (mp, sq):
        m = ms[mid]
        c = next(x for x in m["challenges"] if x["id"] == cid)
        w = worlds.build(m["world"], "daily:" + day) if c["type"] == "sql" else None
        turn = engine.Turn(c)
        if engine.play(c, w, r, turn):
            pts += max(10, turn.xp() // 2)
        ui.say(c.get("why", ""), "cyn")
    store.d["daily"]["run"] = day
    engine.gain(store, 20 + pts, ["sql", "frameworks", "tradecraft"], "Daily run")
    ui.say("Streak: %d day%s." % (store.live_streak(), "" if store.live_streak() == 1 else "s"), "yel", "b")
