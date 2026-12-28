"""Detection Forge: write a real Python detector and score it on data you have not seen."""
import json, os, re, subprocess, sys, tempfile
from . import engine, sqlops, ui, worlds
from .store import home

JOBS = {
    "tempo": dict(world="llmapi", truth=["agent_sessions"], tables=["requests"], skills=["python", "abuse"], xp=140, title="Agent tempo",
                  want="the session_id of each hostile AI-agent session. A coding agent in CI is just as fast and must not be flagged."),
    "hydra": dict(world="llmapi", truth=["hydra1", "hydra2"], tables=["accounts", "requests"], skills=["python", "abuse"], xp=160, title="Hydra cluster",
                  want="the account_id of every account in the coordinated extraction pools. No ban list this time. Fourteen students share one campus address: leave them alone."),
    "beacon": dict(world="enclave", truth=["c2_ip"], tables=["conn"], skills=["python", "hunt"], xp=140, title="Jittered beacon",
                   want="the dst IP of the command-and-control server. NTP and the EDR agent are more regular than the implant."),
    "crowd": dict(world="social", truth=["network"], tables=["accounts", "posts"], skills=["python", "io"], xp=150, title="Coordinated crowd",
                  want="the handle of every account in the coordinated network. Fans who post the same chant in the same hour are real people."),
    "personas": dict(world="market", truth=["personas"], tables=["users", "listings"], skills=["python", "darkweb"], xp=140, title="Persona linker",
                     want="every handle in the largest cluster of linked sellers. Escrow wallets link nobody."),
}
TEMPLATE = '''"""GHOSTLINE Detection Forge: {title}

Return {want}

tables is a dict. Each value is a list of dicts:
{cols}

Rules: the function is called on unseen data, so do not hardcode IDs. Any library you have installed is fine.
Test on sample data:  the folder {sample}
"""
from collections import Counter, defaultdict
from statistics import mean, pstdev


def detect(tables):
    hits = set()
    # your logic here
    return hits
'''
# Runs in a separate process, so a crash or an endless loop in a detector cannot take the game down.
RUNNER = '''
import json, sys, runpy, contextlib, io
path, inp, outp = sys.argv[1:4]
tables = json.load(open(inp, encoding="utf-8"))
with contextlib.redirect_stdout(sys.stderr):
    fn = runpy.run_path(path).get("detect")
    if not callable(fn):
        raise SystemExit("detect(tables) is missing from the file")
    got = fn(tables)
json.dump(sorted({str(x) for x in (got or [])}), open(outp, "w", encoding="utf-8"))
'''


def evaluate(job, path, seeds, timeout=30):
    """Return (list of (seed, p, r, f1, notes, detail), error text). detail holds missed, wrong and printed."""
    j, res = JOBS[job], []
    for s in seeds:
        w = worlds.build(j["world"], s)
        truth = [x for k in j["truth"] for x in w.truth[k]]
        with tempfile.TemporaryDirectory() as d:
            a, b, run = (os.path.join(d, n) for n in ("in.json", "out.json", "runner.py"))
            with open(a, "w", encoding="utf-8") as f:
                json.dump({t: w.dicts(t) for t in j["tables"]}, f)
            with open(run, "w", encoding="utf-8") as f:
                f.write(RUNNER)
            try:
                p = subprocess.run([sys.executable, run, str(path), a, b], capture_output=True, timeout=timeout)
            except subprocess.TimeoutExpired:
                return res, "Your detector ran longer than %d seconds. Look for a loop inside a loop over requests." % timeout
            if p.returncode:
                return res, "\n".join(p.stderr.decode("utf-8", "replace").strip().split("\n")[-6:])
            with open(b, encoding="utf-8") as f:
                got = json.load(f)
        low = {str(x).lower() for x in got}
        res.append((s,) + sqlops.score_entities(got, truth) + (sqlops.explain(got, w), dict(
            missed=[x for x in truth if str(x).lower() not in low], wrong=[x for x in got if x.lower() not in {str(t).lower() for t in truth}],
            printed=p.stderr.decode("utf-8", "replace").strip().split("\n")[-20:])))
    return res, ""


# ---------------------------------------------------------------- tuned rules: thresholds on ready-made features
MARK = "exported from GHOSTLINE"        # the app writes the same words, so both know a tuned rule from your own code
_feat = {}


def specs(job):
    from .learn import data
    return data()["forge"][job]


def features(job, seed="practice"):
    """[(entity, {feature: value})] for one range, computed by the same code that an export contains."""
    if (job, seed) not in _feat:
        from collections import Counter, defaultdict
        from statistics import mean, pstdev
        env = dict(Counter=Counter, defaultdict=defaultdict, mean=mean, pstdev=pstdev)
        exec(specs(job)["py"], env)
        w = worlds.build(JOBS[job]["world"], seed)
        _feat[job, seed] = list(env["features"]({t: w.dicts(t) for t in JOBS[job]["tables"]}))
    return _feat[job, seed]


