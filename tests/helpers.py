import os, re, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ["GHOSTLINE_HOME"] = tempfile.mkdtemp(prefix="gl-test-")
from ghostline import engine, learn, ui  # noqa: E402
from ghostline.store import Store  # noqa: E402

ui.ANIM = False
OPT = re.compile(r"^\s+([a-h])\) (.*)$")


class Bot:
    """Plays through the real screens: reads what is printed, answers from the challenge definition."""

    def __init__(self, wrong=False):
        self.lines, self.queue, self.wrong = [], [], wrong
        self.cards = {}
        lessons = [t for c in learn.courses() for l in c["lessons"] for t in l["steps"] if "q" in t] + [t for c in learn.courses() for t in c["practice"]]
        for c in engine.cards() + [c for m in engine.load()[0] for c in m["challenges"]] + learn.questions() + lessons:
            self.cards.setdefault(c["q"], []).append(c)

    def install(self):
        self.o, self.a = ui.out, ui.ask
        ui.out = lambda s="", end="\n": self.lines.append(ui._ANSI.sub("", s))
        ui.ask = self.ask
        return self

    def remove(self):
        ui.out, ui.ask = self.o, self.a

    __enter__ = install

    def __exit__(self, *a):
        self.remove()

    def text(self):
        return "\n".join(self.lines)

    def options(self):
        opts, seen = {}, False
        for ln in reversed(self.lines):
            m = OPT.match(ln)
            if m:
                opts.setdefault(m[1], m[2]); seen = True
                if m[1] == "a":
                    break
            elif seen and not ln.strip():
                break
        return opts

    def current(self):
        flat = re.sub(r"\s+", " ", " ".join(self.lines[-40:]))
        at = lambda q: flat.rfind(re.sub(r"\s+", " ", q))
        best = max((at(q) + len(q) if at(q) >= 0 else -1, len(q), q) for q in self.cards)      # the last one to end, and the longest
        gen = re.findall(r"(?:What is (\S+)\?|(\S+) \([^)]*(?:\([^)]*\))?[^)]*\) was revoked)", flat)
        return best, gen, flat

    def ask(self, prompt="", allow_back=True):
        if self.queue:
            s = self.queue.pop(0)
            if isinstance(s, type) and issubclass(s, BaseException):
                raise s()
            return s
        # Reading steps, small models and lesson consoles go on with an empty line.
        if "Enter" in prompt or prompt == "sql>" and "Enter to go on" in next(x for x in reversed(self.lines) if "SQL console." in x):
            return ""
        return self.answer()

    def answer(self):
        from ghostline import techniques
        (pos, _, q), gen, flat = self.current()
        o = self.options()
        # A long option is wrapped, so match its first line. The longest match wins: 6000 is not 60000.
        letter = lambda t: max((len(v), k) for k, v in o.items() if t.replace("`", "").startswith(v.strip().replace("`", "")))[1]
        m = max([x for x in re.finditer(r"What is (\S+)\?|(\S+) \([^?]*was revoked", flat)], key=lambda x: x.start(), default=None)
        if m and m[1] and not techniques.ID.fullmatch(m[1]):
            m = None
        if m and m.end() > pos:
            right = techniques.get(m[1])[0] if m[1] else techniques.current(m[2])
            L = next(k for k, v in o.items() if (v.strip() == right if m[1] else v.startswith(right + " ")))
            return L if not self.wrong else next(k for k in o if k != L)
        # The same words can ask two questions, so the options on screen decide which one this is.
        shown = [v.strip() for v in o.values()]
        fits = lambda c: all(any(str(x[0] if isinstance(x, list) else x).replace("`", "").startswith(v.replace("`", "")) for v in shown) for x in c.get("options") or c.get("items") or [])
        c = next((c for c in self.cards[q] if fits(c)), self.cards[q][0])
        t = c.get("type", "choice")
        if t == "choice":
            L = letter(c["options"][c["answer"]])
            return L if not self.wrong else next(k for k in o if k != L)
        if t == "multi":
            return " ".join(letter(c["options"][i]) for i in c["answer"])
        if t == "order":
            return " ".join(letter(i) for i in c["items"])
        if t == "sort":
            return " ".join(str(1 + next(b for x, b in c["items"] if x.startswith(o[k].strip()))) for k in sorted(o))
        if t == "tune":
            self.queue = ["set"]
            return learn.engine._threshold(c).split()[3]
        if t == "map":
            return c["accept"][0]
        if t == "sql":
            self.queue = [".submit"]
            return c["solution"] + ";"
        raise AssertionError(t)


def fresh(name):
    s = Store(name); s.save()
    return s
