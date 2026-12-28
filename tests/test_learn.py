"""The Academy: every lesson, task and quiz played through the real screens."""
import json, random, re, unittest
from helpers import Bot, engine, fresh, learn, ui
from ghostline import arcade
from ghostline.store import SKILLS, Store


class Learn(unittest.TestCase):
    def test_content(self):
        cs = learn.courses()
        self.assertEqual((len(cs), sum(len(c["lessons"]) for c in cs), sum(len(c["practice"]) for c in cs), sum(len(c["quiz"]) for c in cs)), (11, 38, 47, 71))
        self.assertEqual({k for c in cs for k in c["skill"]} - set(SKILLS), set())
        text = json.dumps(cs)
        self.assertNotRegex(text, r"\b(?:[Tt]ap|[Ss]lider|[Dd]rag|[Oo]range|[Pp]ale)\b")
        ids = {m["id"]: m for m in engine.load()[0]}
        for m, lids in learn.data()["teach"].items():
            self.assertEqual(len(lids.split()), len(ids[m]["challenges"]), m)
            for x in lids.split():
                self.assertIsNotNone(learn.find_lesson(x)[0], x)

    def test_bot_graduates(self):
        s = fresh("student")
        for c in learn.courses():
            for l in c["lessons"]:
                with Bot() as b:
                    learn.lesson(s, l["id"])
            with Bot() as b:
                learn.practice(s, c)
                self.assertEqual(learn.quiz(s, c), 100, b.text()[-600:])
            p = learn.part(s, c)
            self.assertEqual(p["n"], p["of"], c["id"])
        for k in ("learner", "scholar", "ace", "graduate"):
            self.assertIn(k, s.d["badges"])
        self.assertIsNone(learn.next_lesson(s))
        checks = sum("q" in t for c in learn.courses() for l in c["lessons"] for t in l["steps"])
        self.assertEqual(s.d["xp"], 38 * 15 + 5 * checks + sum(t.get("xp", 20) for c in learn.courses() for t in c["practice"]) + 11 * 80)
        x = s.d["xp"]
        with Bot():
            learn.lesson(s, "sqla1"); learn.practice(s, learn.courses()[0]); learn.quiz(s, learn.courses()[0])
        self.assertEqual(s.d["xp"], x, "replays do not pay")
        self.assertEqual(Store("student").d["learn"], s.d["learn"])
        self.assertTrue(any(q["id"].startswith("q:") for q in learn.review_cards(s)))

    def test_failed_quiz_does_not_pay(self):
        s = fresh("fail")
        c = learn.courses()[4]
        with Bot(wrong=True) as b:
            self.assertEqual(learn.quiz(s, c), 0)
        self.assertIn("NOT YET", b.text()); self.assertEqual(s.d["xp"], 0)
        with Bot():
            learn.quiz(s, c)
        self.assertEqual(s.d["xp"], 80)

    def test_wrong_sort_and_tune_say_what_is_wrong(self):
        P = {t["type"]: t for c in learn.courses() for t in c["practice"]}
        t = engine.Turn(P["sort"])
        with Bot() as b:
            b.queue = ["9", "1", " ".join("1" * len(P["sort"]["items"]))]
            self.assertTrue(engine.play(P["sort"], None, random.Random(1), t))
        self.assertEqual(t.miss, 1); self.assertIn("Look again at", b.text())
        t = engine.Turn(P["tune"])
        with Bot() as b:
            b.queue = ["nan", "x", "0", "set"]
            self.assertTrue(engine.play(P["tune"], None, random.Random(1), t))
        self.assertEqual(t.miss, 1)

    def test_skip_shows_every_answer(self):
        for c in learn.courses():
            for t in c["practice"]:
                with Bot() as b:
                    b.queue = [".skip" if t["type"] == "sql" else "skip"]
                    w = learn.worlds.build(t["world"], "academy") if t.get("world") else None
                    self.assertFalse(engine.play(t, w, random.Random(1), engine.Turn(t)))
                self.assertGreater(len(b.text()), 20)

    def test_widgets_take_input_and_rubbish(self):
        for name, inputs in dict(group=["2", "3", "9", ""], keys=["2", "3", "x", ""], pr=["70", "nan", "500", ""], base=["rare 10000", "accuracy 99.9", "rare", "1 in 5", "accuracy nan", ""], word=["1", "99", "50", ""],
                                 diamond=["1", "3", "4", ""], beacon=["0", "90", "inf", ""]).items():
            with Bot() as b:
                b.queue = inputs
                learn.WIDGETS[name]()
                self.assertEqual(b.queue, [], name)

    def test_lesson_from_a_mission(self):
        s = fresh("asker")
        m = next(m for m in engine.load()[0] if m["id"] in learn.data()["teach"] and m["challenges"][0].get("type", "choice") == "choice")
        with Bot() as b:
            b.queue = ["learn"]
            engine.run_mission(s, m)
        self.assertIn("Back to the question.", b.text())
        self.assertEqual(len(s.d["learn"]["lesson"]), 1); self.assertIn("MISSION CLEAR", b.text())

    def test_back_leaves_the_course_and_keeps_progress(self):
        s = fresh("quitter")
        with Bot() as b:
            b.queue = ["sqla1", ui.Back, ui.Back]
            with self.assertRaises(ui.Back):
                learn.course(s, "sqla")
        self.assertEqual(s.d["learn"]["lesson"], {})
        self.assertRegex(re.sub(r"\s+", " ", b.text()), "You will be able to")

    def test_daily_still_works_with_met_quiz_cards(self):
        s = fresh("mixed")
        for q in learn.questions("abuse"):
            s.card_result(q["id"], False)
        with Bot():
            arcade.review(s, 5)


if __name__ == "__main__":
    unittest.main()