def on(rules):
    return [(k, r["op"], r["v"]) for k, r in rules.items() if r.get("on")]


def hits(feats, rules):
    rs = on(rules)
    return [k for k, f in feats if all(f[n] >= v if op == ">=" else f[n] <= v for n, op, v in rs)] if rs else []


def source(job, rules):
    test = "\n            and ".join('f["%s"] %s %g' % r for r in on(rules)) or "False"
    return '"""%s: detector %s."""\nfrom collections import Counter, defaultdict\nfrom statistics import mean, pstdev\n\n\n%s\n\n\ndef detect(tables):\n    return {key for key, f in features(tables)\n            if %s}\n' % (JOBS[job]["title"], MARK, specs(job)["py"], test)


def paid(store, job):
    """A tuned rule earns up to half. Your own Python earns all of it, and the two share one award."""
    x, d = JOBS[job]["xp"], store.d
    return max(int(x / 2 * d["forge"].get(job, 0) ** 2), int(x * d["forgePy"].get(job, 0) ** 2))


def award(store, job, f1, tuned):
    old, box = paid(store, job), store.d["forge" if tuned else "forgePy"]
    box[job] = max(box.get(job, 0), round(f1, 4))
    store.save()
    if paid(store, job) > old:
        engine.gain(store, paid(store, job) - old, JOBS[job]["skills"], "Forge: " + JOBS[job]["title"])
    if f1 >= .95:
        engine.unlock(store, "forge90")


def show(res):
    for s, p, r, f, notes, more in res:
        ui.out("  %-9s precision %s %3d%%  recall %s %3d%%  F1 %.2f" % (s, ui.bar(p, 10), int(p * 100 + 1e-9), ui.bar(r, 10, "cyn"), int(r * 100 + 1e-9), f))
        for n in notes:
            ui.say(n, "yel", indent="            ")
        if s == "practice":                # the scoring ranges stay hidden
            for name, xs in (("Missed", more["missed"]), ("Wrongly flagged", more["wrong"])):
                if xs:
                    ui.say("%s: %s%s" % (name, ", ".join(map(str, xs[:8])), " and %d more" % (len(xs) - 8) if len(xs) > 8 else ""), "gry", indent="            ")
            if more["printed"] != [""]:
                ui.out(ui.style("  Your detector printed", "gry"))
                for ln in more["printed"]:
                    ui.out("    " + ln[:ui.width() - 4])


