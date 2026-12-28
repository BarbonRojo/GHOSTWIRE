"""The Academy: short lessons, practice and a quiz for each skill. Content comes from the app's own lessons (mobile/export_lessons.js)."""
import json, math, pkgutil, random
from . import engine, sqlops, techniques, ui, worlds
from .store import today

PASS = 75
_D = None


def data():
    global _D
    if _D is None:
        _D = json.loads(pkgutil.get_data("ghostline", "data/academy.json").decode("utf-8"))
        for c in _D["courses"]:
            for t in [s for l in c["lessons"] for s in l["steps"]] + c["practice"]:
                if "q" in t and "type" not in t:       # a plain check: the first option is right
                    t["type"] = "choice"
                    t.setdefault("answer", 0)
    return _D


def courses():
    return data()["courses"]


def questions(cid=None):
    """Quiz rows as cards. The ids match the app, so review progress carries over."""
    return [dict(id="q:%s:%d" % (c["id"], i), skill=c["skill"][0], q=r[0], options=r[1:5], answer=0, why=r[5]) for c in courses() if cid in (None, c["id"]) for i, r in enumerate(c["quiz"])]


def review_cards(store):
    """Everything card review may ask: a quiz question joins once it has been met."""
    return engine.cards() + [q for q in questions() if q["id"] in store.d["cards"]]


def find_lesson(lid):
    return next(((c, i) for c in courses() for i, l in enumerate(c["lessons"]) if l["id"] == lid), (None, 0))


def part(store, c):
    L = store.d["learn"]
    read = sum(l["id"] in L["lesson"] for l in c["lessons"])
    prac = sum("%s:%d" % (c["id"], i) in L["prac"] for i in range(len(c["practice"])))
    best = L["quiz"].get(c["id"], 0)
    return dict(read=read, prac=prac, best=best, passed=best >= PASS, n=read + prac + (best >= PASS), of=len(c["lessons"]) + len(c["practice"]) + 1)


def next_lesson(store):
    for c in courses():
        if not part(store, c)["passed"]:
            for l in c["lessons"]:
                if l["id"] not in store.d["learn"]["lesson"]:
                    return c, l


# ---------------------------------------------------------------- small models to play with inside a lesson
def dots(seed):
    """60 accounts by score, 14 of them hostile. Same numbers as the app."""
    r = random.Random("tune:%s" % seed)
    out = []
    for i in range(60):
        bad = i < 14
        bell = (r.random() + r.random() + r.random() + r.random() - 2) / 2
        out.append((bad, min(.98, max(.02, (.7 if bad else .36) + bell * (.5 if bad else .62))), .12 + .76 * r.random()))
    return out


def judge(pts, at):
    hit = [p for p in pts if p[1] >= at]
    tp, bad = sum(p[0] for p in hit), sum(p[0] for p in pts)
    return dict(p=tp / len(hit) if hit else 0, r=tp / bad, wrong=len(hit) - tp, missed=bad - tp)


def plot(pts, at):
    w, h = min(70, ui.width() - 6), 8
    g = [[" "] * w for _ in range(h)]
    for bad, x, y in sorted(pts):            # hostile dots last, so they are never hidden
        g[int(y * h)][min(w - 1, int(x * w))] = "●" if bad else "○"
    cut = min(w - 1, max(0, math.ceil(at * w)))
    for row in g:
        ui.out("  " + "".join((ui.style("│", "wht", "b") if i == cut and ch == " " else "") or (ui.style(ch, "red" if ch == "●" else "grn") if ch != " " else ui.style("·", "gry") if i > cut else " ") for i, ch in enumerate(row)))
    ui.out("  " + ui.style("0".ljust(w - 3) + "100", "gry"))
    j = judge(pts, at)
    ui.out(("  threshold %d   precision %s %3d%%   recall %s %3d%%" if ui.width() >= 76 else "  threshold %d\n  precision %s %3d%%\n  recall    %s %3d%%") % (round(at * 100), ui.bar(j["p"], 12), int(j["p"] * 100 + 1e-9), ui.bar(j["r"], 12, "cyn"), int(j["r"] * 100 + 1e-9)))
    ui.say("%d wrongly flagged, %d missed." % (j["wrong"], j["missed"]), "gry")


