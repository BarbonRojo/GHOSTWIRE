"""SQL console, case bench, forge rules, search and saves."""
import json, unittest
from pathlib import Path
from helpers import Bot, engine, fresh, ui
from ghostline import __main__ as app, bench, cases, forge, irsim, learn, sqlops, worlds
from ghostline.store import Store, home

HYDRA = "SELECT account_id, payment_fp FROM accounts WHERE account_id IN (%s);"


def run(fn, *lines):
    """Feed lines to a screen, then leave it."""
    with Bot() as b:
        b.queue = list(lines) + [ui.Back]
        try:
            fn()
        except ui.Back:
            pass
    return b.text()


class Console(unittest.TestCase):
    def setUp(self):
        self.w = worlds.build("llmapi", "t")
        self.c = sqlops.Console(self.w, "What?")
        self.addCleanup(self.c.con.close)

    def test_sort_more_history_save_peek(self):
        t = run(self.c.loop, "SELECT account_id, country FROM accounts;", ".sort country desc", ".more", ".more 1", ".sort nope", ".history", ".run 1", ".run 9", ".peek bans", ".peek x", ".save my/../table", ".what")
        self.assertIn("Sort by one of", t); self.assertIn("Which table?", t); self.assertIn("End a query with", t)
        f = home() / "results" / "my-table.csv"
        self.assertTrue(f.exists(), list((home() / "results").iterdir()))
        self.assertEqual(self.c.past[0], "SELECT account_id, country FROM accounts;")

    def test_sorting_does_not_change_what_is_submitted(self):
        got = []
        self.c.on_submit = lambda cols, rows, q: got.append(rows)
        run(self.c.loop, "SELECT account_id FROM accounts ORDER BY 1 LIMIT 5;", ".sort 1 desc", ".submit")
        self.assertEqual(got[0], sorted(got[0]))

    def test_sort_handles_nulls_and_mixed_types(self):
        run(self.c.loop, "SELECT 1 a UNION ALL SELECT NULL UNION ALL SELECT 'x' UNION ALL SELECT 2.5;", ".sort a", ".sort a desc")
        self.assertEqual(len(self.c.view), 4)

    def test_completion(self):
        with ui.completing(self.c.words, "t"):
            self.assertIn("accounts", ui.matches("acc")); self.assertIn("a.payment_fp", ui.matches("a.pay"))
            self.assertIn(".schema", ui.matches(".sch")); self.assertEqual(ui.matches("zzz"), [])
        self.assertEqual(ui.matches("acc"), [])

    def test_paint_changes_no_text(self):
        for m in engine.load()[0]:
            for c in m["challenges"]:
                if c.get("solution"):
                    self.assertEqual(ui._ANSI.sub("", sqlops.paint(c["solution"])), c["solution"])


class Bench(unittest.TestCase):
    def setUp(self):
        self.cid = cases.open_case("hydra" if "hydra" in cases.CASES else next(k for k, c in cases.CASES.items() if c["world"] == "llmapi"), "bench")
        self.b = bench.Bench(self.cid)
        self.b.pins[:] = []
        self.addCleanup(self.b.con.close)

    def test_pin_link_write(self):
        w = self.b.w
        ids = w.truth["hydra1"]
        q = HYDRA % ",".join("'%s'" % i for i in ids)
        t = run(self.b.loop, q, ".pin 1", ".pin 2 payment_fp", ".pin all", ".pin all nope", ".pin 999", ".pins", ".links", ".unpin 1", ".unpin zz", ".pin all",
                ".add indicators", ".add indicators", ".add zzz", ".tech valid accounts", ".tech T1078", ".tech T9999", ".tech T1562.001",
                ".write bottom", "Is this one crew?", "Very likely.", ".", ".board", ".check", ".submit", ".brief", ".help")
        text = self.b.read()
        for i in ids:
            self.assertIn(i, cases.sections(text)["indicators"])
        self.assertEqual(text.count("- " + ids[1] + "\n"), 1, "added once")
        self.assertIn("Is this one crew?\nVery likely.", cases.sections(text)["bottom line"])
        self.assertIn("T1078", cases.sections(text)["techniques"]); self.assertNotIn("T9999", text)
        self.assertIn("was replaced by", t); self.assertIn("Which section?", t); self.assertIn("overall", t)
        self.assertEqual(set(cases.meta(self.cid)["pins"]), set(ids) | {v for v in self.b.pins})
        self.assertEqual([s for s, _ in cases.SECTIONS if s.lower() in cases.sections(text)], [s for s, _ in cases.SECTIONS], "headings kept")
        b2 = bench.Bench(self.cid); self.addCleanup(b2.con.close)
        self.assertEqual(b2.pins, self.b.pins, "pins are saved")

    def test_links_put_the_rare_detail_first(self):
        for kind, group in (("llmapi", "hydra1"), ("social", "network"), ("market", "personas")):
            w = worlds.build(kind, "L")
            H = bench.links(w, [str(x) for x in w.truth[group]])
            self.assertTrue(H, kind)
            self.assertLess(H[0]["all"] / H[0]["of"], .2, kind)
            self.assertTrue(all(len(h["to"]) >= 2 or h["id"] in w.truth[group] for h in H))

    def test_add_keeps_the_rest_of_the_report(self):
        t = "# T\n\n## One\nold\n\n## Two\n\ntext\n"
        self.assertEqual(bench.add(t, "One", ["new"]), "# T\n\n## One\nold\nnew\n\n## Two\n\ntext\n")
        self.assertTrue(bench.add(t, "Two", ["x"]).endswith("text\nx\n")); self.assertIn("## Three\nx", bench.add(t, "Three", ["x"]))


