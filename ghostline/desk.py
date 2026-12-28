"""Case desk screens: open, investigate, write, submit, review."""
from pathlib import Path
from . import bench, cases, engine, reviewer, ui
from .store import today


def show_grade(g, title="OBJECTIVE CHECKS"):
    ui.out()
    ui.out(ui.style("  %s  %d/100" % (title, g["score"]), "b", "wht"))
    for n, p, m in g["parts"]:
        ui.fill(n.ljust(18), 0, p / m, 24)
        ui.out("  %s %s %5.1f / %d" % (n.ljust(18), ui.bar(p / m, 24, "grn" if p / m >= .7 else "yel" if p / m >= .4 else "red"), p, m))
    for n in g["notes"]:
        ui.say("- " + n, "yel")


def submit(store, cid):
    path = cases.folder(cid) / "REPORT.md"
    text = path.read_text("utf-8-sig")
    m = cases.meta(cid)
    drill = m["kind"] in cases.DRILLS
    if len(cases.words(cases.strip(text))) < (15 if drill else 60):
        ui.say("The report is almost empty. Write it first: %s" % path, "yel")
        return
    first = not m["submitted"]
    if first and not ui.yes("Your first submission is the one that counts for XP. Submit now?"):
        return
    g = cases.grade(cid, text)
    ui.spinner("checking claims against the evidence", 1.2)
    show_grade(g)
    pk = cases.folder(cid) / "REVIEW_PACKET.md"
    pk.write_text(cases.packet(cid, text, g), "utf-8")
    m.update(submitted=m["submitted"] or today(), sha=cases.sha(text), auto=g["score"] if first else m["auto"], last=g["score"])
    cases.save_meta(cid, m)
    if first:
        full = 80 if drill else cases.CASES[m["kind"]]["xp"]
        # Half the XP rides on the objective checks, half on the review.
        engine.gain(store, full // 2 * g["score"] // 100, ["writing"] if drill else cases.CASES[m["kind"]]["skills"], "Report " + cid)
        if not drill:
            engine.unlock(store, "report1")
            if g["score"] >= 60 and not g["false_positives"]:
                engine.unlock(store, "no_fp")
        store.d["reports"].append([today(), cid, g["score"], None])
        store.save()
    else:
        ui.say("Revision scored. It earns no objective XP, but it can still be reviewed.", "gry")
    ui.box("NEXT: ANALYST REVIEW", ["Review packet: %s" % pk, "", "Give that file to Claude in any chat and ask for a review. Then choose 'verdict' here", "and paste the reply. The packet holds the answer key, so read it only after you submit."], "mag")


def apply_verdict(store, cid, v):
    m = cases.meta(cid)
    if v["case_id"] != cid:
        raise ValueError("This verdict is for %s, not %s." % (v["case_id"], cid))
    if v.get("report_sha") != m.get("sha"):
        raise ValueError("This verdict is for a different version of the report. Submit again and get a new review.")
    an = round(sum(v["scores"][k] for k, _ in cases.RUBRIC) / (10 * len(cases.RUBRIC)) * 100)
    final = round((m["last"] + an) / 2)
    ui.out()
    ui.out(ui.style("  ANALYST REVIEW  %d/100" % an, "b", "wht"))
    for k, _ in cases.RUBRIC:
        s = v["scores"][k]
        ui.out("  %s %s %4g / 10" % (k.replace("_", " ").ljust(18), ui.bar(s / 10, 24, "grn" if s >= 7 else "yel" if s >= 5 else "red"), s))
    lst = lambda x: [str(i) for i in x] if isinstance(x, list) else [str(x)] if x else []
    ui.say(ui.clean(v.get("summary", "")), "wht")
    for t, k, c in (("Strengths", "strengths", "grn"), ("Fix next", "fixes", "yel"), ("Rewrite", "rewrite", "cyn"), ("Be ready to answer", "interview_question", "mag")):
        if lst(v.get(k)):
            ui.out(ui.style("  " + t, c, "b"))
            for x in lst(v[k]):
                ui.say("- " + ui.clean(x), indent="    ")
    ui.box("FINAL GRADE  %s  %d/100" % (cases.letter(final), final), ["Objective checks %d, analyst review %d" % (m["last"], an)], "grn" if final >= 80 else "yel")
    drill = m["kind"] in cases.DRILLS
    paid = m.get("paid", 0)
    due = (80 if drill else cases.CASES[m["kind"]]["xp"]) // 2 * an // 100
    if due > paid:                      # a better revision pays only the difference
        engine.gain(store, due - paid, ["writing"], "Review " + cid)
    m.update(review=an, final=max(final, m.get("final", 0)), paid=max(due, paid), verdict=v)
    cases.save_meta(cid, m)
    for r in store.d["reports"]:
        if r[1] == cid:
            r[3] = m["final"]
    if final >= 90 and not drill:
        engine.unlock(store, "report_a")
    store.save()


def paste_verdict(store, cid):
    ui.say("Paste the reply, or type the path of a file that holds it. Finish with a line that says END.", "gry")
    buf = []
    while True:
        s = ui.ask("|", allow_back=not buf)
        if not buf and s and len(s) < 400 and not s.startswith(("{", "`")) and Path(s.strip('"')).expanduser().is_file():
            buf = [Path(s.strip('"')).expanduser().read_text("utf-8-sig")]
            break
        if s.upper() == "END":
            break
        buf.append(s)
    try:
        apply_verdict(store, cid, cases.read_verdict("\n".join(buf)))
    except ValueError as e:
        ui.say(str(e), "red")


def live(store, cid):
    if not reviewer.available():
        ui.say("Live review needs the Claude SDK:  pip install anthropic   and your own API credentials. The packet file works without either.", "yel")
        return
    if not reviewer.MODEL:
        ui.say(reviewer.NO_MODEL, "yel")
        return
    pk = cases.folder(cid) / "REVIEW_PACKET.md"
    ui.say("This sends your report and the answer key to the Claude API (%s) on your account, which costs a small amount." % reviewer.MODEL, "yel")
    ui.say("Send only GHOSTLINE's synthetic cases. Never paste real mission, customer or government data into a report here.", "yel")
    if not ui.yes("Send it?"):
        return
    ui.say("Waiting for the reviewer. This can take a minute or two.", "gry")
    try:
        apply_verdict(store, cid, reviewer.review(pk.read_text("utf-8")))
    except (RuntimeError, ValueError) as e:
        ui.say(str(e), "red")


def work(store, cid):
    m = cases.meta(cid)
    d = cases.folder(cid)
    drill = m["kind"] in cases.DRILLS
    ui.box(cid, ui.wrap(cases.DRILLS[m["kind"]]["prompt"] if drill else cases.CASES[m["kind"]]["ask"], ui.width() - 4) + ["", "Folder: %s" % d])
    if drill:
        for f in cases.DRILLS[m["kind"]]["facts"]:
            ui.say("- " + f, "cyn")
    while True:
        m = cases.meta(cid)
        items = [] if drill else [("evidence", "Case bench", "query, pin, link and write; %d pinned" % len(m.get("pins", [])))]
        items += [("write", "Write the report", "opens REPORT.md in your editor"), ("check", "Check my draft", "style and structure only, no answers"),
                  ("submit", "Submit", "submitted %s" % m["submitted"] if m["submitted"] else "scored against ground truth")]
        if m["submitted"]:
            items += [("verdict", "Import a review", "paste Claude's reply"), ("live", "Live review", "Claude API, optional")]
        a = ui.menu("CASE " + cid + ("   final %s %d" % (cases.letter(m["final"]), m["final"]) if m.get("final") else ""), items)
        if a == "evidence":
            try:
                bench.open_bench(cid)
            except ui.Back:
                pass
        elif a == "write":
            ui.edit(d / "REPORT.md")
        elif a == "check":
            bench.draft(cid)
        elif a == "submit":
            submit(store, cid)
        elif a == "verdict":
            paste_verdict(store, cid)
        elif a == "live":
            live(store, cid)


def start(store, kind, crew=None):
    """Open one operation or drill by its key."""
    if kind in cases.CASES:
        ui.radar("collecting evidence")
    work(store, cases.open_case(kind, crew if kind in cases.CASES else None))


def desk(store, crew=None):
    while True:
        a = ui.menu("CASE DESK", [("new", "Open a new case", "full investigation and report"), ("drill", "Writing drill", "one page or less, 10 minutes"), ("open", "Continue a case", "%d on file" % len(cases.list_cases()))])
        try:
            if a == "open":
                cs = cases.list_cases()
                if not cs:
                    ui.say("No cases yet.", "gry")
                    continue
                cid = ui.menu("CASES", [(c, c, "final %d" % m["final"] if m.get("final") else "submitted" if m["submitted"] else "open") for c, m in cs[:20]])
                work(store, cid)
            elif a == "new":
                start(store, ui.menu("OPERATIONS", [(k, c["title"], "%s, up to %d XP" % (engine.LEVEL[c["level"]], c["xp"])) for k, c in cases.CASES.items()]), crew)
            else:
                start(store, ui.menu("DRILLS", [(k, x["title"], "%d words" % x["limit"]) for k, x in cases.DRILLS.items()]))
        except ui.Back:
            continue