def tune(store, job):
    """Build a rule from features and thresholds, watching what it catches in the practice data."""
    j, sp, rules = JOBS[job], specs(job), store.d["rules"].setdefault(job, {})
    feats, w = features(job), worlds.build(j["world"], "practice")
    truth = [x for k in j["truth"] for x in w.truth[k]]
    names = dict(sp["feats"])

    def show_rule():
        ui.out()
        for i, (k, label) in enumerate(sp["feats"], 1):
            vals = sorted(f[k] for _, f in feats)
            r = rules.get(k, {})
            cond = "%s %g" % (r["op"], r["v"]) if r.get("on") else "off"
            ui.out("  %s %s %s %s" % (ui.style("%-8s" % k, "cyn", "b"), ui.pad(label, 42), ui.style(cond.ljust(11), "yel" if r.get("on") else "gry", "b"), ui.style("middle %g, top %g" % (round(vals[len(vals) // 2], 1), round(vals[-1], 1)), "gry")))
        got = hits(feats, rules)
        p, r, f = sqlops.score_entities(got, truth)
        ui.out()
        ui.out("  flags %d of %d %s   precision %s %3d%%   recall %s %3d%%" % (len(got), len(feats), sp["noun"], ui.bar(p, 10), int(p * 100 + 1e-9), ui.bar(r, 10, "cyn"), int(r * 100 + 1e-9)))
        for n in sqlops.explain(got, w):
            ui.say(n, "yel")
    show_rule()
    with ui.completing(lambda: list(names) + ["fire", "off", "why", "python"], "tune", " "):
        while True:
            s = ui.ask("%s >= 5, %s off, why, fire, python, or back" % ((sp["feats"][0][0],) * 2)).lower()
            m = re.fullmatch(r"(\w+)\s*(>=|<=|>|<|off)\s*(-?\d+(?:\.\d+)?)?", s)
            if m and m[1] in names and (m[2] == "off") == (m[3] is None):
                rules[m[1]] = dict(rules.get(m[1], dict(op=">=", v=0)), on=False) if m[2] == "off" else dict(on=True, op=m[2][0] + "=", v=float(m[3]))
                store.save()
                show_rule()
            elif s == "why":                 # one missed and one wrongly flagged, with their numbers
                got, by = set(hits(feats, rules)), dict(feats)
                for title, xs in (("Missed", [x for x in truth if x not in got and x in by]), ("Wrongly flagged", [x for x in by if x in got and x not in truth])):
                    if xs:
                        ui.out("  " + ui.style(title, "yel"))
                        ui.table(["entity"] + list(names), [[x] + [round(by[x][k], 1) for k in names] for x in xs[:5]])
                if not got ^ set(truth):
                    ui.say("Nothing missed and nothing wrongly flagged here. Fire it.", "grn")
            elif s == "fire":
                if not on(rules):
                    ui.say("Set at least one threshold first.", "yel")
                    continue
                if ui.ANIM:
                    ui.radar("detector live")
                res = []
                for seed in RANGES:
                    v = worlds.build(j["world"], seed)
                    got = hits(features(job, seed), rules)
                    res.append((seed,) + sqlops.score_entities(got, [x for k in j["truth"] for x in v.truth[k]]) + (sqlops.explain(got, v), {}))
                show(res)
                f1 = min(x[3] for x in res)
                ui.say("Scored on your worst range: F1 %.2f. A tuned rule earns up to half of %d XP. Write it in Python for the rest." % (f1, j["xp"]), "b")
                award(store, job, f1, True)
            elif s == "python":
                for ln in source(job, rules).split("\n"):
                    ui.out("  " + ln)
                p = home() / "forge" / (job + "-rule.py")
                p.write_text(source(job, rules), "utf-8")
                ui.say("Saved as %s" % p, "grn")
            else:
                ui.say("Use a feature name with >= or <= and a number, or a feature name and off.", "yel")


# ---------------------------------------------------------------- the bench
RANGES = ["range-a", "range-b", "range-c"]    # fixed, so scores compare between operators. Players are not shown them.


def starter(job, path, sample):
    j, w = JOBS[job], worlds.build(JOBS[job]["world"], "practice")
    cols = "\n".join("  %s: %s" % (t, ", ".join(c for c, _ in w.schema[t])) for t in j["tables"])
    path.write_text(TEMPLATE.format(title=j["title"], want=j["want"], cols=cols, sample=str(sample).replace("\\", "/")), "utf-8")


def bench(store, k):
    j, d = JOBS[k], home() / "forge"
    d.mkdir(parents=True, exist_ok=True)
    path, sample = d / (k + ".py"), home() / "evidence" / ("forge-" + j["world"])
    if not (sample / "evidence.db").exists():
        worlds.build(j["world"], "practice").export(sample)
    if not path.exists():
        starter(k, path, sample)
    ui.box(j["title"], ui.wrap("Write detect(tables) so it returns " + j["want"], ui.width() - 4))
    ui.say("Your file:       %s" % path, "grn")
    ui.say("Sample evidence: %s" % sample, "gry")
    ui.say("edit   open the file in your editor        columns  the fields you get\ntest   run it on the sample                fire     run it for score on hidden data\ntune   build a rule from thresholds first   reset    start again from the template", "gry")
    while True:
        a = ui.ask("edit, test, fire, tune, columns, reset, or back").lower()
        if a == "edit":
            ui.edit(path)
        elif a == "tune":
            try:
                tune(store, k)
            except ui.Back:
                pass
        elif a == "columns":
            w = worlds.build(j["world"], "practice")
            for t in j["tables"]:
                ui.out("  " + ui.style(t, "cyn", "b"))
                for c, v in w.dicts(t)[0].items():
                    ui.out("    %s %s" % (c.ljust(16), ui.style(repr(v)[:ui.width() - 24], "gry")))
        elif a == "reset":
            if ui.ask("Your code is kept as %s.old.py. Type yes to reset" % k).lower() == "yes":
                os.replace(path, d / (k + ".old.py"))
                starter(k, path, sample)
                ui.say("Back to the template.", "grn")
        elif a in ("test", "fire"):
            if ui.ANIM:
                ui.radar("detector live")
            res, err = evaluate(k, path, ["practice"] if a == "test" else RANGES)
            show(res)
            if err:
                ui.say(err, "red")
            elif a == "fire":
                f1 = min(x[3] for x in res)
                copied = MARK in path.read_text("utf-8", "replace")
                ui.say("Scored on your worst range: F1 %.2f%s" % (f1, ". This file is an exported rule, so it earns the tuned half." if copied else ""), "b")
                award(store, k, f1, copied)


def play(store, job=None):
    while True:
        def note(n):
            own, rule = store.d["forgePy"].get(n), store.d["forge"].get(n)
            return ", ".join(x for x in (own is not None and "Python F1 %.2f" % own, rule is not None and "rule F1 %.2f" % rule) if x) or "%d XP" % JOBS[n]["xp"]
        k = job or ui.menu("DETECTION FORGE", [(n, j["title"], note(n)) for n, j in JOBS.items()])
        try:
            bench(store, k)
        except ui.Back:
            if job:
                return
