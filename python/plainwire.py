"""Plainwire codec for Python, package 0.4.0. Reads and writes wire format 0.2.

No dependencies. Python 3.9 or later. Behaviour matches plainwire.mjs.
A message is a dict: {"act", "id", "to"?, "re"?, "from"?, "body"}.
A reference to an earlier message is {"$ref": "12.cause"}, written ^12.cause
"""
import json as _json
import math
import re

__version__ = "0.4.0"
WIRE_VERSION = "0.2"
ACTS = ("ask", "tell", "done", "fail", "hold", "pass", "ok", "stop")
MESSAGE_BYTES, THREAD_BYTES, DEPTH = 65536, 1048576, 32
_MAX_SAFE = 2 ** 53 - 1


class PlainwireError(ValueError):
    pass


def _rx(p, flags=0):
    return re.compile(p, re.A | flags).fullmatch


_KEY = _rx(r"[A-Za-z_][\w-]*")
_NAME = _rx(r"[\w./@-]+")
_REF = _rx(r"[\w-]+(\.[A-Za-z_][\w-]*)*")
_ID = _rx(r"[\w-]+")
_NUM = _rx(r"-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?")
_NUMERIC_LIKE = _rx(r"[+-]?(?:NaN|Infinity|(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d*)?)")
_HEADER = _rx(r"([a-z]+) ([\w./@-]+)(?: >([\w./@,-]+))?(?: re ([\w./@-]+))?(?: from ([\w./@-]+))?")
_QUOTED_FIELD = _rx(r'("(?:[^"\\]|\\.)*")=(.*)', re.S)
_FIELD = _rx(r"([A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*)(\||\[[^\]]*\])?([:=])(.*)", re.S)
_SURROGATE = re.compile("[\ud800-\udfff]")
_LOW_CONTROL = re.compile("[\x00-\x1f]")
_BLOCK_UNSAFE = re.compile("[\x00-\x08\x0b-\x1f]")
# The characters JavaScript trims, so both codecs agree on what is blank.
_WS = "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"


def _trim(s):
    return s.strip(_WS)


def _size(s):
    return len(s.encode("utf-8", "surrogatepass"))


def _check_size(s, limit):
    if len(s) > limit or _size(s) > limit:
        raise PlainwireError("byte limit exceeded")


def _is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _is_ref(v):
    return isinstance(v, dict) and len(v) == 1 and isinstance(v.get("$ref"), str) and bool(_REF(v["$ref"]))


def _is_scalar(v):
    return v is None or isinstance(v, (str, bool, int, float)) or _is_ref(v)


def _check_id(i, ids):
    if not isinstance(i, str) or not _ID(i):
        raise PlainwireError("invalid id")
    if i in ids:
        raise PlainwireError("duplicate id " + i)
    ids.add(i)


def _check_header(m):
    if "re" in m and (not isinstance(m["re"], str) or not _ID(m["re"])):
        raise PlainwireError("invalid reply id")

    def valid(n):
        return isinstance(n, str) and bool(_NAME(n))

    if "from" in m and not valid(m["from"]):
        raise PlainwireError("invalid sender")
    if "to" in m:
        to = m["to"]
        if not isinstance(to, list) or not to or not all(valid(n) for n in to) or len(set(to)) != len(to):
            raise PlainwireError("invalid recipients")


def _number(n):
    if isinstance(n, float):
        if not math.isfinite(n) or (n == 0 and math.copysign(1, n) < 0):
            raise PlainwireError("unsafe number")
        if n.is_integer():
            n = int(n)
    if isinstance(n, int) and abs(n) > _MAX_SAFE:
        raise PlainwireError("unsafe number")
    return n


def _num_text(n):
    """Write a number the way JavaScript does, so both codecs give the same text."""
    n = _number(n)
    if isinstance(n, int):
        return str(n)
    r = repr(n)
    if "e" not in r:
        return r
    sign, r = ("-", r[1:]) if r[0] == "-" else ("", r)
    mantissa, exp = r.split("e")
    exp = int(exp)
    if exp >= -6:  # Python switches to exponents earlier than JavaScript
        return sign + "0." + "0" * (-exp - 1) + mantissa.replace(".", "")
    return f"{sign}{mantissa}e{exp}"


