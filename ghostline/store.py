"""Profile, XP, ranks, badges, spaced repetition. One JSON file per operator."""
import datetime as dt, json, os, re, tempfile
from pathlib import Path

RANKS = [(0, "Static"), (300, "Watchfloor Rookie"), (800, "Log Whisperer"), (1600, "Trace Hunter"),
         (2800, "Pivot Specialist"), (4400, "Cluster Breaker"), (6500, "Ghost Tracker"),
         (9000, "Threat Investigator"), (12500, "Lead Investigator"), (17000, "GHOSTLINE Legend")]

# Skill -> why it is here. Weighting follows the gap table in the TCI readiness roadmap.
SKILLS = {
    "sql": "SQL for abuse detection",
    "python": "Python detection engineering",
    "abuse": "LLM misuse patterns",
    "darkweb": "Underground tracking and OPSEC",
    "io": "Influence operations and CIB",
    "hunt": "Hunting, network and OT response",
    "tradecraft": "Analytic tradecraft",
    "frameworks": "ATT&CK, ATLAS, Diamond",
    "writing": "Threat writing and calibration",
}
MASTERY = 1200      # skill XP that reads as 100%

BADGES = {
    "first_blood": ("First Trace", "Clear your first challenge"),
    "streak3": ("Warm Console", "3-day streak"),
    "streak7": ("Watch Stander", "7-day streak"),
    "streak30": ("Never Off Shift", "30-day streak"),
    "no_hints": ("Bare Metal", "Clear a mission with no hints and no misses"),
    "forge90": ("Precision Fire", "Forge detector with F1 of 0.95 or better"),
    "clean_evict": ("Clean Eviction", "Win Dead Reckoning with zero reinfections"),
    "boss": ("Ghostbuster", "Defeat a boss"),
    "report1": ("On the Record", "Submit a case report"),
    "report_a": ("Publishable", "Final report grade of 90 or better"),
    "no_fp": ("Zero Collateral", "Report with no decoy entity named as malicious"),
    "polymath": ("Polymath", "Reach 25% mastery in all nine skills"),
    "arcade": ("Signal Sense", "Score 10 or more in Signal or Noise"),
    "learner": ("First Lesson", "Finish a lesson"),
    "scholar": ("Quiz Cleared", "Pass a course quiz"),
    "ace": ("Clean Sheet", "Score 100% on a course quiz"),
    "graduate": ("Academy Graduate", "Pass every course quiz"),
}


def home():
    return Path(os.environ.get("GHOSTLINE_HOME") or Path.home() / ".ghostline")


def today():
    return dt.date.today().isoformat()


def slug(s):
    return re.sub(r"[^a-z0-9_-]+", "-", s.lower()).strip("-")[:32] or "operator"


