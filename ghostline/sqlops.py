"""Read-only SQL console and result scoring."""
import csv, re, sqlite3, time
from . import ui
from .store import home

HELP = """End a query with ;  and it runs. Tab completes table and column names.
.tables   .schema     what is in the data      .peek <table>        look at the first 50 rows
.sort <col> [desc]    reorder the last result  .more                the next 30 rows
.history  .run <n>    earlier queries          .edit                last query in your editor
.save [name]          last result as CSV       .export              all evidence as CSV + SQLite
.brief                show the question        back                 leave"""
KEYWORDS = ("SELECT FROM WHERE GROUP BY HAVING ORDER LIMIT JOIN LEFT ON USING WITH AS AND OR NOT IN IS NULL LIKE BETWEEN CASE WHEN THEN ELSE END DISTINCT UNION ALL "
            "EXCEPT INTERSECT DESC ASC OVER PARTITION EXISTS CAST INTEGER REAL TEXT").split()
FUNCTIONS = "COUNT SUM AVG MIN MAX LAG LEAD ROW_NUMBER RANK DENSE_RANK ROUND ABS LENGTH SUBSTR INSTR REPLACE LOWER UPPER TRIM COALESCE IFNULL NULLIF DATE DATETIME TIME STRFTIME GROUP_CONCAT".split()


def lock(con, seconds=8):
    """Only SELECT, and never longer than a few seconds: a typo should not freeze the game."""
    ok = {sqlite3.SQLITE_SELECT, sqlite3.SQLITE_READ, sqlite3.SQLITE_FUNCTION, getattr(sqlite3, "SQLITE_RECURSIVE", 33)}
    con.set_authorizer(lambda a, x, y, d, t: sqlite3.SQLITE_OK if a in ok and y != "load_extension" else sqlite3.SQLITE_DENY)
    state = {"end": 0}
    con.set_progress_handler(lambda: 1 if time.time() > state["end"] else 0, 20000)

    def run(q, cap=200000):
        state["end"] = time.time() + seconds
        cur = con.execute(q)
        rows = cur.fetchmany(cap)
        return [c[0] for c in cur.description or []], rows
    return run


def score_entities(got, truth):
    got, truth = set(map(str, got)), set(map(str, truth))
    tp = len(got & truth)
    p, r = (tp / len(got) if got else 0.0), (tp / len(truth) if truth else 0.0)
    return p, r, (2 * p * r / (p + r) if p + r else 0.0)


def explain(got, world):
    """Name the look-alikes the player flagged, so a miss teaches something."""
    got, notes = set(map(str, got)), []
    for name, ids in world.decoys.items():
        n = len(got & set(map(str, ids)))
        if n:
            notes.append("%d of your results %s a benign look-alike: %s." % (n, "is" if n == 1 else "belong to", name.replace("_", " ")))
    return notes


def _norm(v, tol):
    if isinstance(v, bool):
        v = int(v)
    if isinstance(v, (int, float)):
        return float(v)
    return str(v)


def same_result(a, b, ordered=False, tol=0):
    if len(a) != len(b) or (a and len(a[0]) != len(b[0])):
        return False
    key = lambda row: [(0, "", x) if isinstance(x, float) else (1, x, 0) for x in row]
    A, B = [[_norm(v, tol) for v in r] for r in a], [[_norm(v, tol) for v in r] for r in b]
    if not ordered:
        A, B = sorted(A, key=key), sorted(B, key=key)
    for r, s in zip(A, B):
        for x, y in zip(r, s):
            if isinstance(x, float) and isinstance(y, float):
                if abs(x - y) > max(tol, 1e-6):
                    return False
            elif x != y:
                return False
    return True


def schema(world):
    for t, cols in world.schema.items():
        ui.out("  " + ui.style(t, "b", "cyn") + ui.style("  %d rows  " % len(world.rows[t]), "gry") + world.notes[t])
        ui.say(", ".join(c for c, _ in cols), "grn", indent="     ")


_RX = re.compile(r"(--[^\n]*)|('(?:[^']|'')*'?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)")
_past = {}


def paint(sql):
    """Colour a query for display."""
    def one(m):
        w = m.group().upper()
        c = "gry" if m[1] else "yel" if m[2] else "mag" if m[3] else "red" if w in KEYWORDS else "cyn" if w in FUNCTIONS else None
        return ui.style(m.group(), c) if c else m.group()
    return _RX.sub(one, sql)