class Rules(unittest.TestCase):
    def test_exported_rule_equals_the_tuned_rule(self):
        rules = dict(tempo=dict(calls=(">=", 50), gap=("<=", 5), offense=(">=", 50)), hydra=dict(client=(">=", 5)), beacon=dict(flows=(">=", 100), hosts=("<=", 1)), crowd=dict(cohort=(">=", 10), slogan=(">=", 10)), personas=dict(linked=(">=", 3)))
        for job, r in rules.items():
            r = {k: dict(on=True, op=o, v=float(v)) for k, (o, v) in r.items()}
            p = home() / (job + ".py"); p.write_text(forge.source(job, r), "utf-8")
            res, err = forge.evaluate(job, p, ["range-a"])
            self.assertFalse(err)
            w = worlds.build(forge.JOBS[job]["world"], "range-a")
            mine = sqlops.score_entities(forge.hits(forge.features(job, "range-a"), r), [x for k in forge.JOBS[job]["truth"] for x in w.truth[k]])
            self.assertEqual(res[0][1:4], mine, job); self.assertGreater(mine[2], .5, job)

    def test_tune_screen_pays_half_and_python_the_rest(self):
        s = fresh("tuner")
        t = run(lambda: forge.play(s, "hydra"), "tune", "client >= 5", "why", "nope >= 3", "pay off", "client >= x", "python", "fire", ui.Back, "columns")
        f = s.d["forge"]["hydra"]; x = s.d["xp"]
        self.assertEqual(x, int(160 / 2 * f ** 2)); self.assertGreater(x, 0); self.assertIn("exported from GHOSTLINE", t)
        p = home() / "forge" / "hydra.py"
        p.write_text((home() / "forge" / "hydra-rule.py").read_text("utf-8"), "utf-8")
        run(lambda: forge.play(s, "hydra"), "test", "fire")
        self.assertEqual(s.d["xp"], x, "an exported rule pays no more")
        p.write_text(p.read_text("utf-8").replace(forge.MARK, "mine"), "utf-8")
        run(lambda: forge.play(s, "hydra"), "fire", "fire")
        self.assertEqual(s.d["xp"], int(160 * s.d["forgePy"]["hydra"] ** 2))
        run(lambda: forge.play(s, "hydra"), "reset", "yes")
        self.assertIn("your logic here", p.read_text("utf-8")); self.assertTrue((home() / "forge" / "hydra.old.py").exists())

    def test_printed_output_and_misses_are_shown(self):
        s = fresh("printer")
        d = home() / "forge"; d.mkdir(parents=True, exist_ok=True)
        (d / "personas.py").write_text("def detect(t):\n    print('hello bench')\n    return ['nobody']\n", "utf-8")
        t = run(lambda: forge.play(s, "personas"), "test")
        self.assertIn("hello bench", t); self.assertIn("Missed:", t); self.assertIn("Wrongly flagged: nobody", t)


