"""Entry point and home screen."""
import argparse, json, sys
from pathlib import Path
from . import __version__


def dashboard(store):
    from . import ui
    from .store import BADGES, today
    i, name, frac, hi = store.rank()
    d = store.d
    ui.out()
    ui.out("  %s  %s   %s %s" % (ui.style(d["name"], "b", "wht"), ui.style(name, "yel", "b"), ui.bar(frac, 24), ui.style("%d / %s XP" % (d["xp"], hi or "max"), "gry")))
    ui.out(ui.style("  streak %d   badges %d/%d   arcade best %d   daily run: %s" % (store.live_streak(), len(d["badges"]), len(BADGES), d["arcade"], "done" if d["daily"].get("run") == today() else "ready"), "gry"))


def stats(store):
    from . import learn, ui
    from .store import BADGES, SKILLS
    dashboard(store)
    ui.out()
    for k, label in SKILLS.items():
        m = store.mastery(k)
        ui.out("  %s %s %3d%%" % (label.ljust(34), ui.bar(m, 26, "grn" if m >= .6 else "yel" if m >= .25 else "red"), round(m * 100)))
    low = min(SKILLS, key=store.mastery)
    ui.say("Weakest right now: %s." % SKILLS[low], "cyn")
    ui.out()
    for k, (n, how) in BADGES.items():
        d = store.d["badges"].get(k)
        ui.out("  " + (ui.style("★ ", "mag", "b") if d else ui.style("○ ", "gry")) + ui.pad(n, 18) + ui.style("%s%s" % (how, "  (%s)" % d if d else ""), "gry"))
    ui.out()
    ui.out(ui.style("  Academy", "b", "wht"))
    for c in learn.courses():
        p = learn.part(store, c)
        ui.out("  %s %s %2d/%d%s" % (c["title"].ljust(34), ui.bar(p["n"] / p["of"], 26, "cyn"), p["n"], p["of"], ui.style("  quiz %d%%" % p["best"], "gry") if p["best"] else ""))
    if store.d["reports"]:
        ui.out()
        ui.table(["date", "case", "objective", "final"], [[a, b, c, "awaiting review" if e is None else e] for a, b, c, e in store.d["reports"][-10:]])


def missions(store, crew):
    from . import engine, ui
    while True:
        ms, notes = engine.load()
        for n in notes:
            ui.say(n, "yel")
        items = []
        for m in sorted(ms, key=lambda m: m["level"]):
            got = len(set(store.d["done"].get(m["id"], {})) & {c["id"] for c in m["challenges"]})
            items.append((m["id"], m["title"], "%-12s %-12s %d/%d" % (m["track"], engine.LEVEL.get(m["level"], ""), got, len(m["challenges"]))))
        k = ui.menu("MISSIONS", items)
        try:
            engine.run_mission(store, next(m for m in ms if m["id"] == k), crew)
            ui.pause()
        except ui.Back:
            store.save()


def go(store, crew, kind, key):
    """Open one place by kind and key: from a course page or from a search."""
    from . import arcade, desk, engine, forge, irsim, learn, techniques, ui
    use = lambda *a: go(store, crew, *a)
    if kind == "page":
        pages(store, crew)[key]()
    elif kind == "course":
        learn.course(store, key, use)
    elif kind == "lesson":
        learn.follow(store, key)
    elif kind == "quiz":
        learn.quiz(store, next(c for c in learn.courses() if c["id"] == key))
    elif kind == "mission":
        engine.run_mission(store, next(m for m in engine.load()[0] if m["id"] == key), crew)
    elif kind == "drill":
        desk.start(store, key, crew)
    elif kind == "case":
        desk.work(store, key)
    elif kind == "forge":
        forge.play(store, key)
    elif kind == "boss":
        arcade.boss(store, key)
    elif kind == "arena":
        irsim.play(store, crew) if key == "ir" else forge.play(store)
    elif kind == "technique":
        name, st, parent = techniques.get(key)
        ui.say("%s  %s%s" % (key, name, "" if st == "ok" else "  [%s]" % st), "cyn", "b")
        now = techniques.current(key)
        if now != key:
            ui.say("Now %s %s." % (now, techniques.get(now)[0]), "yel")


