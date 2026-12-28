"""Mission loading, challenge runner and scoring."""
import json, pkgutil, random, re
from . import sqlops, techniques, ui, worlds
from .store import SKILLS, home

BUILTIN = ["abuse-1", "sql-1", "sql-2", "sql-3", "sql-4", "hunt-1", "io-1", "dark-1", "trade-1", "map-1", "write-1"]
TYPES = {"choice", "multi", "order", "sort", "text", "map", "sql"}
LEVEL = {1: "Recruit", 2: "Operator", 3: "Hunter", 4: "Investigator", 5: "Ghost"}


def check_pack(m):
    """Return a list of problems with a mission pack. Empty means valid."""
    e = []
    if not isinstance(m, dict):
        return ["the file must hold one JSON object"]
    for k, t in (("id", str), ("title", str), ("track", str), ("level", int), ("skills", list), ("brief", str), ("challenges", list)):
        if not isinstance(m.get(k), t):
            e.append("'%s' is missing or not %s" % (k, t.__name__))
    if e:
        return e
    if not re.match(r"^[a-z0-9-]{2,40}$", m["id"]):
        e.append("id must be lowercase letters, digits and dashes")
    e += ["unknown skill '%s' (use: %s)" % (s, ", ".join(SKILLS)) for s in m["skills"] if s not in SKILLS]
    if not m["challenges"] or not m["skills"]:
        e.append("needs at least one challenge and one skill")
    for i, c in enumerate(m["challenges"], 1):
        w = "challenge %d: " % i
        if not isinstance(c, dict) or c.get("type") not in TYPES:
            e.append(w + "type must be one of " + ", ".join(sorted(TYPES)))
            continue
        if not isinstance(c.get("q"), str):
            e.append(w + "needs a question in 'q'")
        t = c["type"]
        if t == "choice" and not (isinstance(c.get("options"), list) and isinstance(c.get("answer"), int) and 0 <= c["answer"] < len(c["options"])):
            e.append(w + "choice needs 'options' and 'answer' (the index of the right option)")
        if t == "multi" and not (isinstance(c.get("options"), list) and isinstance(c.get("answer"), list) and c["answer"] and all(isinstance(a, int) and 0 <= a < len(c["options"]) for a in c["answer"])):
            e.append(w + "multi needs 'options' and 'answer' (a list of indexes)")
        if t == "sort":
            bs, it = c.get("buckets"), c.get("items")
            if not (isinstance(bs, list) and 1 < len(bs) < 10 and isinstance(it, list) and 1 < len(it) < 9 and all(isinstance(x, list) and len(x) == 2 and isinstance(x[0], str) and type(x[1]) is int and 0 <= x[1] < len(bs) for x in it)):
                e.append(w + "sort needs 2 to 9 'buckets' and 2 to 8 'items' like [\"text\", bucket number from 0]")
        if t == "order" and not (isinstance(c.get("items"), list) and len(c["items"]) > 1):
            e.append(w + "order needs 'items' in the correct order")
        if t in ("text", "map") and not (isinstance(c.get("accept"), list) and c["accept"]):
            e.append(w + t + " needs 'accept' (a list)")
        if t == "map" and isinstance(c.get("accept"), list):
            e += [w + "%s is %s in the bundled ATT&CK/ATLAS data" % (a, techniques.get(str(a))[1]) for a in c["accept"] if techniques.get(str(a))[1] != "ok"]
        if t == "text":
            for a in c.get("accept") or []:
                try:
                    re.compile(a)
                except (re.error, TypeError):
                    e.append(w + "bad pattern %r" % (a,))
        if t == "sql":
            if m.get("world") not in worlds.WORLDS:
                e.append(w + "sql challenges need the mission's 'world' to be one of " + ", ".join(worlds.WORLDS))
                continue
            wd = worlds.build(m["world"], "check")
            if c.get("mode") == "entities":
                bad = [k for k in c.get("truth") or ["(none)"] if k not in wd.truth]
                if bad:
                    e.append(w + "truth must name keys from: " + ", ".join(wd.truth))
            elif c.get("mode") != "result":
                e.append(w + "sql needs mode 'entities' or 'result'")
            con = wd.db()
            try:
                sqlops.lock(con)(c.get("solution") or "")[1]
            except Exception as x:
                e.append(w + "solution does not run: %s" % x)
            finally:
                con.close()
    return e


