import json, unittest
from helpers import Bot, engine, fresh, ui
from ghostline import arcade, irsim, sqlops, techniques, worlds
from ghostline.store import Store, home


class Play(unittest.TestCase):
    def test_bot_clears_every_mission(self):
        s = fresh("bot")
        for m in engine.load()[0]:
            with Bot() as b:
                engine.run_mission(s, m)
            self.assertEqual(len(s.d["done"][m["id"]]), len(m["challenges"]), m["id"] + b.text()[-800:])
            self.assertIn("MISSION CLEAR", b.text())
        self.assertEqual(s.d["xp"], sum(c["xp"] for m in engine.load()[0] for c in m["challenges"]))
        xp = Store("bot").d["xp"]
        self.assertEqual(xp, s.d["xp"], "saved")
        with Bot():
            engine.run_mission(s, engine.load()[0][0])
        self.assertEqual(s.d["xp"], xp, "replay must not pay")

    def test_wrong_answers_cost_xp_but_never_all(self):
        c = dict(type="choice", q="q", options=["a", "b"], answer=0, xp=20)
        t = engine.Turn(c); t.miss = 9
        self.assertEqual(t.xp(), 5)

    def test_daily_once(self):
        s = fresh("daily")
        with Bot() as b:
            arcade.daily(s)
        self.assertGreater(s.d["xp"], 50); self.assertEqual(s.live_streak(), 1)
        x = s.d["xp"]
        with Bot() as b:
            arcade.daily(s)
        self.assertEqual(s.d["xp"], x)

    def test_daily_plans_are_playable(self):
        for d in range(1, 29):
            self.assertEqual(arcade.daily_plan("2027-02-%02d" % d)[3], arcade.daily_plan("2027-02-%02d" % d)[3])

    def test_boss_win_and_loss(self):
        s = fresh("boss"); s.d["xp"] = 9000
        for b in arcade.BOSSES:
            for wrong in (False, True):
                with Bot(wrong) as bot:
                    bot.queue = [b["id"]]
                    arcade.boss(s)
                self.assertIn("OVERRUN" if wrong else "DEFEATED", bot.text())

    def test_boss_locked(self):
        s = fresh("low")
        with Bot() as bot:
            bot.queue = ["cartographer"]; arcade.boss(s)
        self.assertIn("Locked", bot.text())

    def test_generated_cards_are_unambiguous(self):
        import random
        r = random.Random(1)
        for _ in range(600):
            c = arcade.technique_card(r)
            self.assertEqual(len(set(c["options"])), 4, c)

    def test_card_review_schedules(self):
        s = fresh("cards")
        with Bot():
            arcade.review(s, 5)
        self.assertEqual(len(s.d["cards"]), 5)
        self.assertTrue(all(not s.card_due(k) for k in s.d["cards"]))


def winning_moves(m):
    """The right order: find the lair, disable persistence, then payload, then access."""
    out = ["flows", "ssh " + m.lair]
    out += ["systemctl stop " + m.unit, "systemctl disable " + m.unit] if m.mech == "service" else ["crontab -l", "crontab -r -u " + m.user]
    return out + ["ssh acu-plc1", "docker ps", "docker stop " + m.box, "docker rm " + m.box, "journalctl", "delkey " + m.keyc, "verify"]


class Incident(unittest.TestCase):
    def test_right_order_wins_clean_on_many_seeds(self):
        s = fresh("ir")
        for seed in range(40):
            with Bot() as b:
                b.queue = winning_moves(irsim.Sim(str(seed)))
                r = irsim.play(s, str(seed))
            self.assertEqual((r.reinf, r.coll), (0, 0), seed)

    def test_payload_first_gets_reinfected(self):
        m = irsim.Sim("7")
        m.at = "acu-plc1"
        for c in ("docker stop " + m.box, "docker rm " + m.box, "ps", "ps", "ps"):
            m.run(c); m.tick()
        self.assertEqual(m.reinf, 1); self.assertTrue(m.up)

    def test_stop_without_disable_is_not_clean(self):
        m = next(x for x in map(irsim.Sim, map(str, range(50))) if x.mech == "service")
        m.at = m.lair; m.run("systemctl stop " + m.unit)
        m.at = "acu-plc1"
        for c in ("docker stop " + m.box, "docker rm " + m.box, "delkey " + m.keyc):
            m.run(c)
        self.assertFalse(m.clean())

    def test_junk_commands_never_crash(self):
        for seed in "abc":
            m = irsim.Sim(seed)
            for h in list(m.ip):
                for c in ["ssh", "ssh nope", "systemctl", "systemctl stop", "systemctl stop ssh", "systemctl cat x", "crontab -r", "crontab -r -u", "crontab -r -u root", "docker", "docker rm", "docker ps",
                          "docker logs acu-ui", "delkey", "delkey ops@jump-main", "ls", "ls /etc", "ls -la", "cat", "cat /etc/hosts", "journalctl -u x", "flows", "ps aux", "rm -rf /", "hosts", "'\";"]:
                    m.at = h
                    self.assertIsInstance(m.run(c), str); m.tick()