class Moves(unittest.TestCase):
    def test_search_opens_everything(self):
        s = fresh("seeker"); s.d["xp"] = 9000
        for kind, key, title, _ in app.index():
            with Bot() as b:
                b.queue = [ui.Back] * 3
                try:
                    app.go(s, None, kind, key)
                except ui.Back:
                    pass
            self.assertTrue(b.lines or key == "search", (kind, key))

    def test_jump_from_any_menu(self):
        s = fresh("jumper")
        with Bot() as b:
            b.queue = ["learn", "sqla", "/hydra cluster", "1", ui.Back, "/zzzz", "/T1562.001", "1", "?", "quit"]
            app.loop(s, None)
        self.assertEqual(b.queue, [])
        t = b.text()
        self.assertIn("SEARCH  hydra cluster", t); self.assertIn("Nothing matches", t); self.assertIn("Now T", t); self.assertIn("leaves the game", t)

    def test_merge_keeps_the_best_of_both(self):
        a, b = fresh("ma"), fresh("mb")
        a.d.update(xp=500, streak=2, last="2026-01-01"); a.d["done"] = {"m": {"c1": 10}}; a.d["cards"] = {"k": [1, "2026-01-02"]}; a.d["learn"]["quiz"] = {"sqla": 90}
        o = json.loads(json.dumps(b.d)); o.update(xp=300, streak=9, last="2026-02-01", reports=[dict(id="case-1", day="2026-01-05", score=80, final=None)])
        o["done"] = {"m": {"c1": 5, "c2": 7}}; o["cards"] = {"k": [3, "2026-02-09"]}; o["learn"] = dict(lesson={"sqla1": "2026-01-05"}, quiz={"sqla": 40})
        self.assertEqual(a.merge(o), (500, 500))
        self.assertEqual(a.d["done"], {"m": {"c1": 10, "c2": 7}}); self.assertEqual(a.d["cards"]["k"], [3, "2026-02-09"]); self.assertEqual(a.d["streak"], 9)
        self.assertEqual(a.d["learn"], dict(lesson={"sqla1": "2026-01-05"}, prac={}, quiz={"sqla": 90})); self.assertEqual(a.d["reports"], [["2026-01-05", "case-1", 80, None]])
        a.merge(o); self.assertEqual(len(a.d["reports"]), 1)

    def test_merge_refuses_other_files_and_ignores_bad_values(self):
        s = fresh("mc")
        for bad in ([], {}, dict(xp="9"), dict(xp=1, skills=[], done={})):
            with self.assertRaises(ValueError):
                s.merge(bad)
        s.merge(dict(xp=1, skills={"sql": "x", "zz": 5}, done={"m": 3, "\x1b[2J": {}}, badges={"nope": "x"}, forgePy={"hydra": 9}, cards={"k": "x"}, learn=[], reports=[5, {}]))
        self.assertEqual((s.d["skills"].get("zz"), s.d["done"], s.d["badges"], s.d["forgePy"], s.d["reports"]), (None, {}, {}, {}, []))

    def test_save_from_version_1_0(self):
        p = home() / "profiles" / "old.json"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(dict(v=1, name="old", xp=50, forge={"hydra": .8})), "utf-8")
        s = Store("old")
        self.assertEqual((s.d["forge"], s.d["forgePy"], s.d["learn"]["quiz"]), ({}, {"hydra": .8}, {})); s.save()
        self.assertEqual(Store("old").d["forgePy"], {"hydra": .8})

    def test_export_import_files(self):
        s = fresh("ea"); s.d["xp"] = 77; s.save()
        f = home() / "out.json"
        with Bot() as b:
            app.export(s, f)
            t = fresh("eb"); self.assertTrue(app.load(t, ' "%s" ' % f)); self.assertFalse(app.load(t, "missing.json"))
        self.assertEqual(t.d["xp"], 77); self.assertEqual(t.d["name"], "eb")


class Incident(unittest.TestCase):
    def test_map_and_names_are_free(self):
        s = irsim.Sim("x")
        seen, been = list(s.ip), {s.at}
        t = run(lambda: irsim.respond(s, been, seen), "map", "ssh acu-plc1", "docker ps", "seen", "map")
        self.assertEqual(s.cmds, 2); self.assertIn(s.box, seen); self.assertIn("you are here", t); self.assertIn("acu-plc1", been)


if __name__ == "__main__":
    unittest.main()