def load():
    """Built-in missions plus any *.json in <home>/packs. Bad packs are reported, never fatal."""
    ms, notes = [], []
    for b in BUILTIN:
        ms.append(json.loads(pkgutil.get_data("ghostline", "packs/%s.json" % b).decode("utf-8")))
    ids = {m["id"] for m in ms}
    for p in sorted((home() / "packs").glob("*.json")):
        try:
            m = json.loads(p.read_text("utf-8-sig"))
            errs = check_pack(m)
        except (ValueError, OSError) as e:
            errs = [str(e)]
        if not errs and m["id"] in ids:
            errs = ["mission id '%s' is already taken" % m["id"]]
        if errs:
            notes.append("Skipped %s: %s" % (p.name, errs[0]))
            continue
        for i, c in enumerate(m["challenges"], 1):
            c.setdefault("id", str(i))
        ids.add(m["id"])
        m["custom"] = True
        ms.append(m)
    return ms, notes


def cards():
    return json.loads(pkgutil.get_data("ghostline", "packs/cards.json").decode("utf-8"))["cards"]


# ------------------------------------------------------------------ one challenge
class Turn:
    """State of one challenge attempt: misses and hints reduce XP, never below a quarter."""

    def __init__(self, c):
        self.c, self.miss, self.used, self.learn = c, 0, 0, None    # learn: opens the lesson behind the question

    def xp(self):
        return max(int(self.c.get("xp", 20) * .25), int(self.c.get("xp", 20) * (1 - .25 * self.miss - .2 * self.used)))

    def lesson(self):
        try:
            with ui.completing(None, "lesson"):
                self.learn()
        except ui.Back:
            pass
        ui.out()
        ui.say("Back to the question.", "gry")

    def hint(self):
        hs = self.c.get("hints") or []
        if self.used < len(hs):
            ui.say("Hint %d of %d: %s" % (self.used + 1, len(hs), hs[self.used]), "yel")
            self.used += 1
        else:
            ui.say("No more hints for this one. 'skip' reveals the answer for 0 XP.", "gry")


def show_options(q, options, order):
    ui.out()
    ui.say(q, "wht", "b")
    for i, k in enumerate(order):
        for j, ln in enumerate(ui.ticks(ui.wrap(options[k], ui.width() - 8))):
            ui.out("   " + (ui.style("%s) " % "abcdefgh"[i], "cyn", "b") if j == 0 else "   ") + ln)


def ask_choice(q, options, rng):
    """Shuffled options. Returns their order."""
    order = list(range(len(options)))
    rng.shuffle(order)
    show_options(q, options, order)
    return order


def letters(s, n):
    """Parse 'a c', 'ac', '1,3' into display positions, or None."""
    toks = re.findall(r"[a-z]|\d+", s.lower())
    pos = [(ord(t) - 97 if t.isalpha() else int(t) - 1) for t in toks]
    return pos if pos and all(0 <= p < n for p in pos) and len(set(pos)) == len(pos) and re.match(r"^[a-z0-9 ,;>-]+$", s.lower()) else None


