// Plainwire 0.2 reference codec. No dependencies. Node 18+ or any modern browser.
// Message model: { act, id, to?: string[], re?: id, from?: string, body?: object }
// A reference to an earlier message is { $ref: "12.cause" }, written ^12.cause
export const ACTS = ['ask', 'tell', 'done', 'fail', 'hold', 'pass', 'ok', 'stop'];
const KEY = /^[A-Za-z_][\w-]*$/, NAME = /^[\w./@-]+$/, REF = /^[\w-]+(\.[A-Za-z_][\w-]*)*$/;
const NUM = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isRef = v => isObj(v) && Object.keys(v).length === 1 && typeof v.$ref === 'string' && REF.test(v.$ref);
const isScalar = v => v === null || ['string', 'number', 'boolean'].includes(typeof v) || isRef(v);
const numericLike = s => /^[+-]?(?:NaN|Infinity|(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d*)?)$/.test(s);
const put = (o, k, v) => {
  if (k === '__proto__') throw new Error('key __proto__ is not allowed');
  if (Object.hasOwn(o, k)) throw new Error(`duplicate key "${k}"`);
  o[k] = v;
};

export const LIMITS = Object.freeze({ messageBytes: 65536, threadBytes: 1048576, depth: 32 });
const ID = /^[\w-]+$/;
const utf8 = new TextEncoder();
function checkSize(s, limit) {
  if (s.length > limit || utf8.encode(s).length > limit) throw Error('byte limit exceeded');
}
function checkID(id, ids) {
  if (typeof id !== 'string' || !ID.test(id)) throw Error('invalid id');
  if (ids.has(id)) throw Error('duplicate id ' + id);
  ids.add(id);
}
function checkHeader(m) {
  if (m.re !== undefined && (typeof m.re !== 'string' || !ID.test(m.re))) throw Error('invalid reply id');
  const valid = n => typeof n === 'string' && NAME.test(n);
  if (m.from !== undefined && !valid(m.from)) throw Error('invalid sender');
  if (m.to !== undefined && (!Array.isArray(m.to) || !m.to.length ||
      new Set(m.to).size !== m.to.length || !Array.from(m.to).every(valid))) throw Error('invalid recipients');
}
function number(n) {
  if (!Number.isFinite(n) || Object.is(n,-0) || (Number.isInteger(n) && !Number.isSafeInteger(n)))
    throw Error('unsafe number');
  return n;
}
// Compare normalized decimals so a rounded input cannot masquerade as a different decimal.
function decimal(s) {
  const [mantissa, exponent = '0'] = s.toLowerCase().split('e');
  const [whole, fraction = ''] = mantissa.replace(/^-/,'').split('.');
  const digits = (whole + fraction).replace(/^0+/,'');
  if (!digits) return '0';
  const significant = digits.replace(/0+$/,'');
  return significant + 'e' + (Number(exponent) - fraction.length + digits.length - significant.length);
}
function parseNumber(s) {
  const n = number(Number(s));
  if (decimal(s) !== decimal(String(n))) throw Error('numeric precision loss');
  return n;
}
// Inspect JSON before parsing loses duplicate keys or rounds numbers.
function json(s) {
  const stack = [];
  const tokens = /"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?|[{}\[\]:]|true|false|null|[,\s]+/gy;
  let t, prev;
  while ((t = tokens.exec(s))) {
    const v = t[0];
    if (/^[,\s]/.test(v)) continue;
    if (v === '{' || v === '[') {
      if (stack.length >= LIMITS.depth) throw Error('depth limit exceeded');
      stack.push(new Set());
    } else if (v === '}' || v === ']') stack.pop();
    else if (v === ':' && prev?.startsWith('"')) {
      const key = JSON.parse(prev), keys = stack.at(-1);
      if (keys?.has(key)) throw Error('duplicate JSON key');
      keys?.add(key);
    } else if (/^[-0-9]/.test(v)) parseNumber(v);
    prev = v;
  }
  return JSON.parse(s);
}
function validate(v, depth = 0, seen = new Set()) {
  if (typeof v === 'number') return number(v);
  if (typeof v === 'string' && /[\uD800-\uDFFF]/u.test(v)) throw Error('invalid Unicode');
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return;
  if (typeof v !== 'object' || seen.has(v)) throw Error('unsupported or cyclic value');
  if (depth > LIMITS.depth) throw Error('depth limit exceeded');
  const keys = Object.keys(v);
  if (Reflect.ownKeys(v).length !== keys.length + Number(Array.isArray(v))) throw Error('hidden or symbol key');
  if (Array.isArray(v) ? keys.length !== v.length || keys.some((k,i)=>k!==String(i)) :
      ![Object.prototype,null].includes(Object.getPrototypeOf(v))) throw Error('expected plain JSON data');
  if (Object.hasOwn(v,'$ref') && !isRef(v)) throw Error('invalid reference');
  seen.add(v);
  for (const k of keys) {
    if (k === '__proto__' || /[\uD800-\uDFFF]/u.test(k)) throw Error('forbidden key');
    validate(v[k], depth+1, seen);
  }
  seen.delete(v);
}