class Store:
    def __init__(self, name):
        self.path = home() / "profiles" / (slug(name) + ".json")
        self.d = dict(v=1, name=name, xp=0, skills={}, done={}, badges={}, cards={}, streak=0, best=0, last="",
                      daily={}, reports=[], arcade=0, log=[], seen_intro=False,
                      bosses={}, forge={}, forgePy={}, rules={}, learn=dict(lesson={}, prac={}, quiz={}))
        self.new = not self.path.exists()
        if not self.new:
            try:
                got = json.loads(self.path.read_text("utf-8"))
                if "forgePy" not in got:         # before 1.1 the Forge had Python detectors only
                    got["forgePy"], got["forge"] = got.get("forge", {}), {}
                self.d.update(got)
            except ValueError:
                bad = self.path.with_suffix(".corrupt.json")
                os.replace(self.path, bad)
                self.note = "Save file was unreadable. Moved it to %s and started fresh." % bad

    note = ""

    def save(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=str(self.path.parent), suffix=".tmp")
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(self.d, f, indent=1)
        os.replace(tmp, self.path)

    # ---- progress ----
    def rank(self, xp=None):
        xp = self.d["xp"] if xp is None else xp
        i = max(k for k, (need, _) in enumerate(RANKS) if xp >= need)
        lo = RANKS[i][0]
        hi = RANKS[i + 1][0] if i + 1 < len(RANKS) else None
        return i, RANKS[i][1], ((xp - lo) / (hi - lo) if hi else 1.0), hi

    def touch(self):
        """Count today towards the streak. Called only when XP is earned."""
        t, last = today(), self.d["last"]
        if last == t:
            return
        y = (dt.date.today() - dt.timedelta(days=1)).isoformat()
        self.d["streak"] = self.d["streak"] + 1 if last == y else 1
        self.d["best"] = max(self.d["best"], self.d["streak"])
        self.d["last"] = t

    def live_streak(self):
        y = (dt.date.today() - dt.timedelta(days=1)).isoformat()
        return self.d["streak"] if self.d["last"] in (today(), y) else 0

    def award(self, xp, skills, why):
        xp = int(xp)
        if xp <= 0:
            return 0
        self.touch()
        self.d["xp"] += xp
        for s in skills:
            self.d["skills"][s] = self.d["skills"].get(s, 0) + xp // max(1, len(skills))
        self.d["log"] = (self.d["log"] + [[today(), xp, why]])[-200:]
        self.save()
        return xp

    def mastery(self, s):
        return min(1.0, self.d["skills"].get(s, 0) / MASTERY)

    def badge(self, k):
        if k in self.d["badges"]:
            return False
        self.d["badges"][k] = today()
        self.save()
        return True

    # ---- one save from another computer or from the app: keep the best of both ----
    def merge(self, o):
        """o is a save from this game or from the Ghostline app. Returns the XP before and after."""
        num = lambda x: isinstance(x, (int, float)) and not isinstance(x, bool) and 0 <= x < 1e7
        if not isinstance(o, dict) or not num(o.get("xp")) or not isinstance(o.get("skills"), dict) or not isinstance(o.get("done"), dict):
            raise ValueError("That is not a Ghostline save file.")
        d, before = self.d, self.d["xp"]
        get = lambda src, k: src.get(k) if isinstance(src.get(k), dict) else {}
        txt = lambda x: isinstance(x, str) and len(x) < 80 and x.isprintable()
        if "forgePy" not in o and "learn" not in o:
            o = dict(o, forgePy=get(o, "forge"), forge={})

        def best(mine, theirs, ok):
            for k, v in theirs.items():
                if txt(k) and ok(v) and (k not in mine or type(mine[k]) in (type(v), int, float) and v > mine[k]):
                    mine[k] = v
        for k in ("xp", "best", "arcade"):
            if num(o.get(k)):
                d[k] = max(d[k], int(o[k]))
        best(d["skills"], {k: v for k, v in get(o, "skills").items() if k in SKILLS}, num)
        best(d["forge"], get(o, "forge"), lambda v: num(v) and v <= 1)
        best(d["forgePy"], get(o, "forgePy"), lambda v: num(v) and v <= 1)
        best(d["daily"], get(o, "daily"), txt)
        for part, ok in (("lesson", txt), ("prac", num), ("quiz", num)):
            best(d["learn"][part], get(get(o, "learn"), part), ok)
        for k in ("badges", "bosses"):
            for i, v in get(o, k).items():
                if txt(v) and (k != "badges" or i in BADGES):
                    d[k].setdefault(i, v)
        for m, got in get(o, "done").items():
            if txt(m) and isinstance(got, dict):
                best(d["done"].setdefault(m, {}), got, num)
        newer = txt(o.get("last")) and o["last"] > d["last"]
        for k, v in get(o, "cards").items():
            if txt(k) and isinstance(v, list) and len(v) == 2 and num(v[0]) and txt(v[1]) and (newer or k not in d["cards"]):
                d["cards"][k] = [int(v[0]), v[1]]
        if newer:
            d["last"], d["streak"] = o["last"], int(o["streak"]) if num(o.get("streak")) else 0
        rows, mine = o.get("reports") if isinstance(o.get("reports"), list) else [], {r[1] for r in d["reports"]}
        for r in rows:
            r = [r.get("day"), r.get("id"), r.get("score"), r.get("final")] if isinstance(r, dict) else r
            if isinstance(r, list) and len(r) == 4 and txt(r[0]) and txt(r[1]) and num(r[2]) and (r[3] is None or num(r[3])) and r[1] not in mine:
                d["reports"].append(r)
        d["reports"].sort(key=lambda r: r[0])
        self.save()
        return before, d["xp"]

    # ---- Leitner spaced repetition: box n comes back after 2^n days ----
    def card_due(self, cid):
        c = self.d["cards"].get(cid)
        return c is None or c[1] <= today()

    def card_result(self, cid, ok):
        box = (self.d["cards"].get(cid) or [0, ""])[0]
        box = min(6, box + 1) if ok else 0
        due = dt.date.today() + dt.timedelta(days=2 ** box if ok else 0)
        self.d["cards"][cid] = [box, due.isoformat()]


def roster():
    rows = []
    for p in sorted((home() / "profiles").glob("*.json")):
        if p.name.endswith(".corrupt.json"):
            continue
        try:
            d = json.loads(p.read_text("utf-8"))
            rows.append(d)
        except ValueError:
            continue
    return sorted(rows, key=lambda d: -d.get("xp", 0))