def play(c, world, rng, turn, export=None):
    """Run one challenge until it is solved or skipped. Returns True when solved."""
    t = c["type"]
    if t == "sql":
        return play_sql(c, world, turn, export)
    names = c.get("options") or [x[0] if t == "sort" else x for x in c.get("items") or []]
    order = list(range(len(names)))
    rng.shuffle(order)
    while t == "order" and order == sorted(order):
        rng.shuffle(order)
    if t == "tune":
        from . import learn
        pts, at = learn.dots(c["seed"]), 50

    def show():
        show_options(c["q"], names, order)
        if t == "sort":
            ui.out("   " + "   ".join(ui.style("%d " % i, "yel", "b") + n for i, n in enumerate(c["buckets"], 1)))
        elif t == "tune":
            learn.plot(pts, at / 100)
        ui.out(ui.style("  " + {"choice": "one letter", "multi": "every right letter, like: a c", "order": "letters in order, like: c a b",
                                "text": "type your answer", "map": "a technique ID, or: find <words>",
                                "sort": "a number for each, in order, like: 1 2 1", "tune": "a threshold from 0 to 100 to try it, then: set"}[t] + "   |   hint   skip" + ("   learn" if turn.learn else "") + "   back", "gry"))
    show()
    while True:
        s = ui.ask()
        low = s.lower()
        if low == "hint":
            turn.hint()
            continue
        if low == "learn" and turn.learn:
            turn.lesson()
            show()
            continue
        if low == "skip":
            reveal(c)
            return False
        if not s:
            continue
        ok, note = False, ""
        if t == "choice":
            p = letters(s, len(order))
            if not p or len(p) != 1:
                ui.say("Answer with one letter.", "yel")
                continue
            ok = order[p[0]] == c["answer"]
        elif t == "multi":
            p = letters(s, len(order))
            if not p:
                ui.say("Answer with letters, like: a c", "yel")
                continue
            got, want = {order[i] for i in p}, set(c["answer"])
            ok = got == want
            note = "%d right, %d wrong, %d still missing." % (len(got & want), len(got - want), len(want - got))
        elif t == "order":
            p = letters(s, len(order))
            if not p or len(p) != len(order):
                ui.say("Use every letter once.", "yel")
                continue
            got = [order[i] for i in p]
            ok = got == sorted(got)
            note = "%d of %d are in the right position." % (sum(i == g for i, g in enumerate(got)), len(got))
        elif t == "sort":
            p = [int(x) for x in re.findall(r"\d", s)]
            if len(p) != len(order) or not all(0 < x <= len(c["buckets"]) for x in p) or re.search(r"[^\d ,;]", s):
                ui.say("Give %d numbers from 1 to %d, one for each line from a)." % (len(order), len(c["buckets"])), "yel")
                continue
            bad = [i for i, k in enumerate(order) if p[i] - 1 != c["items"][k][1]]
            ok = not bad
            note = "%d of %d are right. Look again at %s." % (len(order) - len(bad), len(order), ", ".join("abcdefgh"[i] for i in bad))
        elif t == "tune":
            v = learn.number(s, 0, 100)
            if low != "set":
                if v is None or v != v:
                    ui.say("Type a number to move the line, then set.", "yel")
                else:
                    at = v
                    learn.plot(pts, at / 100)
                continue
            j = learn.judge(pts, at / 100)
            ok = j["p"] >= c["p"] and j["r"] >= c["r"]
            note = "Precision is %d%% and recall is %d%%." % (int(j["p"] * 100 + 1e-9), int(j["r"] * 100 + 1e-9))
        elif t == "text":
            ok = any(re.search(a, s, re.I) for a in c["accept"])
        elif t == "map":
            if low.startswith("find"):
                hits = techniques.find(s[4:])
                for i, n in hits:
                    ui.out("   " + ui.style(i.ljust(15), "cyn") + n)
                if not hits:
                    ui.say("Nothing matches. Try fewer or shorter words.", "gry")
                continue
            m = techniques.ID.search(s)
            if not m:
                ui.say("Give an ID like T1078 or AML.T0051, or search with: find <words>", "yel")
                continue
            i = m.group(1).upper()
            name, st, rep = techniques.get(i)
            if st == "unknown":
                ui.say("%s is not in ATT&CK %s or ATLAS %s." % (i, techniques.data()["attack_version"], techniques.data()["atlas_version"]), "yel")
                continue
            ok = i in c["accept"]
            if st == "revoked" and techniques.current(i) in c["accept"]:
                ui.say("Right idea, stale ID: %s was replaced by %s. Enter the current one." % (i, rep), "yel")
                continue
            note = "%s is %s." % (i, name)
        if ok:
            return True
        turn.miss += 1
        ui.flash("MISS", n=2)
        ui.say("Not that. " + note, "red")
        if t == "choice" and len(c["options"]) == 2 or turn.miss >= 4:
            reveal(c)
            return False


def _threshold(c):
    from . import learn
    pts = learn.dots(c["seed"])
    good = (t for t in range(101) for j in [learn.judge(pts, t / 100)] if j["p"] >= c["p"] and j["r"] >= c["r"])
    return "a threshold of %d works." % next(good)


def reveal(c):
    t = c["type"]
    a = {"choice": lambda: c["options"][c["answer"]], "multi": lambda: "; ".join(c["options"][i] for i in c["answer"]), "order": lambda: "  >  ".join(c["items"]),
         "text": lambda: str(c.get("show", c["accept"][0])), "map": lambda: ", ".join("%s %s" % (i, techniques.get(i)[0]) for i in c["accept"]), "sql": lambda: "\n" + c["solution"], "sort": lambda: "\n" + "\n".join("%s: %s" % (x, c["buckets"][k]) for x, k in c["items"]), "tune": lambda: _threshold(c)}[t]()
    ui.say("Answer: " + a, "mag")


def play_sql(c, world, turn, export):
    ui.out()
    ui.say(c["q"], "wht", "b")
    solved = []

    def submit(cols, rows, q):
        if c["mode"] == "entities":
            truth = [x for k in c["truth"] for x in world.truth[k]]
            got = {r[0] for r in rows}
            p, r, f = sqlops.score_entities(got, truth)
            ui.out("  precision %s %3d%%   recall %s %3d%%" % (ui.bar(p, 14), round(p * 100), ui.bar(r, 14, "cyn"), round(r * 100)))
            for n in sqlops.explain(got, world):
                ui.say(n, "yel")
            if f >= .999:
                solved.append(1)
                return True
            if not (got & set(truth)) and cols:
                ui.say("The first column is scored. Yours is '%s'." % cols[0], "gry")
        else:
            con = world.db()
            want = con.execute(c["solution"]).fetchall()
            con.close()
            if sqlops.same_result(rows, want, "ORDER BY" in c["solution"].upper().rsplit(")", 1)[-1], c.get("tol", 0)):
                solved.append(1)
                return True
            ui.say("Expected %d row(s) by %d column(s). You sent %d by %d." % (len(want), len(want[0]) if want else 0, len(rows), len(rows[0]) if rows else 0)
                   + ("" if len(want) != len(rows) else " The shape or the values differ."), "red")
        turn.miss += 1
        ui.say("Refine it and .submit again, or type .skip to see one solution.", "gry")
        return False

    def skip(_):
        reveal(c)
        return True

    def learn(_):
        turn.lesson()
        ui.say(c["q"], "wht", "b")
    extra = {"skip": skip}
    if turn.learn:
        extra["learn"] = learn
    sqlops.console(world, c["q"], submit, turn.hint, export, extra)
    if solved:
        ui.say("One way to do it:", "gry")
        sqlops.show(c["solution"])
    return bool(solved)