function scalar(v, inList) {
  if (isRef(v)) return '^' + v.$ref;
  if (typeof v !== 'string') {
    if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('number must be finite');
    return JSON.stringify(v);
  }
  const quote = v === '' || v !== v.trim() || /^["^]/.test(v) || /[\x00-\x1f]/.test(v) ||
    numericLike(v) || ['true', 'false', 'null'].includes(v) || (inList && v.includes(','));
  return quote ? JSON.stringify(v) : v;
}
function unscalar(s) {
  s = s.trim();
  if (s[0] === '"') return JSON.parse(s);
  if (s === 'true') return true; if (s === 'false') return false; if (s === 'null') return null;
  if (NUM.test(s)) return parseNumber(s);
  if (numericLike(s)) throw Error('unsafe number');
  if (s[0] === '^' && !REF.test(s.slice(1))) throw Error('invalid reference');
  if (s[0] === '^' && REF.test(s.slice(1))) return { $ref: s.slice(1) };
  return s;
}
function split(s) { // comma split that respects "quoted, values"
  const out = []; let cur = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === '\\') cur += s[++i] ?? ''; else if (c === '"') q = false; }
    else if (c === '"' && cur.trim() === '') { q = true; cur += c; }
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  if (q) throw new Error('unclosed quote');
  out.push(cur);
  if (out.some(x => !x.trim())) throw Error('quote empty cells');
  return out.map(unscalar);
}
const flat = v => isObj(v) && !isRef(v) && Object.keys(v).length > 0 && Object.keys(v).every(k => KEY.test(k));
const table = a => a.length > 0 && a.every(r => flat(r) && Object.values(r).every(isScalar) &&
  Object.keys(r).join() === Object.keys(a[0]).join());

function field(k, v, out) {
  if (typeof v === 'string' && v.length > LIMITS.messageBytes) throw Error('byte limit exceeded');
  if (typeof v === 'string' && v.includes('\n') && !/[\x00-\x08\x0b-\x1f]/.test(v))
    out.push(`${k}|:`, ...v.split('\n').map(l => ' ' + l));
  else if (isScalar(v)) out.push(`${k}: ${scalar(v)}`);
  else if (Array.isArray(v) && v.length && v.every(isScalar)) out.push(`${k}[]: ${v.map(x => scalar(x, true)).join(', ')}`);
  else if (Array.isArray(v) && table(v)) {
    const cols = Object.keys(v[0]);
    out.push(`${k}[${cols.join(',')}]:`, ...v.map(r => ' ' + cols.map(c => scalar(r[c], true)).join(',')));
  } else if (flat(v)) for (const [c, x] of Object.entries(v)) field(`${k}.${c}`, x, out);
  else out.push(`${k}=${JSON.stringify(v)}`);
}
export function encode(m) {
  const ids = new Set(), parts = [];
  let bytes = 0;
  for (const msg of Array.isArray(m) ? m : [m]) {
    checkID(msg.id, ids);
    checkHeader(msg);
    if (msg.to) validate(msg.to);
    if (Object.keys(msg).some(k => !['act','id','from','to','re','body'].includes(k))) throw Error('unknown message property');
    if (msg.body !== undefined && !isObj(msg.body)) throw Error('body must be an object');
    validate(msg.body ?? {});
    const part = encodeOne(msg);
    checkSize(part, LIMITS.messageBytes);
    bytes += utf8.encode(part).length + (parts.length ? 1 : 0);
    if (bytes > LIMITS.threadBytes) throw Error('thread byte limit exceeded');
    parts.push(part);
  }
  return parts.join('\n');
}
function encodeOne(m) {
  if (!ACTS.includes(m.act)) throw new Error(`unknown act "${m.act}"`);
  let h = `${m.act} ${m.id}`;
  if (m.to?.length) h += ` >${m.to.join(',')}`;
  if (m.re != null) h += ` re ${m.re}`;
  if (m.from) h += ` from ${m.from}`;
  const out = [h];
  for (const [k, v] of Object.entries(m.body ?? {})) {
    if (k === '__proto__') throw new Error('key __proto__ is not allowed');
    if (KEY.test(k)) field(k, v, out); else out.push(`${JSON.stringify(k)}=${JSON.stringify(v)}`);
  }
  return out.join('\n') + '\n';
}

