"""Companion to crosscheck.mjs. Reads cases from standard input and compares them with this codec."""
import json, pathlib, re, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import plainwire as p


def attempt(f):
    try:
        return {"ok": f()}
    except p.PlainwireError:
        return {"error": True}


def exact(v):  # as text, because Python treats True, 1 and 1.0 as equal
    return json.dumps(v, sort_keys=True)


def same(name, got, want, row):
    if exact(got) != exact(want):
        sys.exit(f"{name} differs\ntext: {row['text']!r}\npython: {got!r}\njavascript: {want!r}")


sys.stdin.reconfigure(encoding="utf-8")
for line in sys.stdin.read().split("\n"):
    row = json.loads(line)
    same("encode", p.encode(row["msgs"]), row["clean"], row)
    d = attempt(lambda: p.decode(row["text"]))
    same("decode", d, row["decoded"], row)
    if "ok" in d:
        again = p.encode(d["ok"])
        if re.search(r'"\d+"', row["text"]):  # JavaScript moves keys like "0" first, so compare the data
            same("encode again", p.decode(again), p.decode(row["again"]), row)
        else:
            same("encode again", again, row["again"], row)
    r = p.read(row["text"])
    same("read", {"ok": r["ok"], "messages": r["messages"], "errors": [e["line"] for e in r["errors"]],
                  "notes": r["notes"], "ignored": r["ignored"]}, row["read"], row)
    small = p.compact(row["plain"])
    same("compact", p.encode(small), row["wire"], row)
    t = p.prepare(p.decode(row["wire"]))
    same("prepare", [t.expand(m) for m in small], row["plain"], row)
    same("check", p.check(row["msgs"]), row["check"], row)
    same("expand", attempt(lambda: [p.expand(m, row["msgs"]) for m in row["msgs"]]), row["expand"], row)
