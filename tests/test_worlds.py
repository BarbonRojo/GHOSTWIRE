import unittest
from helpers import engine
from ghostline import worlds

SEEDS = range(12)


class Worlds(unittest.TestCase):
    def test_every_solution_on_every_seed(self):
        ms = [m for m in engine.load()[0] if m.get("world")]
        for s in SEEDS:
            for m in ms:
                w = worlds.build(m["world"], "t%d" % s)
                con = w.db()
                for c in m["challenges"]:
                    if c["type"] == "sql":
                        rows = con.execute(c["solution"]).fetchall()
                        self.assertTrue(rows, (m["id"], c["id"], s))
                        if c["mode"] == "entities":
                            self.assertEqual({r[0] for r in rows}, {x for k in c["truth"] for x in w.truth[k]}, (m["id"], c["id"], s))
                con.close()

    def test_same_seed_same_world(self):
        for k, f in worlds.WORLDS.items():
            a, b, c = f("x"), f("x"), f("y")
            self.assertEqual((a.rows, a.truth), (b.rows, b.truth))
            self.assertNotEqual(a.truth, c.truth)

    def test_truth_and_decoys_never_overlap(self):
        for k in worlds.WORLDS:
            for s in SEEDS:
                w = worlds.build(k, "t%d" % s)
                t = {str(x) for v in w.truth.values() for x in v}
                d = {str(x) for v in w.decoys.values() for x in v}
                self.assertFalse(t & d, (k, s, t & d))

    def test_intrusion_order(self):
        for s in range(30):
            w = worlds.build("enclave", s)
            q = lambda x: con.execute(x).fetchone()[0]
            con = w.db()
            ts = [w.truth["start"][0], q("SELECT MIN(ts) FROM auth WHERE method='password'"), q("SELECT MIN(ts) FROM dns WHERE qtype='TXT'"),
                  q("SELECT MIN(ts) FROM auth WHERE dst IN (SELECT ip FROM hosts WHERE name LIKE 'acu%')"),
                  q("SELECT MIN(ts) FROM modbus WHERE src='%s'" % w.truth["rogue_writer"][0])]
            con.close()
            self.assertEqual(ts, sorted(ts), s)


if __name__ == "__main__":
    unittest.main()
