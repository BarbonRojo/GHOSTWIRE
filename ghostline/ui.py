"""Terminal UI: colour, boxes, input and animation. Standard library only, Windows and Linux."""
import contextlib, os, random, re, shutil, subprocess, sys, textwrap, time

try:
    import readline
except ImportError:                # Windows: the console has its own history
    readline = None

ANIM = True
ASCII = False
COLOR = True
RNG = random.Random()          # cosmetic only, never used for scenario data

C = dict(r="\033[0m", b="\033[1m", d="\033[2m", red="\033[91m", grn="\033[92m", yel="\033[93m",
         blu="\033[94m", mag="\033[95m", cyn="\033[96m", wht="\033[97m", gry="\033[90m")
_ANSI = re.compile(r"\033\[[0-9;?]*[A-Za-z]")
_FALL = {"█": "#", "▓": "#", "▒": "+", "░": ".", "─": "-", "│": "|", "╭": "+", "╮": "+", "╰": "+", "╯": "+",
         "═": "=", "▸": ">", "●": "@", "○": "o", "✓": "+", "✗": "x", "★": "*", "→": "->", "·": ".", "▲": "^",
         "◆": "*", "⚡": "!", "▌": "|", "▐": "|", "▀": "~", "▄": "_", "“": '"', "”": '"', "’": "'", "—": "-", "–": "-"}


class Quit(Exception):
    """Input ended or the player asked to leave the program."""


class Back(Exception):
    """The player asked to leave the current screen."""


class Jump(Exception):
    """The player typed /words in a menu to search for a place to go."""


def init(anim=True, ascii_only=False, color=True):
    global ANIM, ASCII, COLOR
    tty = sys.stdout.isatty()
    if os.name == "nt" and tty:
        try:                       # turn on ANSI escapes in the classic Windows console
            import ctypes
            k = ctypes.windll.kernel32
            h = k.GetStdHandle(-11)
            m = ctypes.c_uint32()
            if k.GetConsoleMode(h, ctypes.byref(m)):
                k.SetConsoleMode(h, m.value | 4)
        except Exception:
            os.system("")
    for s in (sys.stdout, sys.stderr, sys.stdin):
        try:
            s.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass
    ANIM = anim and tty and not os.environ.get("GHOSTLINE_NO_ANIM")
    COLOR = color and "NO_COLOR" not in os.environ and (tty or bool(os.environ.get("FORCE_COLOR")))
    ASCII = ascii_only


def width():
    return max(50, min(100, shutil.get_terminal_size((90, 28)).columns - 2))


def height():
    return max(16, shutil.get_terminal_size((90, 28)).lines)


def clean(s):
    """Drop control characters, so text read from data cannot drive the terminal."""
    return "".join(ch for ch in str(s) if ch in "\n\t" or ord(ch) >= 32 and not 127 <= ord(ch) < 160)


def style(s, *names):
    return "".join(C[n] for n in names) + str(s) + C["r"]


def vis(s):
    return len(_ANSI.sub("", s))


def _fmt(s):
    if ASCII:
        for a, b in _FALL.items():
            s = s.replace(a, b)
        s = "".join(ch if ord(ch) < 128 else "?" for ch in s)
    return s if COLOR else _ANSI.sub("", s)


def out(s="", end="\n"):
    sys.stdout.write(_fmt(s) + end)
    sys.stdout.flush()


def wrap(s, w=None, indent=""):
    w = (w or width()) - len(indent)
    lines = []
    for para in str(s).split("\n"):
        lines += textwrap.wrap(para, w, break_long_words=False, break_on_hyphens=False, replace_whitespace=False) or [""]
    return [indent + x for x in lines]


def ticks(lines, *names):
    """Colour `code` in wrapped text. A span may run over a line end."""
    if not COLOR or sum(ln.count("`") for ln in lines) % 2:
        return lines
    base, on, res = "".join(C[n] for n in names), False, []
    for ln in lines:
        buf = C["cyn"] if on else ""
        for ch in ln:
            if ch == "`":
                on = not on
                buf += C["cyn"] if on else C["r"] + base
            else:
                buf += ch
        res.append(buf + (C["r"] + base if on else ""))
    return res


def say(s, *names, indent="  "):
    for ln in ticks(wrap(s, indent=indent), *names):
        out(style(ln, *names) if names else ln)


def pad(s, w):
    return s + " " * max(0, w - vis(s))


def box(title, body, color="cyn"):
    w = width()
    inner = w - 4
    out(style("╭─ ", color) + style(title, "b", "wht") + " " + style("─" * max(0, w - 5 - vis(title)) + "╮", color))
    lines = body if isinstance(body, list) else wrap(body, inner)
    for ln in lines:
        for part in ([ln] if vis(ln) <= inner else wrap(_ANSI.sub("", ln), inner)):
            out(style("│ ", color) + pad(part, inner) + style(" │", color))
    out(style("╰" + "─" * (w - 2) + "╯", color))


