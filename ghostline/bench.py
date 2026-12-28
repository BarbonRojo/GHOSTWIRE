"""Case bench: query, pin, link and write from one prompt."""
import re
from . import cases, sqlops, techniques, ui, worlds

# table, entity column, detail column, name, and whether the detail counts only when it is pinned itself
LINKS = dict(
    llmapi=[("accounts", "account_id", "payment_fp", "payment"), ("accounts", "account_id", "signup_ip", "signup address"), ("requests", "account_id", "ja4", "client"),
            ("requests", "account_id", "ip", "address"), ("requests", "account_id", "prompt_tpl", "template"), ("requests", "account_id", "session_id", "session", 1)],
    enclave=[("conn", "src", "dst", "flows"), ("dns", "src", "query", "query", 1), ("dns", "query", "answer", "resolves to", 1), ("auth", "src", "dst", "logon"), ("auth", "user", "src", "logon from"), ("modbus", "src", "dst", "Modbus")],
    social=[("posts", "handle", "url", "link"), ("posts", "handle", "client", "client"), ("accounts", "handle", "signup_client", "signup client")],
    market=[("users", "handle", "pgp_fp", "PGP key"), ("users", "handle", "contact", "contact"), ("listings", "handle", "wallet", "wallet"), ("listings", "handle", "escrow_wallet", "escrow")])


def links(w, pins):
    """Details shared by pinned values: rarest first. Each has id, name, to (pins), all (how many have it) and of (out of)."""
    mine, hubs = set(pins), {}
    for t, a, b, name, *only in LINKS[w.kind]:
        cs = [c for c, _ in w.schema[t]]
        i, j, have, pop = cs.index(a), cs.index(b), {}, len({r[cs.index(a)] for r in w.rows[t]})
        for r in w.rows[t]:
            x, y = ("" if v is None else str(v) for v in (r[i], r[j]))
            if x and y:
                have.setdefault(y, {})[x] = 1
        for y, xs in have.items():
            hit = [x for x in xs if x in mine]
            if not hit or y not in mine and (only or len(hit) < 2):
                continue
            h = hubs.setdefault(y, dict(id=y, name=name, all=0, of=1, to={}))
            if len(xs) >= h["all"]:
                h.update(all=len(xs), of=pop, name=name)
            h["to"].update(dict.fromkeys(hit, 1))
    return sorted(hubs.values(), key=lambda h: (h["all"] / h["of"], -len(h["to"])))[:26]