# ------------------------------------------------------------------ a mission
def seed_for(store, m, crew):
    return "%s:%s" % (crew or store.d["name"].lower(), m["id"])


def lesson_for(store, m, c):
    """The Academy lesson that teaches this challenge, as a function, or None."""
    from . import learn
    ids = (learn.data()["teach"].get(m["id"]) or "").split()
    n = m["challenges"].index(c)
    return (lambda: learn.lesson(store, ids[n])) if n < len(ids) and not m.get("custom") else None


def run_mission(store, m, crew=None, only=None):
    """crew: a shared seed, so several operators face the same data."""
    seed = seed_for(store, m, crew)
    done = store.d["done"].setdefault(m["id"], {})
    todo = [c for c in m["challenges"] if only is None or c["id"] in only]
    replay = only is None and all(c["id"] in done for c in m["challenges"])
    ui.out()
    ui.box("%s  |  %s  |  %s" % (m["title"], m["track"], LEVEL.get(m["level"], m["level"])), ui.wrap(m["brief"], ui.width() - 4))
    if m.get("gap"):
        ui.say("Trains: " + m["gap"], "gry")
    if replay:
        ui.say("You cleared this one. Replays are for practice and earn no XP.", "gry")
    world = None
    if m.get("world"):
        ui.radar("pulling evidence for seed " + seed)
        world = worlds.build(m["world"], seed)

    def export():
        d = home() / "evidence" / re.sub(r"[^a-z0-9-]+", "-", seed.lower())
        world.export(d)
        ui.say("Evidence written to %s" % d, "grn")

    clean_run, earned = True, 0
    for n, c in enumerate(todo, 1):
        if not replay and c["id"] in done and only is None:
            continue
        ui.out()
        ui.out(ui.style("  [%d/%d]" % (n, len(todo)), "gry") + ui.style("  %d XP" % c.get("xp", 20), "yel") + ("" if c["id"] not in done else ui.style("  cleared", "gry")))
        turn = Turn(c)
        turn.learn = lesson_for(store, m, c)
        ok = play(c, world, random.Random(), turn, export)
        clean_run &= ok and not turn.miss and not turn.used
        if c.get("why"):
            ui.say(c["why"], "cyn" if ok else "gry")
        if ok and c["id"] not in done:
            done[c["id"]] = turn.xp()
            earned += gain(store, turn.xp(), c.get("skills") or m["skills"], m["title"])
        elif ok:
            ui.say("Correct.", "grn")
        elif c["id"] not in done:
            ui.say("Not cleared. It stays open, so you can come back to it.", "gry")
    store.save()
    if only is None and all(c["id"] in done for c in m["challenges"]) and not replay:
        ui.out()
        ui.fireworks(3)
        ui.box("MISSION CLEAR", ["%s   +%d XP this run" % (m["title"], earned)], "grn")
        if clean_run and earned:
            unlock(store, "no_hints")
    return earned


def gain(store, xp, skills, why):
    before, r0 = store.d["xp"], store.rank()
    got = store.award(xp, skills, why)
    r1 = store.rank()
    ui.fill("XP", r0[2], r1[2] if r1[0] == r0[0] else 1.0)
    ui.out("  " + ui.style("+%d XP" % got, "grn", "b") + ui.style("  %d total" % store.d["xp"], "gry"))
    if before == 0:
        unlock(store, "first_blood")
    for k, n in (("streak3", 3), ("streak7", 7), ("streak30", 30)):
        if store.d["streak"] >= n:
            unlock(store, k)
    if all(store.mastery(s) >= .25 for s in SKILLS):
        unlock(store, "polymath")
    if r1[0] > r0[0]:
        ui.fireworks(4)
        ui.box("PROMOTED", ["New rank: " + r1[1]], "yel")
    return got


def unlock(store, k):
    from .store import BADGES
    if store.badge(k):
        ui.out("  " + ui.style("★ Badge: %s" % BADGES[k][0], "mag", "b") + ui.style("  " + BADGES[k][1], "gry"))