def bar(frac, w=20, color="grn"):
    frac = max(0.0, min(1.0, frac))
    n = int(round(frac * w))
    return style("█" * n, color) + style("░" * (w - n), "gry")


def table(headers, rows, limit=30, more="add LIMIT or aggregate"):
    rows = [[clean("NULL" if c is None else (("%.4g" % c) if isinstance(c, float) else c)).replace("\n", " ") for c in r] for r in rows]
    shown = rows[:limit]
    ws = [min(42, max([len(str(h))] + [len(r[i]) for r in shown])) for i, h in enumerate(headers)]
    cut = lambda s, w: s if len(s) <= w else s[:w - 1] + "~"
    out("  " + style("  ".join(cut(str(h), w).ljust(w) for h, w in zip(headers, ws)), "b", "cyn"))
    out("  " + style("  ".join("─" * w for w in ws), "gry"))
    for r in shown:
        out("  " + "  ".join(cut(c, w).ljust(w) for c, w in zip(r, ws)))
    if len(rows) > limit:
        out(style("  ... %d more rows (%s)" % (len(rows) - limit, more), "gry"))


def grid(headers, rows):
    """A table for reading: long cells wrap instead of being cut."""
    room, ws = width() - 2 * len(headers), [max(len(str(r[i])) for r in [headers] + rows) for i in range(len(headers))]
    while sum(ws) > room:
        ws[ws.index(max(ws))] -= 1
    out("  " + style("  ".join(str(h).ljust(w) for h, w in zip(headers, ws)), "b", "cyn"))
    out("  " + style("  ".join("─" * w for w in ws), "gry"))
    for r in rows:
        cells = [ticks(textwrap.wrap(str(c), w) or [""]) for c, w in zip(r, ws)]
        for i in range(max(map(len, cells))):
            out("  " + "  ".join(pad(c[i] if i < len(c) else "", w) for c, w in zip(cells, ws)))


def columns(left, right, gap=3):
    """Two blocks side by side on a wide terminal, one under the other on a narrow one."""
    full = shutil.get_terminal_size((90, 28)).columns - 2
    lw = max([vis(x) for x in left] or [0])
    if lw + gap + max([vis(x) for x in right] or [0]) > full:
        for ln in left + [""] + right:
            out(ln)
        return
    for i in range(max(len(left), len(right))):
        out(pad(left[i] if i < len(left) else "", lw + gap) + (right[i] if i < len(right) else ""))


# ---------- completion and history: Tab where the line editor has it, a trailing ? everywhere ----------
_words = None
_hist = {}


def matches(text):
    """Completions for the word being typed. The part before a dot, as in a.col, is kept."""
    have = list(dict.fromkeys(_words())) if _words else []
    head, dot, tail = text.rpartition(".")
    whole = [w for w in have if w.lower().startswith(text.lower())]
    return whole or ([head + dot + w for w in have if w.lower().startswith(tail.lower())] if head else [])


@contextlib.contextmanager
def completing(words, key, delims=" \t\n,();=<>+*'\""):
    """Offer words() while this block asks for input, with its own up-arrow history."""
    global _words
    old, _words = _words, words
    rl, keep = readline, None
    grab = lambda: [rl.get_history_item(i + 1) or "" for i in range(rl.get_current_history_length())]
    try:
        if rl:
            keep = (grab(), rl.get_completer(), rl.get_completer_delims())
            rl.clear_history()
            for h in _hist.get(key, []):
                rl.add_history(h)
            rl.set_completer_delims(delims)
            rl.set_completer(lambda t, i: dict(enumerate(matches(t))).get(i))
            rl.parse_and_bind("bind ^I rl_complete" if "libedit" in (rl.__doc__ or "") else "tab: complete")
    except Exception:              # an unusual line editor: play on without Tab
        rl = None
    try:
        yield
    finally:
        _words = old
        if rl:
            _hist[key] = grab()[-60:]
            rl.clear_history()
            for h in keep[0]:
                rl.add_history(h)
            rl.set_completer(keep[1] or (lambda t, i: None))
            rl.set_completer_delims(keep[2])


def remember(key, line):
    """Put a line in a prompt's history, so the up arrow brings it back."""
    _hist.setdefault(key, []).append(line)


def edit(path):
    """Open a file in the player's editor. A terminal editor blocks; a desktop one may not."""
    ed = os.environ.get("VISUAL") or os.environ.get("EDITOR")
    cmd = ed.split() if ed else ["notepad"] if os.name == "nt" else next(([e] for e in ("nano", "vim", "vi") if shutil.which(e)), None)
    try:
        if cmd:
            subprocess.call(cmd + [str(path)])
            return True
    except OSError:
        pass
    say("Open this file in any editor: %s" % path, "yel")
    return False