def _decimal(s):
    mantissa, _, exponent = s.lower().partition("e")
    whole, _, fraction = mantissa.lstrip("-").partition(".")
    digits = (whole + fraction).lstrip("0")
    if not digits:
        return "0", 0
    significant = digits.rstrip("0")
    return significant, int((exponent or "0")[:20]) - len(fraction) + len(digits) - len(significant)


def _parse_number(s):
    n = _number(float(s))
    if _decimal(s) != _decimal(_num_text(n)):
        raise PlainwireError("numeric precision loss")
    return n


def _pairs(pairs):
    out = {}
    for k, v in pairs:
        if k in out:
            raise PlainwireError("duplicate JSON key")
        out[k] = v
    return out


def _no_constant(_):
    raise PlainwireError("unsafe number")


_decoder = _json.JSONDecoder(object_pairs_hook=_pairs, parse_float=_parse_number,
                             parse_int=_parse_number, parse_constant=_no_constant)
_STRUCTURE = re.compile(r'"(?:[^"\\]|\\.)*"|[{}\[\]]', re.S)


def _json_value(s):
    depth = 0
    for t in _STRUCTURE.finditer(s):
        c = t.group()
        if c in "{[":
            depth += 1
            if depth > DEPTH:
                raise PlainwireError("depth limit exceeded")
        elif c in "}]":
            depth -= 1
    try:
        return _decoder.decode(s)
    except _json.JSONDecodeError as e:
        raise PlainwireError(f"invalid JSON: {e.msg}") from None


def _quote(s):
    return _json.dumps(s, ensure_ascii=False)


def _dump(v):
    if isinstance(v, str):
        return _quote(v)
    if v is None or isinstance(v, bool):
        return {None: "null", True: "true", False: "false"}[v]
    if _is_num(v):
        return _num_text(v)
    if isinstance(v, list):
        return "[" + ",".join(map(_dump, v)) + "]"
    return "{" + ",".join(_quote(k) + ":" + _dump(x) for k, x in v.items()) + "}"


def _validate(v, depth=0, seen=None):
    seen = set() if seen is None else seen
    if _is_num(v):
        _number(v)
        return
    if isinstance(v, str):
        if _SURROGATE.search(v):
            raise PlainwireError("invalid Unicode")
        return
    if v is None or isinstance(v, bool):
        return
    if not isinstance(v, (dict, list)) or id(v) in seen:
        raise PlainwireError("unsupported or cyclic value")
    if depth > DEPTH:
        raise PlainwireError("depth limit exceeded")
    if isinstance(v, dict) and "$ref" in v and not _is_ref(v):
        raise PlainwireError("invalid reference")
    seen.add(id(v))
    if isinstance(v, dict):
        for k in v:
            if not isinstance(k, str) or k == "__proto__" or _SURROGATE.search(k):
                raise PlainwireError("forbidden key")
    for x in (v.values() if isinstance(v, dict) else v):
        _validate(x, depth + 1, seen)
    seen.discard(id(v))


def _scalar(v, in_list=False):
    if _is_ref(v):
        return "^" + v["$ref"]
    if not isinstance(v, str):
        return _dump(v)
    if (v == "" or v != _trim(v) or v[0] in '"^' or _LOW_CONTROL.search(v) or _NUMERIC_LIKE(v)
            or v in ("true", "false", "null") or (in_list and "," in v)):
        return _quote(v)
    return v


def _unscalar(s):
    s = _trim(s)
    if s[:1] == '"':
        return _json_value(s)
    if s in ("true", "false", "null"):
        return {"true": True, "false": False, "null": None}[s]
    if _NUM(s):
        return _parse_number(s)
    if _NUMERIC_LIKE(s):
        raise PlainwireError("unsafe number")
    if s[:1] == "^":
        if not _REF(s[1:]):
            raise PlainwireError("invalid reference")
        return {"$ref": s[1:]}
    return s


