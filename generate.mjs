// Seeded random threads for crosscheck.mjs, weighted toward awkward text, numbers and references.
import { ACTS } from './plainwire.mjs';
export function random(seed) { // mulberry32
  return n => { let t = seed = (seed + 0x6D2B79F5) | 0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n); };
}
const S = ['', ' a', 'a, b', 'true', '007', '1e5', '-3', '^12.x', '"q"', 'a: b', 'x\ny', '\n', 'a\n\n\nb\n', 'tab\there', 'cr\r\nlf', 'é 漢字 🚀', 'a=b', '[]', 'ask 1', 'ok thanks', '\\', 'a"b,"c', '\u2028', '\u0085', 'x\u001c', '\u00a0y', '\u007f', 'C:\\x', '-', '{}', 'NaN', '3.10', '```\nask 9\n\nb: 1\n```', 'limit: none'];
const K = ['goal', 'a-b', '_x', 'weird key', 'a.b', '', '1x', '"', 'constructor', 'toString', 'é', '\n'];
const X = [0.1, 1e-7, 1.5e-6, 0.00001234, 5e-324, 1.7976931348623157e-300, 123456789.125, 9007199254740991, -9007199254740991, 0, 100, -0.5];
export function thread(R) {
  const refs = ['0', '0.goal', '1.goal', '1.a-b', '2._x', '0._x.goal', '9.x'];
  const sc = () => [() => S[R(S.length)], () => R(1000) / 8 - 40, () => X[R(X.length)], () => !!R(2), () => null, () => ({ $ref: refs[R(refs.length)] })][R(6)]();
  const obj = d => Object.fromEntries(Array.from({ length: R(5) }, () => [K[R(K.length)], val(d)]));
  const val = d => { const k = d ? R(6) : 0;
    if (k < 3) return sc();
    if (k === 3) return Array.from({ length: R(4) }, () => val(d - 1));
    if (k === 4) { const c = ['p', 'q', 'r'].slice(0, 1 + R(3)); return Array.from({ length: 1 + R(3) }, () => Object.fromEntries(c.map(x => [x, sc()]))); }
    return obj(d - 1); };
  return Array.from({ length: 1 + R(3) }, (_, j) => ({ act: ACTS[R(8)], id: String(j), ...(R(2) && { to: ['a', 'b/c'].slice(R(2)) }), ...(R(2) && { re: String(R(3)) }), ...(R(2) && { from: 'me' }), body: obj(3) }));
}
// Threads with no references and plenty of repeated text, for compact.
export function repeats(R) {
  const T = ['x'.repeat(15), 'x'.repeat(16), '🎯'.repeat(8), 'do not deploy without approval', 'line one\nline two\nthree', '  padded text here  ', '^12.x looks like a ref', '1234567890123456'];
  const v = [() => T[R(T.length)], () => T[R(3)], () => R(9), () => ({ in: T[R(T.length)] }), () => [T[R(T.length)]]];
  return Array.from({ length: 2 + R(5) }, (_, j) => ({ act: 'tell', id: ['m', 'long-identifier-number-'][R(2)] + j, ...(!R(4) && { from: 'a' }), ...(!R(4) && { to: [['x'], ['x', 'y'], ['y', 'x']][R(3)] }),
    body: Object.fromEntries(Array.from({ length: R(5) }, () => [K[R(K.length)], v[R(v.length)]()])) }));
}
