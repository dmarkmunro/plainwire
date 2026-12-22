import assert from 'node:assert/strict'; import { encode, decode, resolve, read, ACTS } from './plainwire.mjs';
const varied = process.argv.includes("--varied");
let seed = 7;
const R = varied
  ? n => Math.floor((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) * n / 4294967296)
  : n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
const S = ['', ' a', 'a, b', 'true', '007', '1e5', '-3', '^12.x', '"q"', 'a: b', 'x\ny', '\n', 'a\n\n\nb\n', 'tab\there', 'cr\r\nlf', 'é 漢字 🚀', 'a=b', '[]', 'ask 1', '\\', 'a"b,"c', '\u2028', 'C:\\x', '-', '{}', 'NaN'];
const K = ['goal', 'a-b', '_x', 'weird key', 'a.b', '', '1x', '"', 'constructor', 'toString', 'é'];
const sc = () => [() => S[R(S.length)], () => R(1000) / 8 - 40, () => !!R(2), () => null, () => ({ $ref: '3.a.b' })][R(5)]();
const val = d => { const k = d ? R(6) : 0; if (k < 3) return sc();
  if (k === 3) return Array.from({ length: R(4) }, () => val(d - 1));
  if (k === 4) { const c = ['p', 'q', 'r'].slice(0, 1 + R(3)); return Array.from({ length: 1 + R(3) }, () => Object.fromEntries(c.map(x => [x, sc()]))); }
  return obj(d - 1); };
const obj = d => Object.fromEntries(Array.from({ length: R(5) }, () => [K[R(K.length)], val(d)]));
const N = 100000;
for (let i = 0; i < N; i++) {
  const ms = Array.from({ length: 1 + R(3) }, (_, j) => ({ act: ACTS[R(8)], id: String(j), ...(R(2) && { to: ['a', 'b/c'].slice(R(2)) }), ...(R(2) && { re: '9' }), ...(R(2) && { from: 'me' }), body: obj(3) }));
  const t = encode(ms); assert.deepEqual(decode(t), ms, t);
  const r = read(t); assert.ok(r.ok, t); assert.deepEqual(r.messages, ms, t);
}
const t = decode('ask 1\nfile: a.py\n\ndone 2 re 1\nfile: ^1.file\n');
assert.equal(resolve(t[1].body.file, t), 'a.py');
for (const bad of ['hello there', 'ask 1\n???', 'ask 1\na: 1\na: 2', 'ask 1\nt[a,b]:\n 1', 'ask 1\n__proto__.x: 1', 'ask 1\na[]: "x'])
  assert.throws(() => decode(bad), /line \d/);
assert.throws(() => resolve({ $ref: '1.x' }, decode('ask 1\nx: ^1.x')), /circular/);
console.log(`ok: ${N} random threads round-trip exactly through decode and read, errors report line numbers`);