def _split(s):
    out, cur, quoted, i = [], [], False, 0
    while i < len(s):
        c = s[i]
        if quoted:
            cur.append(c)
            if c == "\\":
                i += 1
                cur.append(s[i:i + 1])
            elif c == '"':
                quoted = False
        elif c == '"' and not _trim("".join(cur)):
            quoted = True
            cur.append(c)
        elif c == ",":
            out.append("".join(cur))
            cur = []
        else:
            cur.append(c)
        i += 1
    if quoted:
        raise PlainwireError("unclosed quote")
    out.append("".join(cur))
    if any(not _trim(x) for x in out):
        raise PlainwireError("quote empty cells")
    return [_unscalar(x) for x in out]


def _flat(v):
    return isinstance(v, dict) and not _is_ref(v) and len(v) > 0 and all(_KEY(k) for k in v)


def _is_table(a):
    return len(a) > 0 and all(_flat(r) and all(_is_scalar(x) for x in r.values()) and list(r) == list(a[0]) for r in a)


def _field(k, v, out):
    if isinstance(v, str) and "\n" in v and not _BLOCK_UNSAFE.search(v):
        out.append(k + "|:")
        out.extend(" " + line for line in v.split("\n"))
    elif _is_scalar(v):
        out.append(f"{k}: {_scalar(v)}")
    elif isinstance(v, list) and v and all(_is_scalar(x) for x in v):
        out.append(f"{k}[]: " + ", ".join(_scalar(x, True) for x in v))
    elif isinstance(v, list) and _is_table(v):
        cols = list(v[0])
        out.append(f"{k}[{','.join(cols)}]:")
        out.extend(" " + ",".join(_scalar(r[c], True) for c in cols) for r in v)
    elif _flat(v):
        for c, x in v.items():
            _field(f"{k}.{c}", x, out)
    else:
        out.append(f"{k}={_dump(v)}")


def _encode_one(m):
    if m.get("act") not in ACTS:
        raise PlainwireError(f'unknown act "{m.get("act")}"')
    h = f"{m['act']} {m['id']}"
    if "to" in m:
        h += " >" + ",".join(m["to"])
    if "re" in m:
        h += " re " + m["re"]
    if "from" in m:
        h += " from " + m["from"]
    out = [h]
    for k, v in m["body"].items():
        if _KEY(k):
            _field(k, v, out)
        else:
            out.append(f"{_quote(k)}={_dump(v)}")
    return "\n".join(out) + "\n"


def encode(messages):
    """Write one message or a list of messages. Raises PlainwireError on data that cannot be kept exactly."""
    ids, parts, total = set(), [], 0
    for msg in messages if isinstance(messages, list) else [messages]:
        if not isinstance(msg, dict):
            raise PlainwireError("message must be a dict")
        _check_id(msg.get("id"), ids)
        _check_header(msg)
        if any(k not in ("act", "id", "from", "to", "re", "body") for k in msg):
            raise PlainwireError("unknown message property")
        body = msg.get("body", {})
        if not isinstance(body, dict):
            raise PlainwireError("body must be a dict")
        _validate(body)
        part = _encode_one({**msg, "body": body})
        _check_size(part, MESSAGE_BYTES)
        total += _size(part) + (1 if parts else 0)
        if total > THREAD_BYTES:
            raise PlainwireError("thread byte limit exceeded")
        parts.append(part)
    return "\n".join(parts)


def _put(o, k, v):
    if k == "__proto__":
        raise PlainwireError("key __proto__ is not allowed")
    if k in o:
        raise PlainwireError(f'duplicate key "{k}"')
    o[k] = v