def number(s, lo, hi):
    try:
        return min(hi, max(lo, float(s.strip("% "))))
    except ValueError:
        return None


def explore(prompt, draw, start, lo, hi):
    """Draw, then let the player try other values until they press Enter."""
    draw(start)
    while True:
        s = ui.ask(prompt)
        if not s:
            return
        v = number(s, lo, hi)
        if v is None or v != v:
            ui.say("Type a number from %g to %g, or Enter to go on." % (lo, hi), "yel")
        else:
            draw(v)


def choose(names, draw, start=0):
    draw(start)
    while True:
        s = ui.ask("  ".join("%d %s" % x for x in enumerate(names, 1)) + "   Enter goes on")
        if not s:
            return
        if s.isdigit() and 0 < int(s) <= len(names):
            draw(int(s) - 1)
        else:
            ui.say("Pick 1-%d." % len(names), "yel")


def w_group():
    rows = [("ana", "coding"), ("bo", "recon"), ("ana", "writing"), ("bo", "recon"), ("cy", "coding"), ("bo", "coding"), ("ana", "coding"), ("bo", "recon")]

    def draw(i):
        ui.out()
        if not i:
            for r in rows:
                ui.out("  %-6s %s" % r)
        else:
            for k in dict.fromkeys(r[i - 1] for r in rows):
                g = [r for r in rows if r[i - 1] == k]
                ui.out("  %s %s  %s" % (ui.style(k.ljust(8), "cyn", "b"), ui.style("COUNT(*) = %d" % len(g), "yel"), ui.style("   ".join("%s, %s" % r for r in g), "gry")))
        col = ("account", "topic")[i - 1]
        ui.out()
        sqlops.show("SELECT %s, COUNT(*) FROM requests GROUP BY %s" % (col, col) if i else "SELECT account, topic FROM requests")
    choose(["raw rows", "by account", "by topic"], draw)


def w_keys():
    S = [("One client, moving between countries. It is never in two places at once.", [(0, 4, "DE", 1), (5, 9, "FR", 1), (10, 14, "JP", 1), (15, 19, "US", 1)]),
         ("The owner carries on as normal. A second client starts and overlaps with them.", [(0, 19, "CA", 1), (11, 19, "RO", 2)]),
         ("Many clients at the same time, in many places. This key serves a crowd.",
          [(a, b, c, i) for i, (a, b, c) in enumerate([(0, 9, "BR"), (3, 15, "IN"), (1, 19, "US"), (6, 17, "VN"), (2, 12, "PL"), (8, 19, "NG"), (4, 14, "ID"), (5, 19, "MX"), (0, 7, "TR")], 1)])]

    def draw(i):
        ui.out()
        for a, b, c, k in S[i][1]:
            ui.out("  %s  " % ui.style("client %d" % k, "gry") + " " * (2 * a) + ui.style(c + "█" * (2 * (b - a) - 2), ["cyn", "red", "wht", "yel", "blu", "mag", "grn"][(k - 1) % 7]))
        ui.out(ui.style("            day 1" + " " * 29 + "day 20", "gry"))
        ui.say(S[i][0])
    choose(["traveller", "stolen key", "reseller"], draw)


def w_pr():
    pts = dots(3)
    explore("threshold 0-100, or Enter", lambda v: plot(pts, v / 100), 50, 0, 100)


def w_base():
    st = [1000, 99.0]

    def draw(_=0):
        n, a = st[0], st[1] / 100
        k = round(100 * a / (a + (1 - a) * (n - 1)))
        ui.out()
        for i in range(0, 100, 25):
            ui.out("   " + " ".join(ui.style("●", "red") if x < k else ui.style("○", "gry") for x in range(i, i + 25)))
        ui.say("%s in 100 alerts %s real." % ("Fewer than 1" if k < 1 else k, "is" if k == 1 else "are"), "cyn", "b")
        ui.say("One account in %s is hostile. The detector is right %g%% of the time." % (format(n, ","), st[1]), "gry")
    draw()
    while True:
        s = ui.ask("rare <10-10000>, accuracy <90-99.9>, or Enter").lower()
        if not s:
            return
        w = s.replace("1 in", "").split()
        v = number(w[-1], 0, 1e6) if len(w) == 2 else None
        if v is None or v != v or not w[0].startswith(("r", "a")):
            ui.say("Like: rare 10000    or: accuracy 99.9", "yel")
            continue
        if w[0][0] == "r":
            st[0] = int(min(10000, max(10, v)))
        else:
            st[1] = min(99.9, max(90, v))
        draw()