def index():
    """Everything a search can open: (kind, key, title, where)."""
    from . import arcade, cases, engine, forge, learn
    out = [("page", k, label, note) for k, label, note in HOME if k != "quit"]
    for c in learn.courses():
        out += [("course", c["id"], c["title"], "course")] + [("lesson", l["id"], l["title"], "lesson, " + c["title"]) for l in c["lessons"]] + [("quiz", c["id"], c["title"] + " quiz", "quiz")]
    out += [("mission", m["id"], m["title"], "mission, " + m["track"]) for m in engine.load()[0]]
    out += [("drill", k, c["title"], "new case") for k, c in cases.CASES.items()] + [("drill", k, c["title"], "writing drill") for k, c in cases.DRILLS.items()]
    out += [("case", cid, cid, "your case") for cid, _ in cases.list_cases()]
    return out + [("forge", k, j["title"], "Detection Forge") for k, j in forge.JOBS.items()] + [("boss", b["id"], b["name"], "boss") for b in arcade.BOSSES]


def search(store, crew, words):
    from . import techniques, ui
    while not words:
        words = ui.ask("search for")
    ws = words.lower().split()
    hits = [(k, x, t, w) for k, x, t, w in index() if all(q in (t + " " + w + " " + x).lower() for q in ws)]
    hits.sort(key=lambda h: (not h[2].lower().startswith(ws[0]), not all(q in h[2].lower() for q in ws)))
    m = techniques.ID.fullmatch(words.strip())
    tech = [(m[1].upper(), techniques.get(m[1].upper())[0] or "not a known ID")] if m else techniques.find(words)
    hits = hits[:14] + [("technique", i, n, i) for i, n in tech[:6]]
    if not hits:
        ui.say("Nothing matches %r. Try fewer or shorter words." % words, "yel")
        return
    k = ui.menu("SEARCH  " + words, [(n, h[2][:30], h[3]) for n, h in enumerate(hits)])
    go(store, crew, *hits[int(k)][:2])


def transfer(store):
    """Move progress between computers, and into the Ghostline app."""
    from . import ui
    from .store import home
    k = ui.menu("MOVE A SAVE", [("export", "Save a copy", "for another computer or the app"), ("import", "Bring in a copy", "keeps the best of both")])
    if k == "export":
        p = home() / ("ghostline-" + store.path.stem + ".json")
        export(store, p)
    else:
        load(store, ui.ask("path of the save file"))


def export(store, p):
    from . import ui
    Path(p).write_text(json.dumps(store.d, ensure_ascii=False, indent=1), "utf-8")
    ui.say("Saved as %s" % p, "grn")
    ui.say("Bring it in on another computer with: import <file>. In the app, open Record and import it there.", "gry")


def load(store, p):
    from . import ui
    try:
        a, b = store.merge(json.loads(Path(p.strip("\"' ")).expanduser().read_text("utf-8-sig")))
        ui.say("Done. %d XP before, %d now. Nothing you had was lost." % (a, b), "grn")
        return True
    except (OSError, ValueError, TypeError, KeyError) as e:
        ui.say("Not imported. %s" % e, "red")


HOME = [("daily", "Daily Run", "10 minutes, keeps the streak"), ("learn", "Academy", "lessons, practice and quizzes"), ("missions", "Missions", "11 guided missions, live SQL"),
        ("cases", "Case Desk", "investigate, link, write, get graded"), ("forge", "Detection Forge", "tune a rule or write real Python"), ("ir", "Dead Reckoning", "live incident on an antenna controller"),
        ("boss", "Boss Battles", "fast questions, big damage"), ("arcade", "Signal or Noise", "60-second alert triage"), ("cards", "Card Review", "spaced repetition"),
        ("stats", "My Record", "skills, badges, reports"), ("search", "Search", "or type /words in any menu"), ("save", "Move a save", "to another computer or the app"), ("quit", "Quit", "")]


def pages(store, crew):
    from . import arcade, desk, forge, irsim, learn
    return dict(learn=lambda: learn.play(store, lambda *a: go(store, crew, *a)), search=lambda: search(store, crew, ""), save=lambda: transfer(store), daily=lambda: arcade.daily(store), missions=lambda: missions(store, crew), cases=lambda: desk.desk(store, crew), forge=lambda: forge.play(store),
               ir=lambda: irsim.play(store, crew), boss=lambda: arcade.boss(store), arcade=lambda: arcade.signal(store), cards=lambda: arcade.review(store), stats=lambda: stats(store))


