// Compare the JavaScript and Python codecs on the same inputs. Needs python3. Run: npm run crosscheck
// Half the texts are valid. The rest are damaged at random, because agreeing on what to reject matters too.
import assert from 'node:assert/strict'; import { spawnSync } from 'node:child_process';
import { encode, decode, read, check, expand, compact, prepare } from './plainwire.mjs';
import { thread, repeats, random } from './generate.mjs';
const N = Number(process.argv[2] ?? 20000), R = random(20260203), rows = [];
const attempt = f => { try { return { ok: f() }; } catch (e) { return { error: true }; } };
const noise = ['', ' ', '\n', '\n\n', ',', '"', '^', '\\', ': ', '[]', '|:', '=', '{', '}', '[', '-', '0', '1.50', 'e9', '\t', '\u00a0', '\u2028', '\u0085', '\u001c', '\ufeff', '\r\n', '\r', 'ask 1', '```\n', '__proto__', '٣', 'é'];
const damage = s => { for (let n = 1 + R(3); n--;) { const a = R(s.length + 1), b = R(3) ? a : a + R(6); s = s.slice(0, a) + noise[R(noise.length)] + s.slice(b); } return s; };
const observe = t => { const r = read(t); return { ok: r.ok, messages: r.messages, errors: r.errors.map(e => e.line), notes: r.notes, ignored: r.ignored }; };
let accepted = 0, rejected = 0, shared = 0;
for (let i = 0; i < N; i++) {
  const msgs = thread(R), clean = encode(msgs), text = i % 2 ? damage(clean) : clean;
  if (/[\ud800-\udfff]/.test(text.replace(/[\ud800-\udbff][\udc00-\udfff]/g, ''))) continue;
  const d = attempt(() => decode(text)); d.ok ? accepted++ : rejected++;
  const plain = repeats(R), small = compact(plain), wire = encode(small), p = prepare(decode(wire));
  assert.deepEqual(small.map(m => p.expand(m)), plain); assert.deepEqual(check(small), []); assert.ok(Buffer.byteLength(wire) <= Buffer.byteLength(encode(plain)));
  shared += wire.split(': ^').length - 1;
  rows.push(JSON.stringify({ plain, wire, msgs, clean, text, decoded: d, again: d.ok ? encode(d.ok) : null, read: observe(text), check: check(msgs), expand: attempt(() => msgs.map(m => expand(m, msgs))) }));
}
const py = spawnSync('python3', ['-I', new URL('./python/crosscheck.py', import.meta.url).pathname], { input: rows.join('\n'), encoding: 'utf8', maxBuffer: 1 << 28 });
if (py.status !== 0) { console.error((py.stdout + py.stderr + (py.error ?? '')).slice(0, 3000)); process.exit(1); }
console.log(`ok: JavaScript and Python agree on ${rows.length} threads (${accepted} accepted, ${rejected} rejected by both)`);
console.log(`ok: compact restored ${rows.length} threads exactly in both, sharing ${shared} repeated texts`);