def chart(w, pins):
    pins = pins[:60]
    if len(pins) < 2:
        ui.say("Pin two or more results first. The chart shows which details they share, and how many others share them too.", "gry")
        return
    H = links(w, pins)
    if not H:
        ui.say("Your pins share nothing in this data. That is a finding too.", "cyn")
        return
    cut = lambda s, n: s if len(s) <= n else s[:n // 2 - 1] + "~" + s[-(n - n // 2):]
    hue = lambda h: "red" if h["all"] <= h["of"] * .2 else "gry"
    lw, name = min(24, max(map(len, pins))), "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    ui.out()
    ui.out("  " + " " * lw + "  " + " ".join(ui.style(name[i], hue(h), "b") for i, h in enumerate(H)))
    for p in pins:
        ui.out("  " + cut(p, lw).ljust(lw) + "  " + " ".join(ui.style("●", hue(h)) if p in h["to"] else ui.style("·", "gry") for h in H))
    ui.out()
    room = min(ui.width() - 48, max(len(h["id"]) for h in H))
    for i, h in enumerate(H):
        ui.out("  %s  %s %s  %s" % (ui.style(name[i], hue(h), "b"), h["name"].ljust(14), cut(h["id"], room).ljust(room), "%d of your pins, %d of %d overall" % (len(h["to"]), h["all"], h["of"])))
    ui.say("Red: at most one in five have it. Grey: common. Rare is a lead, not proof: check who else is behind it.", "gry")


# ---------------------------------------------------------------- the report file
def section(name):
    """The report section that a few typed letters stand for."""
    n = name.strip().lower()
    hit = [s for s, _ in cases.SECTIONS if n and s.lower().startswith(n)] or [s for s, _ in cases.SECTIONS if n and n in s.lower()]
    return hit[0] if len(hit) == 1 else None


def add(text, name, lines):
    """Return the report with lines added at the end of one section. Everything else stays as it is."""
    m = re.search(r"(?im)^##[ \t]+%s[ \t]*#*[ \t]*$" % re.escape(name), text)
    block = "\n".join(lines)
    if not m:
        return text.rstrip() + "\n\n## %s\n%s\n" % (name, block)
    nx = re.search(r"(?m)^##[ \t]", text[m.end():])
    end = m.end() + nx.start() if nx else len(text)
    body = text[m.end():end].rstrip()
    return text[:m.end()] + body + "\n" + block + "\n" + ("\n" + text[end:] if nx else "")


def used(text, pin):
    return cases.has(cases.strip(text), pin)


class Bench(sqlops.Console):
    """The SQL console with evidence and report commands added."""

    def __init__(self, cid):
        self.cid, m = cid, cases.meta(cid)
        super().__init__(worlds.build(cases.CASES[m["kind"]]["world"], "case:" + m["seed"]), cases.CASES[m["kind"]]["ask"], pins=m.setdefault("pins", []), key="case:" + cid)

    def words(self):
        return super().words() + self.pins + [s for s, _ in cases.SECTIONS]

    def more_help(self):
        return """
.pin <row> [col]      pin a result as evidence  .pin all [col]      pin a whole column
.pin <value>          pin a value by name       .pins  .unpin <..>  list, remove (or .unpin all)
.links                what your pins share      .board              pins beside the report
.write <section>      type into the report      .add <section>      add pins, like: .add indicators
.tech <words or ID>   find or add a technique   .check              draft check, no answers"""

    def keep(self):
        m = cases.meta(self.cid)            # read again: a review may have been saved since
        m["pins"] = self.pins
        cases.save_meta(self.cid, m)
        ui.say("%d pinned." % len(self.pins), "cyn")

    @property
    def report(self):
        return cases.folder(self.cid) / "REPORT.md"

    def read(self):
        return self.report.read_text("utf-8-sig")

    def exists(self, v):
        return any(str(x) == v for rows in self.w.rows.values() for r in rows for x in r)

    def cmd_pin(self, a):
        """Rows are numbered in the result, so .pin 3 takes row 3."""
        words, vals = a.split(), None
        if self.view and words and (words[0] == "all" or words[0].isdigit() and 0 < int(words[0]) <= len(self.view)):
            j = self.column(words[1]) if len(words) > 1 else 0
            if j is None:
                ui.say("Which column? " + ", ".join(self.last[0]), "yel")
                return
            vals = [r[j] for r in (self.view if words[0] == "all" else [self.view[int(words[0]) - 1]])]
        elif a and self.exists(a) and not (self.view and a.isdigit()):    # a number means a row
            vals = [a]
        if vals is None:
            ui.say("Pin a row by its number, like .pin 3 or .pin 3 payment_fp, a whole column with .pin all, or a value that is in the evidence.", "yel")
            return
        if len(vals) > 500:
            ui.say("That is %d values. Narrow the query to what you would put in a report." % len(vals), "yel")
            return
        for v in vals:
            if v is not None and str(v) and str(v) not in self.pins:
                self.pins.append(str(v))
        self.keep()

    def cmd_unpin(self, a):
        n = len(self.pins)
        if a == "all":
            self.pins[:] = []
        elif a.isdigit() and a not in self.pins and 0 < int(a) <= n:
            del self.pins[int(a) - 1]
        elif a in self.pins:
            self.pins.remove(a)
        if len(self.pins) == n:
            ui.say("Give a value or its number from .pins, or: .unpin all", "yel")
        else:
            self.keep()

    def cmd_pins(self, a):
        text = self.read()
        for i, p in enumerate(self.pins, 1):
            ui.out("  %s %s %s" % (ui.style("%3d" % i, "gry"), p, ui.style("in the report", "grn") if used(text, p) else ""))
        if not self.pins:
            ui.say("Nothing pinned. Run a query, then .pin 1", "gry")

    def cmd_links(self, a):
        chart(self.w, self.pins)

    def cmd_board(self, a):
        text = self.read()
        body = cases.sections(text)
        left = [ui.style("  EVIDENCE  %d pinned" % len(self.pins), "b", "wht"), ""]
        for p in self.pins[:24]:
            left.append("  " + (ui.style("✓ ", "grn") if used(text, p) else ui.style("○ ", "gry")) + (p if len(p) <= 40 else p[:39] + "~"))
        if len(self.pins) > 24:
            left.append(ui.style("  and %d more, see .pins" % (len(self.pins) - 24), "gry"))
        if not self.pins:
            left.append(ui.style("  Run a query, then .pin 1", "gry"))
        right = [ui.style("  REPORT", "b", "wht"), ""]
        for s, _ in cases.SECTIONS:
            t = " ".join(body.get(s.lower(), "").split())
            right.append("  %s %s %s" % (ui.style("●", "cyn") if t else ui.style("○", "gry"), s.ljust(24), ui.style("%d words" % len(cases.words(t)) if t else "empty", "gry")))
            if t:
                right.append(ui.style("      " + (t if len(t) <= 44 else t[:43] + "~"), "gry"))
        ui.out()
        ui.columns(left, right)

    def which(self, a, what):
        s = section(a)
        if not s:
            ui.say("Which section? %s  Like: %s" % (", ".join(n for n, _ in cases.SECTIONS) + ".", what), "yel")
        return s

    def put(self, name, lines):
        self.report.write_text(add(self.read(), name, lines), "utf-8")
        ui.say("Added to %s." % name, "grn")

    def cmd_write(self, a):
        s = self.which(a, ".write bottom line")
        if not s:
            return
        body = cases.sections(self.read()).get(s.lower(), "").strip()
        ui.say(dict(cases.SECTIONS)[s], "gry")
        if body:
            ui.say(body)
        ui.say("Type your text. A line with only a full stop saves it. To change old text, use Write the report on the case page.", "gry")
        buf = []
        with ui.completing(None, "write"):         # prose: a line that ends in ? is a question, not a lookup
            while True:
                try:
                    ln = ui.ask("|", allow_back=not buf)
                except ui.Back:
                    return
                if ln == ".":
                    break
                buf.append(ln)
        while buf and not buf[-1]:
            buf.pop()
        if buf:
            self.put(s, buf)

    def cmd_add(self, a):
        s = self.which(a, ".add indicators")
        if s:
            text = self.read()
            new = [p for p in self.pins if not used(text, p)]
            if new:
                self.put(s, ["- " + p for p in new])
                ui.say("%d added. Keep only what you would act on: a benign ID in Indicators costs points." % len(new), "gry")
            else:
                ui.say("Every pin is already in the report." if self.pins else "Nothing pinned yet.", "gry")

    def cmd_tech(self, a):
        m = techniques.ID.fullmatch(a.strip())
        if m:
            i = techniques.current(m[1].upper())
            name, st, _ = techniques.get(i)
            if st == "unknown":
                ui.say("%s is not a known technique." % i, "yel")
                return
            if i != m[1].upper():
                ui.say("%s was replaced by %s." % (m[1].upper(), i), "yel")
            self.put("Techniques", ["- %s %s: " % (i, name)])
            ui.say("Say next to it what in the evidence shows it.", "gry")
            return
        hits = techniques.find(a) if a else []
        for i, n in hits:
            ui.out("   " + ui.style(i.ljust(15), "cyn") + n)
        ui.say("Add one with its ID, like: .tech %s" % hits[0][0] if hits else "Try: .tech valid accounts", "gry")

    def cmd_check(self, a):
        draft(self.cid)

    def cmd_submit(self, a):
        ui.say("Answers go in the report here. Write it, then submit from the case page.", "yel")


def draft(cid):
    """Style and structure only: a draft check must not leak which findings are right."""
    g = cases.grade(cid)
    for n, p, mx in g["parts"]:
        if n in ("Structure", "Calibration", "Bottom line", "Length", "Uses the evidence", "Leads to action"):
            ui.out("  %s %s %g/%d" % (n.ljust(18), ui.bar(p / mx, 24), p, mx))
    for n in g["notes"]:
        if n.startswith(("Bottom line", "No ", "Likelihood", "Vague", "Empty")) or "words" in n or " is revoked" in n or "not a real ID" in n:
            ui.say("- " + n, "yel")


def open_bench(cid):
    b = Bench(cid)
    ui.say(b.question)
    ui.say("Find it, .pin it, .links it, then .write it. Everything is listed under .help", "gry")
    try:
        b.loop()
    finally:
        b.con.close()