def decode(text):
    """Strict reader. Returns a list of messages, or raises PlainwireError with a line number."""
    if not isinstance(text, str):
        raise PlainwireError("expected text")
    _check_size(text, THREAD_BYTES)
    text = text.replace("\r\n", "\n")
    if "\r" in text:
        raise PlainwireError("bare carriage return")
    L = text.split("\n")
    n_lines, ids, msgs = len(L), set(), []
    m, start, i = None, 0, 0

    def finish(end):
        if m is None:
            return
        try:
            _check_size("\n".join(L[start:end]) + "\n", MESSAGE_BYTES)
            _validate(m["body"])
        except PlainwireError as e:
            raise PlainwireError(f"line {start + 1}: {e}") from None

    def block(i):
        rows = []
        while True:
            if i < n_lines and L[i][:1] == " ":
                rows.append(L[i][1:])
                i += 1
                continue
            j = i  # tolerate blank lines whose indent was stripped
            while j < n_lines and L[j] == "":
                j += 1
            if j > i and j < n_lines and L[j][:1] == " ":
                rows.extend([""] * (j - i))
                i = j
                continue
            return rows, i

    while i < n_lines:
        n, line = i + 1, L[i]
        i += 1
        if _trim(line) == "":
            try:
                finish(i - 1)
            except PlainwireError as e:
                raise PlainwireError(f"line {n}: {e}") from None
            m = None
            continue
        try:
            if m is None:
                h = _HEADER(_trim(line))
                if not h or h[1] not in ACTS:
                    raise PlainwireError(f'expected a header like "ask 1 >name", got "{line}"')
                new = {"act": h[1], "id": h[2]}
                if h[3]:
                    new["to"] = h[3].split(",")
                if h[4]:
                    new["re"] = h[4]
                if h[5]:
                    new["from"] = h[5]
                _check_id(new["id"], ids)
                _check_header(new)
                new["body"] = {}
                start, m = i - 1, new
                msgs.append(m)
                continue
            f = _QUOTED_FIELD(line)
            if f:
                _put(m["body"], _json_value(f[1]), _json_value(f[2]))
                continue
            f = _FIELD(line)
            if not f:
                raise PlainwireError(f'cannot read "{line}"')
            path, kind, sep, rest = f.groups()
            parts = path.split(".")
            if kind and kind != "[]" and _trim(rest):
                raise PlainwireError("block content must be on indented lines")
            if len(parts) - 1 > DEPTH:
                raise PlainwireError("depth limit exceeded")
            if sep == "=":
                if kind:
                    raise PlainwireError("= takes plain JSON")
                v = _json_value(rest)
            elif kind == "|":
                rows, i = block(i)
                v = "\n".join(rows)
            elif kind == "[]":
                v = _split(rest) if _trim(rest) else []
            elif kind:
                cols = [_trim(c) for c in kind[1:-1].split(",")]
                if len(set(cols)) != len(cols) or not all(_KEY(c) for c in cols):
                    raise PlainwireError("bad column name")
                rows, i = block(i)
                v = []
                for j, row in enumerate(r for r in rows if _trim(r)):
                    cells = _split(row)
                    if len(cells) != len(cols):
                        raise PlainwireError(f"row {j + 1} has {len(cells)} cells, expected {len(cols)}")
                    o = {}
                    for c, x in zip(cols, cells):
                        _put(o, c, x)
                    v.append(o)
            else:
                v = _unscalar(rest)
            o = m["body"]
            for p in parts[:-1]:
                if p not in o:
                    _put(o, p, {})
                o = o[p]
                if not isinstance(o, dict):
                    raise PlainwireError(f'"{p}" is not an object')
            _put(o, parts[-1], v)
        except PlainwireError as e:
            raise PlainwireError(f"line {n}: {e}") from None
    finish(n_lines)
    return msgs


def _index(msgs):
    ids, index = set(), {}
    for msg in msgs:
        _check_id(msg.get("id"), ids)
        index[msg["id"]] = msg
    return index


def _follow(ref, index):
    if not _is_ref(ref):
        raise PlainwireError("invalid reference")
    seen, v = set(), ref
    while _is_ref(v):
        r = v["$ref"]
        if r in seen:
            raise PlainwireError(f"circular reference ^{r}")
        seen.add(r)
        mid, *path = r.split(".")
        if mid not in index:
            raise PlainwireError(f"no message {mid}")
        v = index[mid].get("body", {})
        for k in path:
            if not isinstance(v, dict) or k not in v:
                raise PlainwireError(f"nothing at ^{ref['$ref']}")
            v = v[k]
    return v


def resolve(ref, messages):
    """Look up {"$ref": ...} in the thread. Follows chained references."""
    return _follow(ref, _index(messages))


def expand(msg, messages):
    """Copy msg with every reference replaced by its value, capped at the message limit."""
    return _expand_indexed(msg, _index(messages))