export function decode(text) { // returns an array of messages; throws with a line number
  if (typeof text !== 'string') throw Error('expected text');
  checkSize(text, LIMITS.threadBytes);
  if (/\r(?!\n)/.test(text)) throw Error('bare carriage return');
  const ids = new Set();
  let start = 0;
  const finish = end => {
    if (!m) return;
    try {
      checkSize(L.slice(start,end).join('\n') + '\n', LIMITS.messageBytes);
      validate(m.body);
    } catch (e) { throw Error('line ' + (start+1) + ': ' + e.message); }
  };
  const L = text.replace(/\r\n/g, '\n').split('\n'), msgs = []; let m = null, i = 0;
  const block = () => {
    const rows = [];
    for (;; i++) {
      if (L[i]?.[0] === ' ') { rows.push(L[i].slice(1)); continue; }
      let j = i; while (L[j] === '') j++;           // tolerate blank lines whose indent was stripped
      if (j > i && L[j]?.[0] === ' ') { while (i < j) { rows.push(''); i++; } i--; continue; }
      return rows;
    }
  };
  while (i < L.length) {
    const n = i + 1, line = L[i++];
    try {
      if (line.trim() === '') { finish(i-1); m = null; continue; }
      if (!m) {
        const h = line.trim().match(/^([a-z]+) ([\w./@-]+)(?: >([\w./@,-]+))?(?: re ([\w./@-]+))?(?: from ([\w./@-]+))?$/);
        if (!h || !ACTS.includes(h[1])) throw new Error(`expected a header like "ask 1 >name", got "${line}"`);
        m = { act: h[1], id: h[2] };
        if (h[3]) m.to = h[3].split(','); if (h[4]) m.re = h[4]; if (h[5]) m.from = h[5];
        start = i-1;
        checkID(m.id, ids);
        checkHeader(m);
        m.body = {}; msgs.push(m); continue;
      }
      let f;
      if ((f = line.match(/^("(?:[^"\\]|\\.)*")=(.*)$/s))) { put(m.body, JSON.parse(f[1]), json(f[2])); continue; }
      f = line.match(/^([A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*)(\||\[[^\]]*\])?([:=])(.*)$/s);
      if (!f) throw new Error(`cannot read "${line}"`);
      const [, path, kind, sep, rest] = f; let v;
      if (kind && kind !== '[]' && rest.trim()) throw Error('block content must be on indented lines');
      if (path.split('.').length > LIMITS.depth) throw Error('depth limit exceeded');
      if (sep === '=') { if (kind) throw new Error('= takes plain JSON'); v = json(rest); }
      else if (kind === '|') v = block().join('\n');
      else if (kind === '[]') v = rest.trim() === '' ? [] : split(rest);
      else if (kind) {
        const cols = kind.slice(1, -1).split(',').map(c => c.trim());
        if (new Set(cols).size !== cols.length || !cols.every(c => KEY.test(c))) throw new Error('bad column name');
        v = block().filter(r => r.trim() !== '').map((r, j) => {
          const cells = split(r);
          if (cells.length !== cols.length) throw new Error(`row ${j + 1} has ${cells.length} cells, expected ${cols.length}`);
          const o = {}; cols.forEach((c, x) => put(o, c, cells[x])); return o;
        });
      } else v = unscalar(rest);
      const parts = path.split('.'), last = parts.pop(); let o = m.body;
      for (const p of parts) {
        if (!Object.hasOwn(o, p)) put(o, p, {});
        o = o[p]; if (!isObj(o)) throw new Error(`"${p}" is not an object`);
      }
      put(o, last, v);
    } catch (e) { throw new Error(`line ${n}: ${e.message}`); }
  }
  finish(i);
  return msgs;
}

export function resolve(ref, msgs) { // look up { $ref } in the thread; follows chained references
  if (!isRef(ref)) throw Error('invalid reference');
  const ids = new Set(), index = new Map();
  for (const msg of msgs) { checkID(msg.id, ids); index.set(msg.id,msg); }
  const seen = new Set(); let v = ref;
  while (isRef(v)) {
    if (seen.has(v.$ref)) throw new Error(`circular reference ^${v.$ref}`); seen.add(v.$ref);
    const [id, ...path] = v.$ref.split('.'), msg = index.get(id);
    if (!msg) throw new Error(`no message ${id}`);
    v = path.reduce((o, k) => isObj(o) && Object.hasOwn(o, k) ? o[k] : undefined, msg.body);
    if (v === undefined) throw new Error(`nothing at ^${ref.$ref}`);
  }
  return v;
}
