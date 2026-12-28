"""Offline ATT&CK + ATLAS lookup, including revoked IDs and their replacements."""
import json, pkgutil, re

_D = None
ID = re.compile(r"\b(AML\.T\d{4}(?:\.\d{3})?|T\d{4}(?:\.\d{3})?)(?![\d.]*\d)", re.I)


def data():
    global _D
    if _D is None:
        _D = json.loads(pkgutil.get_data("ghostline", "data/techniques.json").decode("utf-8"))
    return _D


def get(i):
    """-> (name, status, replacement) where status is ok, revoked, deprecated or unknown."""
    row = data()["t"].get(i.upper())
    if not row:
        return None, "unknown", ""
    st = row[2]
    return row[0], "ok" if not st else "revoked" if st.startswith("R:") else "deprecated", st[2:]


def find(words, limit=15):
    ws = words.lower().split()
    hits = []
    for i, (n, tac, st) in data()["t"].items():
        full = n
        if "." in i.replace("AML.", ""):
            parent = data()["t"].get(i.rsplit(".", 1)[0])
            full = (parent[0] + ": " if parent else "") + n
        if ws and all(w in full.lower() for w in ws):
            hits.append((bool(st), len(full), i, full + ("  [replaced by %s]" % st[2:] if st.startswith("R:") else "  [deprecated]" if st else "")))
    return [(i, n) for _, _, i, n in sorted(hits)[:limit]]


def current(i):
    """Follow revocations to the live ID."""
    seen = set()
    while i not in seen:
        seen.add(i)
        _, st, rep = get(i)
        if st == "revoked" and rep:
            i = rep
    return i