def w_word():
    R = [(5, "Almost no chance", "1 to 5%"), (20, "Very unlikely", "5 to 20%"), (45, "Unlikely", "20 to 45%"), (55, "Roughly even chance", "45 to 55%"), (80, "Likely", "55 to 80%"), (95, "Very likely", "80 to 95%"), (101, "Almost certain", "95 to 99%")]

    def draw(v):
        r = next(r for r in R if v < r[0])
        ui.out()
        ui.out("  %s %3d%%   %s  %s" % (ui.bar(v / 100, 40, "cyn"), v, ui.style(r[1], "wht", "b"), ui.style(r[2], "gry")))
    explore("a percentage 1-99, or Enter", draw, 65, 1, 99)


def w_diamond():
    P = [("adversary", "Who set this server up? Check registration details, the times it was managed and reused account names. Weakest evidence, so go slowly."),
         ("infrastructure", "You are here: 203.0.113.7. What else lives on it? Look for other domains, the same certificate, the same hosting account."),
         ("victim", "Which of our hosts, and which partners, contacted this address? This finds victims who do not know yet."),
         ("capability", "What talked to it? Pull the file that made the connection, then search for that file elsewhere.")]

    def draw(i):
        hi = lambda n: ui.style("[" + P[n][0] + "]" if n == i else " " + P[n][0] + " ", *(("yel", "b") if n == i else ("cyn",)))
        ui.out()
        for ln in (" " * 16 + hi(0), " " * 16 + "    /   \\", "   " + hi(3) + " ----+---- " + hi(1), " " * 16 + "    \\   /", " " * 17 + hi(2)):
            ui.out(ln)
        ui.out()
        ui.say(P[i][1])
    choose([p[0] for p in P], draw, 1)


def w_beacon():
    r = random.Random("beacon")
    noise = [r.random() * 2 - 1 for _ in range(24)]

    def draw(v):
        g = [1 + n * v / 100 for n in noise]
        m = sum(g) / 24
        cv = math.sqrt(sum((x - m) ** 2 for x in g) / 24) / m
        w, at, row = min(72, ui.width() - 6), 0, None
        row = [" "] * w
        for x in g:
            at += x
            row[min(w - 1, int((w - 1) * at / (m * 24)))] = "│"
        ui.out()
        for _ in range(2):
            ui.out("  " + ui.style("".join(row), "red", "b"))
        ui.out(ui.style("  " + "─" * w, "gry"))
        ui.say("Jitter %d%%, variation %.2f. %s" % (v, cv, "As steady as a clock. Easy to see, and most clocks are harmless." if cv < .1 else "Looser, and still far steadier than a person." if cv < .3 else "Timing alone no longer gives it away. Rarity still does."))
    explore("jitter 0-90, or Enter", draw, 0, 0, 90)


WIDGETS = dict(group=w_group, keys=w_keys, pr=w_pr, base=w_base, word=w_word, diamond=w_diamond, beacon=w_beacon)


def lookup():
    """Search the technique tables until an empty line."""
    while True:
        s = ui.ask("find, or Enter to go on")
        if not s:
            return
        hits = techniques.find(s[5:] if s.lower().startswith("find ") else s)
        m = techniques.ID.fullmatch(s)
        if m:
            i = m[1].upper()
            name, st, _ = techniques.get(i)
            now = techniques.current(i)
            hits = [(i, (name or "not a known ID") + ("  [replaced by %s %s]" % (now, techniques.get(now)[0]) if st == "revoked" else "  [deprecated]" if st == "deprecated" else ""))]
        for i, n in hits:
            ui.out("   " + ui.style(i.ljust(15), "cyn") + n)
        if not hits:
            ui.say("Nothing matches. Try fewer or shorter words.", "gry")