def show(sql, indent="     "):
    for ln in sql.split("\n"):
        ui.out(indent + paint(ln))


class Console:
    """Interactive loop over one world.

    on_submit(columns, rows, sql) returns True when the challenge is finished. extra maps a command name to a
    function of its argument, which ends the loop by returning True. pins is a list to pin evidence into, and
    on_pin is called after it changes. With relaxed=True an empty line leaves, as lessons do.
    """

    def __init__(self, world, question=None, on_submit=None, on_hint=None, on_export=None, extra=None, pins=None, on_pin=None, relaxed=False, key=None):
        self.w, self.question, self.on_submit, self.on_hint, self.on_export = world, question, on_submit, on_hint, on_export
        self.extra, self.pins, self.on_pin, self.relaxed = extra or {}, pins, on_pin, relaxed
        self.con = world.db()
        self.exec = lock(self.con)
        self.last, self.view, self.at = None, [], 0
        self.past = _past.setdefault(key or (world.kind, world.seed), [])

    def words(self):
        cmds = ["." + n[4:] for n in dir(self) if n.startswith("cmd_")] + ["." + k for k in self.extra]
        return list(self.w.schema) + [c for cols in self.w.schema.values() for c, _ in cols] + KEYWORDS + FUNCTIONS + sorted(cmds)

    # ---------------------------------------------------------------- results
    def page(self):
        cols, rows = list(self.last[0]), [tuple(r) for r in self.view[self.at:]]
        if self.pins is not None:            # numbered rows, with a star on what is pinned already
            have = set(self.pins)
            cols, rows = ["row"] + cols, [("%d%s" % (n, "*" if have & set(map(str, r)) else ""),) + r for n, r in enumerate(rows, self.at + 1)]
        ui.table(cols, rows, more=".more, or add LIMIT")

    def query(self, q):
        q = q.strip()
        if q in self.past:
            self.past.remove(q)
        self.past.append(q)
        del self.past[:-20]
        try:
            cols, rows = self.exec(q)
            self.last, self.view, self.at = (cols, rows, q), list(rows), 0
            if rows:
                self.page()
            ui.out(ui.style("  %d row%s" % (len(rows), "" if len(rows) == 1 else "s"), "gry"))
            return True
        except sqlite3.OperationalError as e:
            ui.say("Query stopped after 8 seconds. Filter earlier or aggregate." if "interrupt" in str(e) else "SQL error: %s" % e, "red")
        except sqlite3.DatabaseError as e:
            ui.say("The evidence is read-only: SELECT and WITH only." if "authoriz" in str(e) or "prohibited" in str(e) else "SQL error: %s" % e, "red")
        except (sqlite3.Warning, ValueError) as e:
            ui.say("One statement at a time. %s" % e, "red")

    def column(self, name):
        """A column of the last result by name or number, or None."""
        cols = [c.lower() for c in self.last[0]]
        if name.lower() in cols:
            return cols.index(name.lower())
        return int(name) - 1 if name.isdigit() and 0 < int(name) <= len(cols) else None

    # ---------------------------------------------------------------- commands
    def cmd_tables(self, a):
        ui.say("  ".join(self.w.schema), "cyn")

    def cmd_schema(self, a):
        schema(self.w)

    def cmd_brief(self, a):
        ui.say(self.question or "Look around freely.", "wht")

    def cmd_hint(self, a):
        if self.on_hint:
            self.on_hint()
        else:
            ui.say("No hints here.", "gry")

    def cmd_export(self, a):
        if self.on_export:
            self.on_export()
        else:
            d = home() / "evidence" / re.sub(r"[^a-z0-9-]+", "-", ("%s-%s" % (self.w.kind, self.w.seed)).lower())
            self.w.export(d)
            ui.say("Evidence written to %s" % d, "grn")

    def cmd_submit(self, a):
        if not self.on_submit:
            ui.say("Nothing to submit here. This one is for looking around.", "gry")
        elif not self.last:
            ui.say("Run a query first, then .submit its result.", "yel")
        else:
            return self.on_submit(*self.last)

    def cmd_peek(self, a):
        t = next((t for t in self.w.schema if t == a.lower()), None)
        if t:
            self.query("SELECT * FROM %s LIMIT 50" % t)
        else:
            ui.say("Which table? " + ", ".join(self.w.schema), "yel")

    def cmd_history(self, a):
        for i, q in enumerate(self.past, 1):
            ui.out(ui.style("  %2d  " % i, "gry") + paint(" ".join(q.split())[:ui.width() - 8]))
        ui.say("Run one again with .run <number>." if self.past else "Queries you run are listed here.", "gry")

    def cmd_run(self, a):
        if a.isdigit() and 0 < int(a) <= len(self.past):
            q = self.past[int(a) - 1]
            show(q)
            self.query(q)
        else:
            ui.say("Give a number from .history, like: .run 2", "yel")

    def cmd_edit(self, a):
        d = home()
        d.mkdir(parents=True, exist_ok=True)
        p = d / "query.sql"
        p.write_text((self.past[-1] if self.past else "SELECT ") + "\n", "utf-8")
        if not ui.edit(p):
            ui.ask("Enter when you have saved it")
        q = p.read_text("utf-8-sig").strip()
        if q and q != "SELECT":
            show(q)
            self.query(q)

    def need(self):
        if not self.last or not self.last[1]:
            ui.say("Run a query first.", "yel")
            return True

    def cmd_sort(self, a):
        if self.need():
            return
        w = a.split()
        j = self.column(w[0]) if w else None
        if j is None:
            ui.say("Sort by one of: " + ", ".join(self.last[0]), "yel")
            return
        num = lambda x: isinstance(x, (int, float))
        # The answer you submit keeps the order of your query. Only the view changes.
        self.view = sorted(self.last[1], key=lambda r: (r[j] is None, not num(r[j]), r[j] if num(r[j]) else 0, str(r[j])), reverse=len(w) > 1 and w[1].lower().startswith("d"))
        self.at = 0
        self.page()

    def cmd_more(self, a):
        if self.need():
            return
        if self.at + 30 >= len(self.view):
            ui.say("That was the last row.", "gry")
        else:
            self.at += 30
            self.page()

    def cmd_save(self, a):
        if self.need():
            return
        d = home() / "results"
        d.mkdir(parents=True, exist_ok=True)
        p = d / ((re.sub(r"[^\w-]+", "-", a).strip("-")[:40] or "result") + ".csv")
        with open(p, "w", newline="", encoding="utf-8") as f:
            csv.writer(f).writerows([self.last[0]] + self.view)
        ui.say("%d rows written to %s" % (len(self.view), p), "grn")

    def loop(self):
        ui.out(ui.style("  SQL console. ", "grn", "b") + ui.style("Enter to go on, or " + ("press the up arrow to change the query" if ui.readline else ".edit to change the query") if self.relaxed else ".schema to look around, .help for commands" + (", .submit to answer" if self.on_submit else ""), "gry"))
        buf = ""
        with ui.completing(self.words, "sql"):
            while True:
                try:
                    line = ui.ask("...>" if buf else "sql>", allow_back=not buf)
                except ui.Back:
                    if buf:
                        buf = ""
                        continue
                    raise
                if not line:
                    if self.relaxed and not buf:
                        return
                    continue
                cmd, _, arg = line.partition(" ")
                if not buf and (cmd.startswith(".") or line.lower() in ("hint", "submit", "help") or line.lower() in self.extra):
                    name = cmd.lower().lstrip(".")
                    fn = self.extra.get(name) or getattr(self, "cmd_" + name, None)
                    if not fn or name.startswith("pin") and self.pins is None:
                        ui.say(HELP + self.more_help(), "gry")
                    elif fn(arg.strip()):
                        return True
                    continue
                buf = (buf + "\n" + line).strip()
                if buf.endswith(";"):
                    q, buf = buf, ""
                    self.query(q)

    def more_help(self):
        have = [("submit", self.on_submit, "submit the last result as your answer"), ("hint", self.on_hint, "the next hint (costs XP)"), ("skip", "skip" in self.extra, "show one solution, for 0 XP"), ("learn", "learn" in self.extra, "the lesson behind this question")]
        return "".join("\n.%s %s" % (n.ljust(20), t) for n, on, t in have if on)


def console(world, question=None, on_submit=None, on_hint=None, on_export=None, extra=None):
    c = Console(world, question, on_submit, on_hint, on_export, extra)
    try:
        return c.loop()
    finally:
        c.con.close()
