"""Reference detectors prove that every Forge job can be solved from behaviour, without hardcoding."""
import tempfile, unittest
from pathlib import Path
from helpers import fresh  # noqa: F401
from ghostline import forge

REF = {
"tempo": '''
from collections import defaultdict
def detect(t):
    s = defaultdict(list)
    for r in t["requests"]: s[r["session_id"]].append(r)
    bad = {"recon","exploit_dev","credential_access","lateral_movement"}
    return {k for k, v in s.items() if len(v) >= 50 and (max(x["ts_ms"] for x in v)-min(x["ts_ms"] for x in v))/len(v) < 5000 and sum(x["topic"] in bad for x in v)/len(v) > .5}
''',
"hydra": '''
from collections import defaultdict
def detect(t):
    g = defaultdict(set)
    for r in t["requests"]: g[r["ja4"]].add(r["account_id"])
    return {a for v in g.values() if len(v) >= 5 for a in v}
''',
"beacon": '''
from collections import defaultdict
def detect(t):
    src, n = defaultdict(set), defaultdict(int)
    for r in t["conn"]: src[r["dst"]].add(r["src"]); n[r["dst"]] += 1
    return {d for d in n if len(src[d]) == 1 and n[d] > 100}
''',
"crowd": '''
from collections import defaultdict
def detect(t):
    hour = defaultdict(set)
    for a in t["accounts"]: hour[a["created_at"] // 86400].add(a["handle"])
    n = defaultdict(int)
    for p in t["posts"]:
        if p["url"]: n[p["handle"]] += 1
    c = max(hour.values(), key=len)
    batch = {a["handle"] for a in t["accounts"] if any(abs(a["created_at"] - b["created_at"]) < 4*3600 for b in t["accounts"] if b["handle"] in c)}
    return {h for h in batch if n[h] >= 3}
''',
"personas": '''
from collections import defaultdict
def detect(t):
    by = defaultdict(set)
    for u in t["users"]:
        if u["pgp_fp"]: by["p"+u["pgp_fp"]].add(u["handle"])
    for l in t["listings"]: by["w"+l["wallet"]].add(l["handle"])
    par = {}
    def f(x):
        par.setdefault(x, x)
        while par[x] != x: x = par[x]
        return x
    for v in by.values():
        v = list(v)
        for x in v: par[f(x)] = f(v[0])
    c = defaultdict(set)
    for x in list(par): c[f(x)].add(x)
    return max(c.values(), key=len)
''',
}


class Forge(unittest.TestCase):
    def run_code(self, job, code, seeds=("range-a", "range-b", "range-c"), **k):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "x.py"; p.write_text(code, "utf-8")
            return forge.evaluate(job, p, seeds, **k)

    def test_reference_detectors(self):
        for j, code in REF.items():
            res, err = self.run_code(j, code)
            self.assertFalse(err, err); self.assertGreaterEqual(min(r[3] for r in res), .95, (j, res))

    def test_failures_are_readable(self):
        self.assertIn("ZeroDivisionError", self.run_code("personas", "def detect(t): return 1/0")[1])
        self.assertIn("detect(tables) is missing", self.run_code("personas", "x=1")[1])
        self.assertIn("ran longer", self.run_code("personas", "def detect(t):\n while True: pass", timeout=1)[1])
        self.assertEqual(self.run_code("personas", "def detect(t):\n print('noise'); return None", seeds=["a"])[0][0][3], 0)


if __name__ == "__main__":
    unittest.main()