def ask(prompt="", allow_back=True):
    while True:
        s = _ask(prompt, allow_back)
        if _words and s.endswith("?") and len(s) > 2:
            m = matches(re.split(r"[\s,();=<>+*'\"]+", s[:-1])[-1])
            say("  ".join(m[:30]) if m else "Nothing starts with that.", "cyn")
            continue
        return s


def _ask(prompt, allow_back):
    p = _fmt("  " + style("%s▸" % (prompt + " " if prompt else ""), "yel", "b") + " ")   # visible last character: readline drops a trailing reset
    if readline:                   # tell the line editor which characters take no space
        p = _ANSI.sub(lambda m: "\001" + m.group() + "\002", p)
    try:
        if sys.stdin.isatty() and sys.stdout.isatty():
            s = input(p)           # arrow keys and history
        else:
            sys.stdout.write(p.replace("\001", "").replace("\002", ""))
            sys.stdout.flush()
            s = sys.stdin.readline()
            if s == "":
                raise Quit()
    except EOFError:
        raise Quit()
    except KeyboardInterrupt:
        out()
        raise Back()
    s = s.strip().lstrip("\ufeff")
    if s.lower() in ("quit!", "exit!"):
        raise Quit()
    if allow_back and s.lower() in ("back", "q"):
        raise Back()
    return s


TIPS = """Pick by number or name. Type /words in any menu to jump to a lesson, mission, case, detector or technique, like: /hydra
back leaves a screen, quit! leaves the game, Ctrl+C skips an animation.
In the SQL console and in Dead Reckoning, Tab completes names and the up arrow brings back earlier lines. If your terminal has no Tab completion, end a word with ? to list what fits."""


def pause(msg="Enter to continue"):
    try:
        ask(msg)
    except Back:
        pass


def yes(prompt):
    return ask(prompt + " [y/N]").lower() in ("y", "yes")


def menu(title, items, footer="number, or 'back'"):
    """items: list of (key, label, note). Returns key."""
    out()
    out(style("  " + title, "b", "wht"))
    out(style("  " + "─" * (width() - 4), "gry"))
    lw = 30 if width() >= 80 else min(30, max(vis(x[1]) for x in items) + 1)
    for i, (_, label, note) in enumerate(items, 1):
        room = max(8, width() - lw - 6)
        out("  %s %s %s" % (style("%2d" % i, "cyn", "b"), pad(label, lw), style(note if len(note) <= room else note[:room - 1] + "~", "gry")))
    while True:
        s = ask(footer).lower()
        if s.startswith("/"):
            raise Jump(s[1:].strip())
        if s in ("?", "help"):
            say(TIPS, "gry")
            continue
        if s.isdigit() and 1 <= int(s) <= len(items):
            return items[int(s) - 1][0]
        for k, _, _ in items:
            if s and s == str(k).lower():
                return k
        out(style("  Pick 1-%d." % len(items), "red"))


# ---------- animation: every effect is skippable with Ctrl+C and off when not on a terminal ----------
def _fx(fn):
    def run(*a, **k):
        if not ANIM:
            return
        sys.stdout.write("\033[?25l")
        try:
            fn(*a, **k)
        except KeyboardInterrupt:
            pass
        finally:
            sys.stdout.write("\033[?25h" + C["r"])
            sys.stdout.flush()
    return run


def typed(s, *names, speed=0.012):
    if not ANIM:
        return say(s, *names)
    for ln in wrap(s, indent="  "):
        try:
            for i, ch in enumerate(ln):
                out(style(ch, *names) if names else ch, end="")
                time.sleep(speed)
            out()
        except KeyboardInterrupt:
            out(style(ln[i + 1:], *names) if names else ln[i + 1:])
            speed = 0


LOGO = [
    " ██████  ██   ██  ██████  ███████ ████████ ██      ██ ███    ██ ███████ ",
    "██       ██   ██ ██    ██ ██         ██    ██      ██ ████   ██ ██      ",
    "██   ███ ███████ ██    ██ ███████    ██    ██      ██ ██ ██  ██ █████   ",
    "██    ██ ██   ██ ██    ██      ██    ██    ██      ██ ██  ██ ██ ██      ",
    " ██████  ██   ██  ██████  ███████    ██    ███████ ██ ██   ████ ███████ ",
]