def _expand_indexed(msg, index):
    open_, size = set(), 0

    def spend(n):
        nonlocal size
        size += n
        if size > MESSAGE_BYTES:
            raise PlainwireError("expanded message exceeds byte limit")

    def walk(v, depth):
        if depth > DEPTH + 1:
            raise PlainwireError("depth limit exceeded")
        if _is_ref(v):
            key = v["$ref"]
            if key in open_:
                raise PlainwireError(f"circular reference ^{key}")
            open_.add(key)
            out = walk(_follow(v, index), depth)
            open_.discard(key)
            return out
        spend(_size(v) + 1 if isinstance(v, str) else 1)
        if isinstance(v, list):
            return [walk(x, depth + 1) for x in v]
        if not isinstance(v, dict):
            return v
        o = {}
        for k, x in v.items():
            spend(_size(k))
            _put(o, k, walk(x, depth + 1))
        return o

    result = {**msg, "body": walk(msg.get("body", {}), 0)}
    encode(result)
    return result


def check(messages):
    """Find broken replies and references. Returns a list of problems, empty when the thread is sound."""
    index, out, earlier = _index(messages), [], set()
    for msg in messages:
        mid = msg["id"]
        if "re" in msg and msg["re"] not in earlier:
            r = msg["re"]
            out.append({"id": mid, "path": "re", "message": f"replies to {r}, which is not an earlier message"
                        if r in index else f"replies to unknown message {r}"})
        earlier.add(mid)

        def walk(v, path):
            if _is_ref(v):
                try:
                    _follow(v, index)
                except PlainwireError as e:
                    text = str(e)
                    out.append({"id": mid, "path": path, "message": text if "^" in text else f"^{v['$ref']}: {text}"})
            elif isinstance(v, list):
                for i, x in enumerate(v):
                    walk(x, f"{path}[{i}]")
            elif isinstance(v, dict):
                for k, x in v.items():
                    walk(x, f"{path}.{k}" if path else k)

        walk(msg.get("body", {}), "")
    return out


_FIELD_START = re.compile(r"[A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*(?:\||\[[^\]]*\])?[:=]", re.A)
_FENCE = _rx(r"(`{3,}|~{3,})[\w-]*[" + _WS + r"]*")
_BLOCK_HEAD = re.compile("[^\"]*[|\\]]:[" + _WS + "]*")
_TRAILING_ZERO = _rx(r"([A-Za-z_][\w.-]*): *(-?\d+\.\d*0) *")
_HINTS = (
    (r'cannot read " *[-*] ', "Write a list on one line: key[]: a, b"),
    (r'cannot read "', "Start each field with key: and indent table rows and text lines by one space"),
    (r"cells, expected", "Give every row one cell per column, and quote cells that contain a comma"),
    (r"precision loss|unsafe number", "Put the value in double quotes to keep it exactly"),
    (r"outside the message", "Remove the blank line above it and send that message again in full"),
    (r"duplicate id", "Give each message a new id"),
    (r"duplicate key", "Use each key once per message"),
    (r"JSON|after|quote", "Quote the whole value and escape inner quotes, or leave out the quotes"),
    (r"indented lines", "Put rows or text on the lines below, indented by one space"),
)


def _hint(message):
    return next((h for p, h in _HINTS if re.search(p, message)), "Correct this line")


def _is_header(s):
    h = _HEADER(s)
    return bool(h) and h[1] in ACTS


