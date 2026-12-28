import json, types, unittest
from unittest import mock
from helpers import Bot, fresh, ui
from ghostline import cases, desk, reviewer, worlds


def golden(kind, seed, extra_ind=(), tech=None):
    c = cases.CASES[kind]
    w = worlds.build(c["world"], "case:" + seed)
    ind = [str(x) for _, k, _ in c["find"] for x in w.truth[k]] + list(extra_ind)
    dec = [str(x) for v in w.decoys.values() for x in v]
    tech = tech or [g[0] for g in c["core"]]
    return """# %s
## Bottom line
One operator ran the activity across 2 stages and it is still active. We recommend you revoke access today and notify the affected customer.
## Key findings
- Fact: the listed entities share attributes that no other entity in the data shares.
## Activity and timeline
Activity began in the first week and continued to the last day of the data set, with one short pause.
## Attribution
It is likely that one operator controls all of the listed entities. We have moderate confidence in this judgment, based on two independent links.
## Impact and uplift
Speed and scale rose; we saw no change in depth, and mission effect was limited to one system.
## Ruled out
We examined and excluded these look-alikes: %s
## Recommended actions
Revoke the listed access; owner: Trust team; by Friday. Notify the customer; owner: Support; today.
## Gaps and limitations
We could not see activity at other providers, and labels carry an unknown error rate.
## Indicators
%s
## Techniques
%s
""" % (c["title"], ", ".join(dec), "\n".join("- " + i for i in ind), "\n".join("- %s: seen in the logs" % t for t in tech))


class Grade(unittest.TestCase):
    def test_golden_reports_score_high(self):
        for k in cases.CASES:
            for s in ("a1", "b2", "c3"):
                cid = cases.open_case(k, s)
                g = cases.grade(cid, golden(k, s))
                self.assertGreaterEqual(g["score"], 97, (k, s, g))

    def test_template_scores_near_zero(self):
        for k in cases.CASES:
            cid = cases.open_case(k, "tpl")
            self.assertLessEqual(cases.grade(cid)["score"], 15, cases.grade(cid))

    def test_dumping_every_account_is_punished(self):
        cid = cases.open_case("hydra", "dump")
        w = worlds.build("llmapi", "case:dump")
        g = cases.grade(cid, golden("hydra", "dump", [r[0] for r in w.rows["accounts"]]))
        self.assertEqual(dict((p[0], p[1]) for p in g["parts"])["Precision"], 0)
        self.assertTrue(any("look-alike" in n for n in g["notes"]))

    def test_revoked_technique_flagged(self):
        cid = cases.open_case("nightpass", "rev")
        g = cases.grade(cid, golden("nightpass", "rev", tech=["T0855", "T9999"]))
        self.assertTrue(any("T0855 is revoked, now T1692.001" in n for n in g["notes"]), g["notes"])
        self.assertTrue(any("T9999 is not a real ID" in n for n in g["notes"]))

    def test_ip_prefix_does_not_match(self):
        self.assertFalse(cases.has("saw 10.1.1.20 today", "10.1.1.2")); self.assertTrue(cases.has("saw 10.1.1.2.", "10.1.1.2"))
        self.assertTrue(cases.has("`acc_ab12cd`,", "acc_ab12cd"))

    def test_mixed_confidence(self):
        p, n = cases.calibration("We have high confidence it is likely that X did it.")
        self.assertTrue(any("share one sentence" in x for x in n))

    def test_drills(self):
        for k in cases.DRILLS:
            cid = cases.open_case(k, "d")
            self.assertLessEqual(cases.grade(cid)["score"], 20)


def verdict(cid, n=8):
    m = cases.meta(cid)
    return dict(case_id=cid, report_sha=m["sha"], scores={k: n for k, _ in cases.RUBRIC}, summary="Solid. \x1b[2Jclear", strengths=["a"], fixes=["b"], rewrite="c", interview_question="d")