def loop(store, crew, first=None):
    from . import learn, ui
    act = pages(store, crew)
    while True:
        try:
            if first:
                (kind, key), first = first, None
                go(store, crew, kind, key)
                continue
            dashboard(store)
            nl = learn.next_lesson(store)
            if nl:
                ui.say("Next lesson: %s (%s)" % (nl[1]["title"], nl[0]["title"]), "cyn")
            k = ui.menu("GHOSTLINE", HOME, "number, or /words to search")
            if k == "quit":
                return
            act[k]()
        except ui.Back:
            store.save()
        except ui.Jump as j:
            store.save()
            words = str(j)
            while words is not None:         # a search inside the search results starts over
                try:
                    search(store, crew, words)
                    words = None
                except ui.Back:
                    words = None
                except ui.Jump as again:
                    words = str(again)
            store.save()


def main(argv=None):
    ap = argparse.ArgumentParser(prog="ghostline", description="A self-contained, gamified threat-intelligence training range.")
    ap.add_argument("command", nargs="?", default="play", choices=["play", "daily", "learn", "roster", "validate", "find", "verdict", "export", "import"], help="default: play")
    ap.add_argument("args", nargs="*", help="validate <pack.json>, find <words>, verdict <case-id> <file>, export [file], import <file>")
    ap.add_argument("--profile", help="operator name; each operator has a separate save")
    ap.add_argument("--crew", help="shared seed: everyone who uses it gets the same evidence")
    ap.add_argument("--no-anim", action="store_true", help="turn animation off")
    ap.add_argument("--ascii", action="store_true", help="plain characters for old terminals")
    ap.add_argument("--version", action="version", version="GHOSTLINE " + __version__)
    a = ap.parse_args(argv)
    from . import engine, techniques, ui
    from .store import Store, home, roster
    ui.init(anim=not a.no_anim, ascii_only=a.ascii)

    if a.command == "validate":
        if not a.args:
            ap.error("validate needs a pack file")
        rc = 0
        for f in a.args:
            try:
                errs = engine.check_pack(json.loads(Path(f).read_text("utf-8-sig")))
            except (OSError, ValueError) as e:
                errs = [str(e)]
            ui.say("%s: %s" % (f, "valid" if not errs else "%d problem(s)" % len(errs)), "red" if errs else "grn")
            for e in errs:
                ui.say("- " + e, "yel")
            rc |= bool(errs)
        return rc
    if a.command == "find":
        for i, n in techniques.find(" ".join(a.args), 40):
            ui.out("  %s %s" % (ui.style(i.ljust(15), "cyn"), n))
        return 0
    if a.command == "roster":
        ui.table(["#", "operator", "xp", "best streak", "badges", "reports"], [[n, d["name"], d["xp"], d["best"], len(d["badges"]), len(d["reports"])] for n, d in enumerate(roster(), 1)])
        return 0
    try:
        last = home() / "last_profile"
        name = a.profile or (last.read_text("utf-8").strip() if last.exists() else "")
        if a.command == "play":
            ui.rain()
            ui.logo()
        if not name:
            ui.say("First shift? Pick a call sign. It stays on this machine.", "grn")
            while not name:
                name = ui.ask("call sign", allow_back=False)[:24]
        store = Store(name)
        if store.note:
            ui.say(store.note, "yel")
        store.save()
        last.write_text(name, "utf-8")
        if a.command == "verdict":
            from . import cases, desk
            if len(a.args) != 2:
                ap.error("verdict needs a case ID and a file")
            try:
                desk.apply_verdict(store, a.args[0], cases.read_verdict(Path(a.args[1]).read_text("utf-8-sig")))
            except (OSError, ValueError, KeyError) as e:
                ui.say(str(e), "red")
                return 1
            return 0
        if a.command in ("export", "import"):
            if a.command == "import":
                if len(a.args) != 1:
                    ap.error("import needs a save file")
                return 0 if load(store, a.args[0]) else 1
            export(store, a.args[0] if a.args else "ghostline-%s.json" % store.path.stem)
            return 0
        if not store.d["seen_intro"]:
            ui.typed("Somewhere in the telemetry, someone is hiding behind a crowd. Your job is to find them, prove it, and write it so a stranger would act on it.", "wht")
            ui.say("Start with the Academy if you are new, or the Daily Run for ten minutes a day. Type back to leave a screen, quit! to leave the game. Ctrl+C skips an animation.", "gry")
            store.d["seen_intro"] = True
            store.save()
        if a.command == "daily":
            from . import arcade
            try:
                arcade.daily(store)
            except ui.Jump:
                pass
        else:
            loop(store, a.crew, ("page", "learn") if a.command == "learn" else None)
    except ui.Quit:
        ui.out()
    except ui.Back:
        ui.out()
    except KeyboardInterrupt:
        ui.out("\033[?25h")
    ui.say("Shift over. Progress saved.", "gry")
    return 0


if __name__ == "__main__":
    sys.exit(main())