def read(text, known=()):
    """Read a raw model reply. Never raises on bad text and never guesses at a value.

    Returns {"ok", "messages", "errors", "notes", "ignored", "retry"}. Code fences and text around
    messages are set aside, and one bad message does not discard the good ones. Pass earlier
    messages as known to catch reused ids. Send retry back to the agent when ok is False.
    """
    if not isinstance(text, str):
        raise PlainwireError("expected text")
    messages, errors, notes, ignored = [], [], [], []

    def fail(line, message):
        errors.append({"line": line, "message": message, "hint": _hint(message)})

    def done():
        ok, retry = not errors and bool(messages), ""
        if not ok:
            lines = ["Part of your reply could not be read as Plainwire."]
            lines += ([f"Line {e['line']}: {e['message']}. {e['hint']}." for e in errors[:10]] if errors
                      else ["No message was found. Start with a header such as: done 2 re 1"])
            lines.append(f"Already received: {', '.join(m['id'] for m in messages)}. Send only the corrected messages."
                         if messages else "Send the corrected message.")
            retry = "\n".join(lines)
        return {"ok": ok, "messages": messages, "errors": errors, "notes": notes, "ignored": ignored, "retry": retry}

    try:
        _check_size(text, THREAD_BYTES)
    except PlainwireError as e:
        fail(1, str(e))
        return done()
    ids = {m["id"] for m in known}
    L = (text[1:] if text[:1] == "\ufeff" else text).replace("\r\n", "\n").split("\n")
    last, inside, i, n_lines = None, False, 0, len(L)
    while i < n_lines:
        line = L[i]
        if not _trim(line):
            i += 1
            continue
        if _FENCE(line):
            i, inside = i + 1, False
            continue
        if not _is_header(_trim(line)):
            if inside and _FIELD_START.match(line):  # the message above is missing a field, so do not accept it
                if last is not None:
                    messages.remove(last)
                    ids.discard(last["id"])
                    last = None
                fail(i + 1, f'field "{line[:60]}" is outside the message')
            t = _trim(line)
            if t.split(" ")[0] in ACTS and re.match(r"\w+ [^" + _WS + r"]+ (>|re |from )", t, re.A):
                fail(i + 1, f'cannot read header "{t[:80]}"')
            ignored.append({"line": i + 1, "text": line})
            i += 1
            continue
        start, last, inside = i, None, True
        i += 1
        while i < n_lines:
            if _FENCE(L[i]):
                break
            if L[i] != "" and not _trim(L[i]) and L[i][0] != " ":
                break
            if L[i] == "":  # blank lines inside indented data belong to the data, as in decode
                j = i
                while j < n_lines and L[j] == "":
                    j += 1
                if j < n_lines and L[j][:1] == " " and (L[i - 1][:1] == " " or _BLOCK_HEAD.fullmatch(L[i - 1])):
                    i = j
                    continue
                break
            if _is_header(L[i]):
                notes.append({"line": i + 1, "message": "no blank line before this header"})
                break
            i += 1
        part = L[start:i]
        try:
            m = decode("\n".join(part))[0]
            if m["id"] in ids:
                raise PlainwireError(f"line 1: duplicate id {m['id']}")
            ids.add(m["id"])
            messages.append(m)
            last = m
            if not re.search(r"\d", m["id"], re.A) and len(part) == 1:
                notes.append({"line": start + 1, "message": f'"{_trim(part[0])}" may be ordinary text'})
            for n, s in enumerate(part):
                f = _TRAILING_ZERO(s)
                if f:
                    value = _num_text(float(f[2]))
                    if not value.endswith("0"):
                        notes.append({"line": start + n + 1, "message":
                                      f"{f[1]}: {f[2]} was read as the number {value}. Quote it if it is a version or code"})
        except PlainwireError as e:
            hit = re.fullmatch(r"line (\d+): (.*)", str(e), re.S)
            fail(start + (int(hit[1]) if hit else 1), hit[2] if hit else str(e))
    return done()


class PreparedThread:
    """Borrow a thread for repeated lookups. Treat inputs and targets as read-only."""

    def __init__(self, messages):
        self._index = _index(messages)

    def resolve(self, ref):
        return _follow(ref, self._index)

    def expand(self, msg):
        return _expand_indexed(msg, self._index)


def prepare(messages):
    return PreparedThread(messages)


def compact(messages):
    """Share repeated top-level text within the same sender and recipient list."""
    result, routes = decode(encode(messages)), {}

    def literal(v):
        if _is_ref(v):
            raise PlainwireError("compact requires reference-free input")
        if isinstance(v, (dict, list)):
            for child in (v.values() if isinstance(v, dict) else v):
                literal(child)

    for msg in result:
        literal(msg["body"])
        route = (msg.get("from"), tuple(msg.get("to", [])))
        seen, pending = routes.setdefault(route, {}), {}
        for key, value in msg["body"].items():
            if not _KEY(key) or not isinstance(value, str) or len(value.encode("utf-16-le")) < 32:
                continue
            target = seen.get(value)
            if target and len(target) + 1 < _size(value):
                msg["body"][key] = {"$ref": target}
            elif not target:
                pending[value] = msg["id"] + "." + key
        seen.update(pending)
    return result