# ---------------------------------------------------------------- lessons
def show_step(s):
    ui.out()
    ui.out(ui.style("  " + s["h"], "yel", "b"))
    for p in s.get("p") or []:
        ui.out()
        ui.say(p)
    if s.get("table"):
        ui.out()
        ui.grid(*s["table"])
    for name, v, note in s.get("bars") or []:
        ui.out("  %s %s %s" % (name.ljust(28), ui.bar(v / 100, 20, "red" if v >= 70 else "grn"), ui.style(note, "gry")))
    if s.get("w"):
        WIDGETS[s["w"]]()
    if s.get("find"):
        lookup()
    if s.get("sql"):
        ui.out()
        sqlops.show(s["sql"])
        ui.out()
        c = sqlops.Console(worlds.build(s["world"], "academy"), " ".join(s.get("p") or []), relaxed=True, key="academy")
        try:
            c.query(s["sql"])
            ui.remember("sql", " ".join(s["sql"].split()) + ";")
            c.loop()
        finally:
            c.con.close()
    return bool(s.get("w") or s.get("find") or s.get("sql"))


def lesson(store, lid):
    """Returns True when the lesson was finished."""
    c, i = find_lesson(lid)
    l, right, checks, at = c["lessons"][i], 0, set(), 0
    good = set()
    ui.out()
    ui.box(l["title"], ["%s, lesson %d of %d" % (c["title"], i + 1, len(c["lessons"]))])
    while at < len(l["steps"]):
        s = l["steps"][at]
        ui.out()
        ui.out(ui.style("  [%d/%d]" % (at + 1, len(l["steps"])), "gry"))
        if "q" in s:
            t = engine.Turn(s)
            ok = engine.play(s, None, random.Random(), t)
            if s.get("why"):
                ui.say(("Correct. " if ok else "Here is the idea. ") + s["why"], "cyn")
            elif ok:
                ui.say("Correct.", "grn")
            if at not in checks and ok and not t.miss and not t.used:
                good.add(at)
            checks.add(at)
            at += 1
            continue
        acted = show_step(s)
        if not acted:
            a = ui.ask("Enter to continue" + (", p for the page before" if at else "")).lower()
            if a in ("p", "prev", "previous") and at:
                at -= 1
                continue
        at += 1
    right = len(good)
    if checks:
        ui.say("%d of %d checks right first time." % (right, len(checks)), "gry")
    L = store.d["learn"]["lesson"]
    if lid in L:
        ui.say("You have already earned the XP for this one.", "gry")
    else:
        L[lid] = today()
        engine.gain(store, 15 + 5 * right, c["skill"], "Lesson: " + l["title"])
        engine.unlock(store, "learner")
    return True


def practice(store, c):
    P = store.d["learn"]["prac"]
    key = lambda i: "%s:%d" % (c["id"], i)
    todo = [i for i in range(len(c["practice"])) if key(i) not in P]
    again = not todo
    if again:
        ui.say("Every task is cleared. Repeats are for practice and earn no XP.", "gry")
        todo = range(len(c["practice"]))
    for n, i in enumerate(todo, 1):
        t = c["practice"][i]
        ui.out()
        ui.out(ui.style("  [%d/%d]" % (n, len(todo)), "gry") + ("" if again else ui.style("  %d XP" % t.get("xp", 20), "yel")))
        turn = engine.Turn(t)
        ok = engine.play(t, worlds.build(t["world"], "academy") if t.get("world") else None, random.Random(), turn)
        if t.get("why"):
            ui.say(t["why"], "cyn" if ok else "gry")
        if ok and key(i) not in P:
            P[key(i)] = max(1, turn.xp())
            engine.gain(store, turn.xp(), c["skill"], "Practice: " + c["title"])
        elif ok:
            ui.say("Correct.", "grn")
        elif not again:
            ui.say("Not cleared. It stays open for you.", "gry")
    p = part(store, c)
    ui.say("Every task is cleared, so the quiz is next." if p["prac"] == len(c["practice"]) else "Open tasks stay on the course page.", "cyn")