@_fx
def rain(seconds=1.8):
    """Digital rain that resolves into the logo."""
    w, h = width(), 12
    glyph = "01<>/\\|=+*#$%&ABCDEF"       # single-width everywhere
    drops = [RNG.randint(-h, 0) for _ in range(w)]
    top, left = (h - len(LOGO)) // 2, max(0, (w - len(LOGO[0])) // 2)
    frames = int(seconds / 0.05)
    for f in range(frames):
        lines = []
        for y in range(h):
            row = []
            for x in range(w):
                ly, lx = y - top, x - left
                ink = 0 <= ly < len(LOGO) and 0 <= lx < len(LOGO[0]) and LOGO[ly][lx] == "█"
                dist = drops[x] - y
                if ink and RNG.random() < (f / frames) ** 1.5:
                    row.append(C["cyn"] + "█")
                elif dist == 0:
                    row.append(C["wht"] + RNG.choice(glyph))
                elif 0 < dist < 6:
                    row.append((C["grn"] if dist < 3 else C["gry"]) + RNG.choice(glyph))
                else:
                    row.append(" ")
            lines.append("".join(row))
        out("\n".join(lines))
        time.sleep(0.05)
        out("\033[%dA" % h, end="")
        drops = [d + 1 if d < h + 6 else RNG.randint(-h, 0) for d in drops]
    out("\033[J", end="")


def logo():
    if width() >= len(LOGO[0]):
        for ln in LOGO:
            out(style(ln.center(width()), "cyn", "b"))
    else:
        out(style("  G H O S T L I N E", "cyn", "b"))
    out(style("every ghost leaves a line in the logs".center(width()), "gry"))


@_fx
def spinner(msg, seconds=0.8):
    seq = "|/-\\" if ASCII else "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"
    for i in range(int(seconds / 0.07)):
        sys.stdout.write("\r  " + C["cyn"] + seq[i % len(seq)] + C["r"] + " " + msg)
        sys.stdout.flush()
        time.sleep(0.07)
    sys.stdout.write("\r\033[K")


@_fx
def radar(msg="sweeping telemetry", turns=1):
    import math
    R, frames = 6, 24
    blips = [(RNG.uniform(0, 6.28), RNG.uniform(1.5, R - 0.5)) for _ in range(5)]
    for f in range(frames * turns):
        a = f / frames * 2 * math.pi
        rows = []
        for y in range(-R, R + 1):
            row = "      "
            for x in range(-2 * R, 2 * R + 1):
                r, t = math.hypot(x / 2, y), math.atan2(y, x / 2) % (2 * math.pi)
                lag = (a - t) % (2 * math.pi)
                hit = any(abs(r - br) < 0.6 and abs((t - ba + 3.14159) % 6.28318 - 3.14159) * max(r, 1) < 0.7 for ba, br in blips)
                if hit and lag < 2.5:
                    row += C["red"] + ("●" if not ASCII else "*")
                elif r <= R and lag < 0.25:
                    row += C["grn"] + ("█" if not ASCII else "#")
                elif r <= R and lag < 0.9:
                    row += C["grn"] + C["d"] + ("░" if not ASCII else ".") + C["r"]
                elif abs(r - R) < 0.5:
                    row += C["gry"] + ("·" if not ASCII else ".")
                else:
                    row += " "
            rows.append(row + C["r"])
        rows.append("      " + C["gry"] + msg + C["r"])
        sys.stdout.write("\n".join(rows) + "\n")
        sys.stdout.flush()
        time.sleep(0.045)
        sys.stdout.write("\033[%dA" % len(rows))
    sys.stdout.write("\033[J")


@_fx
def fill(label, a, b, w=34, color="grn"):
    for i in range(13):
        f = a + (b - a) * i / 12
        sys.stdout.write("\r  %s " % label)
        out(bar(f, w, color), end="")
        time.sleep(0.03)
    sys.stdout.write("\r\033[K")


@_fx
def flash(text, color="red", n=3):
    for i in range(n * 2):
        shift = " " * (2 + (i % 3))
        sys.stdout.write("\r\033[K")
        out(shift + style(text, color, "b") if i % 2 == 0 else shift + style(text, "gry"), end="")
        time.sleep(0.09)
    sys.stdout.write("\r\033[K")


@_fx
def fireworks(bursts=5):
    import math
    w, h = width(), 10
    for _ in range(bursts):
        cx, cy, col = RNG.randint(12, w - 12), RNG.randint(3, h - 3), RNG.choice(["red", "yel", "cyn", "mag", "grn"])
        for r in range(1, 6):
            pts = {(int(cx + 2 * r * math.cos(k)), int(cy + r * 0.8 * math.sin(k))) for k in [i * 0.5236 for i in range(12)]}
            rows = ["".join((C[col] + ("*" if r < 4 else ".")) if (x, y) in pts else " " for x in range(w)) for y in range(h)]
            sys.stdout.write("\n".join(rows) + C["r"] + "\n\033[%dA" % h)
            sys.stdout.flush()
            time.sleep(0.045)
    sys.stdout.write("\033[J")