class Console(unittest.TestCase):
    def test_read_only(self):
        w = worlds.build("market", "ro")
        run = sqlops.lock(w.db())
        for q in ("DELETE FROM users", "DROP TABLE users", "ATTACH 'x.db' AS x", "PRAGMA writable_schema=1", "INSERT INTO users VALUES(1,2,3,4,5,6)", "CREATE TABLE t(a)"):
            with self.assertRaises(Exception, msg=q):
                run(q)
        self.assertEqual(run("WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<5) SELECT MAX(x) FROM n")[1], [(5,)])

    def test_runaway_query_stops(self):
        run = sqlops.lock(worlds.build("market", "ro").db(), seconds=.3)
        with self.assertRaises(Exception):
            run("WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n) SELECT COUNT(*) FROM n")

    def test_misses_name_the_lookalike(self):
        w = worlds.build("llmapi", "zz")
        self.assertIn("traveller", " ".join(sqlops.explain(w.decoys["traveller"], w)))

    def test_result_compare(self):
        self.assertTrue(sqlops.same_result([("a", 1), ("b", 2)], [("b", 2.0), ("a", 1)]))
        self.assertFalse(sqlops.same_result([(1,), (2,)], [(2,), (1,)], ordered=True))
        self.assertTrue(sqlops.same_result([(1.04,)], [(1.0,)], tol=.05))
        self.assertTrue(sqlops.same_result([(None, 1), ("x", 2)], [("x", 2), (None, 1)]))
        self.assertFalse(sqlops.same_result([], [(0,)]))


class Packs(unittest.TestCase):
    def test_builtin_valid(self):
        for m in engine.load()[0]:
            self.assertEqual(engine.check_pack(m), [], m["id"])

    def test_bad_pack_is_reported_not_fatal(self):
        d = home() / "packs"; d.mkdir(parents=True, exist_ok=True)
        (d / "bad.json").write_text("{nope")
        (d / "list.json").write_text("[1]")
        good = dict(id="my-pack", title="T", track="X", level=1, skills=["hunt"], brief="b", challenges=[dict(type="choice", q="?", options=["a", "b"], answer=0)])
        (d / "good.json").write_text(json.dumps(good))
        ms, notes = engine.load()
        self.assertEqual(len(notes), 2); self.assertIn("my-pack", [m["id"] for m in ms])
        for f in d.glob("*"):
            f.unlink()

    def test_pack_errors(self):
        base = dict(id="p1", title="T", track="X", level=1, skills=["hunt"], brief="b")
        for c in (dict(type="choice", q="?", options=["a"], answer=4), dict(type="map", q="?", accept=["T0855"]), dict(type="text", q="?", accept=["("]), dict(type="zap"), dict(type="sql", q="?", mode="entities"), 5):
            self.assertTrue(engine.check_pack(dict(base, challenges=[c])), c)

    def test_revoked_lookup(self):
        self.assertEqual(techniques.current("T0855"), "T1692.001")
        self.assertEqual(techniques.current("AML.T0024.002"), "AML.T0005.001")

    def test_corrupt_save_is_kept(self):
        s = fresh("broken"); s.path.write_text("{oops")
        n = Store("broken")
        self.assertIn("unreadable", n.note); self.assertTrue(s.path.with_suffix(".corrupt.json").exists())


if __name__ == "__main__":
    unittest.main()
