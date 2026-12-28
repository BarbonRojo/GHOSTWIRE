"""Write data/content.json and data/techniques.json for the mobile app from the desktop game's own files,
so missions, cases, cards and rubrics are edited in one place: python mobile/export.py"""
import json, re, sys
from pathlib import Path
here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent))
from ghostline import arcade, cases, engine, forge, store, techniques  # noqa: E402


def touch(s):
    """The terminal says 'find <words>'; the phone has a search box."""
    s = re.sub(r"Type 'find <words>' to search them\.", "Use the search box to look them up.", s)
    s = re.sub(r"Type 'find ([a-z ]+)'( to search)?\.", r"Search for \1.", s)
    return re.sub(r"(^|\. )find ([a-z ]+)$", r"\1Search for \2", s)


ms = [json.loads((here.parent / "ghostline" / "packs" / (b + ".json")).read_text("utf-8")) for b in engine.BUILTIN]
for m in ms:
    m["brief"] = touch(m["brief"])
    for c in m["challenges"]:
        c["hints"] = [touch(h) for h in c.get("hints") or []]
rx = dict(wep=cases.WEP, vague=cases.VAGUE, verb=cases.VERB, conf=cases.CONF, id=techniques.ID.pattern)
out = [("missions", ms), ("cards", engine.cards()), ("cases", cases.CASES), ("drills", cases.DRILLS), ("sections", cases.SECTIONS), ("rubric", cases.RUBRIC), ("rx", rx),
       ("ranks", store.RANKS), ("skills", store.SKILLS), ("badges", store.BADGES), ("levels", engine.LEVEL),
       ("bosses", [{k: v for k, v in b.items() if k != "art"} for b in arcade.BOSSES]),
       ("forge", {k: {x: v[x] for x in ("world", "truth", "skills", "xp", "title", "want")} for k, v in forge.JOBS.items()})]
(here / "data").mkdir(exist_ok=True)
(here / "data" / "content.json").write_text("{\n" + ",\n".join("%s: %s" % (json.dumps(k), json.dumps(v, ensure_ascii=False)) for k, v in out) + "\n}\n", "utf-8")
t = techniques.data()
(here / "data" / "techniques.json").write_text('{"attack_version": %s, "atlas_version": %s, "t": {\n' % (json.dumps(t["attack_version"]), json.dumps(t["atlas_version"]))
    + ",\n".join("%s: %s" % (json.dumps(k), json.dumps(v)) for k, v in t["t"].items()) + "\n}}\n", "utf-8")