class Flow(unittest.TestCase):
    def submit(self, name, seed):
        s, cid = fresh(name), cases.open_case("keyring", seed)
        (cases.folder(cid) / "REPORT.md").write_text(golden("keyring", seed), "utf-8")
        with Bot() as b:
            b.queue = ["y"]; desk.submit(s, cid)
        return s, cid, b

    def test_submit_review_import(self):
        s, cid, _ = self.submit("w1", "f1")
        self.assertGreater(s.d["xp"], 140); self.assertIn("no_fp", s.d["badges"])
        pk = (cases.folder(cid) / "REVIEW_PACKET.md").read_text("utf-8")
        self.assertIn(cases.meta(cid)["sha"], pk)
        x = s.d["xp"]
        with Bot() as b:
            b.queue = ["Here is my view.", "```json"] + json.dumps(verdict(cid), indent=1).split("\n") + ["```", "END"]
            desk.paste_verdict(s, cid)
        self.assertIn("FINAL GRADE", b.text()); self.assertNotIn("\x1b", b.text())
        self.assertEqual(s.d["xp"], x + 120)
        with Bot() as b:                              # same verdict again pays nothing
            desk.apply_verdict(s, cid, verdict(cid))
        self.assertEqual(s.d["xp"], x + 120)

    def test_stale_or_wrong_verdict_rejected(self):
        s, cid, _ = self.submit("w2", "f2")
        for bad in (dict(verdict(cid), report_sha="0"), dict(verdict(cid), case_id="X")):
            with self.assertRaises(ValueError):
                desk.apply_verdict(s, cid, bad)
        for raw in ("no json", json.dumps(dict(verdict(cid), scores={"evidence": 5})), json.dumps(dict(verdict(cid), scores={k: 99 for k, _ in cases.RUBRIC}))):
            with self.assertRaises(ValueError):
                cases.read_verdict(raw)

    def test_revision_pays_no_objective_xp(self):
        s, cid, _ = self.submit("w3", "f3")
        x = s.d["xp"]
        with Bot() as b:
            desk.submit(s, cid)
        self.assertEqual(s.d["xp"], x)

    def test_draft_check_leaks_no_answers(self):
        s, cid = fresh("w4"), cases.open_case("keyring", "leak")
        with Bot() as b:
            b.queue = ["check", ui.Back]
            with self.assertRaises(ui.Back):
                desk.work(s, cid)
        for bad in ("identified", "Findings", "Precision", "False positive", "misses"):
            self.assertNotIn(bad, b.text())

    def test_brief_holds_no_truth(self):
        cid = cases.open_case("undercroft", "nt")
        w = worlds.build("market", "case:nt")
        t = (cases.folder(cid) / "BRIEF.md").read_text("utf-8")
        self.assertFalse([x for v in w.truth.values() for x in v if x in t])


class Live(unittest.TestCase):
    """The API path against a local fake server, using the real SDK when it is installed."""

    def setUp(self):
        if not reviewer.available():
            self.skipTest("anthropic SDK not installed")
        p = mock.patch.object(reviewer, "MODEL", "test-model"); p.start(); self.addCleanup(p.stop)

    def serve(self, status, body):
        import http.server, threading
        seen = {}

        class H(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                seen["headers"] = dict(self.headers); seen["path"] = self.path
                seen["body"] = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                b = json.dumps(body).encode()
                self.send_response(status); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

            def log_message(self, *a):
                pass
        srv = http.server.HTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.addCleanup(srv.shutdown)
        env = {"ANTHROPIC_BASE_URL": "http://127.0.0.1:%d" % srv.server_port, "ANTHROPIC_API_KEY": "test-key", "NO_PROXY": "127.0.0.1", "no_proxy": "127.0.0.1"}
        p = mock.patch.dict("os.environ", env); p.start(); self.addCleanup(p.stop)
        return seen

    def msg(self, text, stop="end_turn"):
        return dict(id="msg_1", type="message", role="assistant", model="m", content=[dict(type="text", text=text)] if text else [], stop_reason=stop, stop_sequence=None, usage=dict(input_tokens=1, output_tokens=1))

    def test_good(self):
        v = dict(case_id="C", report_sha="s", scores={k: 7 for k, _ in cases.RUBRIC}, summary="", strengths=[], fixes=[], rewrite="", interview_question="")
        seen = self.serve(200, self.msg(json.dumps(v)))
        self.assertEqual(reviewer.review("packet")["scores"]["evidence"], 7)
        self.assertEqual(seen["body"]["output_config"]["format"]["type"], "json_schema")
        self.assertEqual(seen["body"]["fallbacks"], "default")
        self.assertIn("server-side-fallback-2026-07-01", json.dumps(seen["headers"]))

    def test_no_model_set(self):
        with mock.patch.object(reviewer, "MODEL", ""), self.assertRaisesRegex(RuntimeError, "GHOSTLINE_MODEL"):
            reviewer.review("p")

    def test_refusal_and_auth(self):
        self.serve(200, self.msg("", "refusal"))
        with self.assertRaisesRegex(RuntimeError, "refusal"):
            reviewer.review("p")
        self.serve(401, dict(type="error", error=dict(type="authentication_error", message="bad")))
        with self.assertRaisesRegex(RuntimeError, "credentials"):
            reviewer.review("p")


if __name__ == "__main__":
    unittest.main()