def quiz(store, c):
    from .arcade import quick
    r, right, miss = random.Random(), 0, []
    pool = questions(c["id"]) + [x for x in engine.cards() if x["id"] in c["cards"]]
    r.shuffle(pool)
    pool = pool[:8]
    ui.box("QUIZ  " + c["title"], ["%d questions, one try each. %d%% passes." % (len(pool), PASS)], "yel")
    for n, q in enumerate(pool, 1):
        ui.out()
        ui.out(ui.style("  [%d/%d]" % (n, len(pool)), "gry"))
        ok = quick(q, r)
        store.card_result(q["id"], ok)
        right += ok
        if not ok:
            miss.append(q)
    pct = int(100 * right / len(pool) + .5)
    Q = store.d["learn"]["quiz"]
    old = Q.get(c["id"], 0)
    Q[c["id"]] = max(old, pct)
    store.save()
    ui.out()
    ui.box("PASSED" if pct >= PASS else "NOT YET", ["%d%%, %d of %d right. %s" % (pct, right, len(pool), "" if pct >= PASS else "You need %d%% to pass." % PASS)], "grn" if pct >= PASS else "red")
    if miss:
        ui.say("Look at these again. They are waiting in your card review.", "gry")
        for q in miss:
            ui.say("- " + q["q"])
            ui.say(q["options"][q["answer"]], "cyn", indent="    ")
    xp = (60 if pct >= PASS > old else 0) + (20 if pct == 100 > old else 0)
    if xp:
        engine.gain(store, xp, c["skill"], "Quiz: " + c["title"])
    if pct >= PASS:
        engine.unlock(store, "scholar")
    if pct == 100:
        engine.unlock(store, "ace")
    if all(part(store, x)["passed"] for x in courses()):
        engine.unlock(store, "graduate")
    return pct


# ---------------------------------------------------------------- screens
def follow(store, lid):
    """A lesson, then the next one for as long as the player wants."""
    while lid:
        lesson(store, lid)
        c, i = find_lesson(lid)
        if i + 1 < len(c["lessons"]):
            nx = c["lessons"][i + 1]
            lid = nx["id"] if not ui.ask("Enter for the next lesson: %s, or back" % nx["title"]) else None
        else:
            if not ui.ask("That was the last lesson here. Enter to practise it, or back"):
                practice(store, c)
            lid = None


def course(store, cid, use=None):
    """use(kind, key) opens a mission, drill or arena mode named on the course page."""
    c = next(x for x in courses() if x["id"] == cid)
    while True:
        p, L = part(store, c), store.d["learn"]["lesson"]
        ui.out()
        ui.box(c["title"], ["You will be able to"] + ["- " + g for g in c["goal"]])
        items = [(l["id"], l["title"], "done" if l["id"] in L else "lesson %d, %d steps" % (i, len(l["steps"]))) for i, l in enumerate(c["lessons"], 1)]
        items += [("practice", "Practice", "%d of %d tasks cleared" % (p["prac"], len(c["practice"]))), ("quiz", "Quiz", "passed with %d%%" % p["best"] if p["passed"] else "best %d%%" % p["best"] if p["best"] else "8 questions, %d%% passes" % PASS)]
        links = {}
        if use:
            titles = {m["id"]: m["title"] for m in engine.load()[0]}
            for m in c["missions"]:
                links["m:" + m] = ("mission", m)
                items.append(("m:" + m, titles[m], "use it: mission"))
            from . import cases
            for d in c.get("drills") or []:
                links["d:" + d] = ("drill", d)
                items.append(("d:" + d, cases.DRILLS[d]["title"], "use it: writing drill"))
            if c.get("arena"):
                links["a"] = ("arena", c["arena"][1])
                items.append(("a", c["arena"][0], "use it"))
        k = ui.menu("COURSE", items)
        try:
            if k == "practice":
                practice(store, c)
            elif k == "quiz":
                quiz(store, c)
            elif k in links:
                use(*links[k])
            else:
                follow(store, k)
        except ui.Back:
            store.save()


def play(store, use=None):
    while True:
        nl = next_lesson(store)
        items = [("next", "Next: " + nl[1]["title"], nl[0]["title"])] if nl else []
        for c in courses():
            p = part(store, c)
            items.append((c["id"], c["title"], "%s %d/%d%s" % (ui.bar(p["n"] / p["of"], 10), p["n"], p["of"], "  quiz passed %d%%" % p["best"] if p["passed"] else "")))
        k = ui.menu("ACADEMY", items)
        try:
            if k == "next":
                follow(store, nl[1]["id"])
            else:
                course(store, k, use)
        except ui.Back:
            store.save()
