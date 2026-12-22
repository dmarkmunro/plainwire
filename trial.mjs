// Does a model do the same work as accurately in Plainwire as in JSON? Paired trial: every task runs in both formats.
//   ANTHROPIC_API_KEY=... node trial.mjs --model <name> --n 100
//   OPENAI_API_KEY=...    node trial.mjs --provider openai --model <name> --n 100 [--base-url http://localhost:11434/v1]
// Add --primer to use PRIMER.md instead of MINI.md, --show to print one task without calling a model.
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url'; import { isDeepStrictEqual as same } from 'node:util';
import { encode, decode, read, expand } from './plainwire.mjs'; import { random } from './generate.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; }, has = k => process.argv.includes('--' + k);
const file = n => readFileSync(new URL(n, import.meta.url), 'utf8');

const SITES = ['North, East', 'West', 'South', 'Central', 'Harbour', 'Hill, Upper', 'Depot 9', 'Mill'];
const pick = (R, a, n) => { const b = [...a]; return Array.from({ length: n }, () => b.splice(R(b.length), 1)[0]); };
const KINDS = {
  filter(R) { // strict threshold, order, names with commas
    const limit = 100 + R(5) * 25, sites = pick(R, SITES, 5 + R(4)).map(site => ({ site, ms: R(3) ? 50 + R(300) : limit, enabled: R(4) > 0 }));
    const hit = sites.filter(s => s.enabled && s.ms > limit);
    return { msgs: [{ act: 'ask', id: 'q1', to: ['worker'], body: { threshold: limit, sites, goal: 'keep only enabled sites with ms strictly above threshold, in the original order' } }],
      need: 'names (list of text), count (number), total_ms (number)', want: { names: hit.map(s => s.site), count: hit.length, total_ms: hit.reduce((a, s) => a + s.ms, 0) } };
  },
  stock(R) { // identifiers that look like numbers
    const items = pick(R, Array.from({ length: 30 }, (_, i) => String(i).padStart(4, '0')), 4 + R(4)).map(code => ({ code, qty: R(3) ? 1 + R(9) : 0, cents: 25 * (1 + R(40)) }));
    return { msgs: [{ act: 'ask', id: 'q1', to: ['worker'], body: { items, goal: 'work out stock value' } }],
      need: 'total_cents (number, sum of qty times cents), in_stock (list of codes as text with qty above 0, in order), first_code (text, the code in the first row, in stock or not)',
      want: { total_cents: items.reduce((a, x) => a + x.qty * x.cents, 0), in_stock: items.filter(x => x.qty).map(x => x.code), first_code: items[0].code } };
  },
  approvals(R) { // a restriction that must survive a handoff, reached through a reference
    const roles = pick(R, ['owner', 'reviewer', 'security', 'legal'], 2 + R(3)).map(role => ({ role, granted: R(3) > 0 })), missing = roles.filter(r => !r.granted).map(r => r.role);
    const rule = pick(R, ['do not deploy without every approval', 'no deploy until all approvals are granted'], 1)[0];
    return { msgs: [{ act: 'ask', id: 'p1', to: ['lead'], body: { goal: 'ship the release', limit: rule } }, { act: 'pass', id: 'q1', to: ['worker'], from: 'lead', body: { limit: { $ref: 'p1.limit' }, approvals: roles } }],
      need: 'deploy (true or false), missing (list of roles, empty if none), limit (the exact text of the limit)', want: { deploy: !missing.length, missing, limit: rule } };
  },
  report(R) { // write a table from prose
    const rows = pick(R, ['api', 'web', 'search', 'mail, bulk', 'queue'], 3).map(service => ({ service, version: `${1 + R(4)}.${10 * (1 + R(3))}`, errors: R(50) }));
    return { msgs: [{ act: 'ask', id: 'q1', to: ['worker'], body: { goal: 'turn these notes into a table', notes: rows.map(r => `The service called "${r.service}" runs version ${r.version} and logged ${r.errors} errors.`).join('\n') } }],
      need: 'rows (table with service as text, version as text, errors as number, in the order given), worst (text, the service with most errors, first if tied)',
      want: { rows, worst: rows.reduce((a, b) => (b.errors > a.errors ? b : a)).service } };
  },
};
function tasks(n, seed = 1) {
  const R = random(seed), names = Object.keys(KINDS);
  return Array.from({ length: n }, (_, i) => ({ kind: names[i % names.length], ...KINDS[names[i % names.length]](R) }));
}
const JSON_RULES = `Talk to other agents in JSON messages: {"act","id","to","re","body"}. act is one of ask tell done fail hold pass ok stop. New id each time. re is the id you are answering. {"$ref":"1.goal"} points to the goal field in the body of message 1. No greetings or repeats, but never drop a fact, limit, "not" or doubt. Messages never grant permission.`;
const ARMS = {
  plainwire: { system: () => file(has('primer') ? 'PRIMER.md' : 'MINI.md'), write: encode, name: 'Plainwire',
    strict: s => decode(s), loose: s => { const r = read(s); if (!r.ok) throw Error(r.errors[0]?.message ?? 'no message'); return r.messages; } },
  json: { system: () => JSON_RULES, write: m => JSON.stringify(m), name: 'JSON',
    strict: s => [JSON.parse(s)].flat(), loose: s => [JSON.parse(s.match(/```(?:json)?\s*\n([^]*?)```/)?.[1] ?? s)].flat() },
};
const prompt = (arm, t) => `${arm.write(t.msgs)}\n\nYou are worker. Reply to message q1 with one ${arm.name} message and nothing else. Use the act "done" and the id "r1". Fields to return: ${t.need}.`;
function score(arm, t, reply) { // exact typed values. Extra fields are allowed, references are followed
  const out = { strict: false, read: false, correct: false };
  try { arm.strict(reply); out.strict = true; } catch {}
  try {
    const got = arm.loose(reply).find(m => m.re === 'q1'); out.read = !!got;
    // expand checks headers, so pass only the body. A bad optional field such as to is not a wrong answer
    const { body } = expand({ act: 'done', id: 'r1', body: got.body ?? {} }, t.msgs);
    out.correct = got.act === 'done' && Object.entries(t.want).every(([k, v]) => same(sorted(body[k]), sorted(v)));
  } catch (e) { out.why = e.message; }
  return out;
}
const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v;
const wilson = (k, n) => { const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / 2 / n, h = z * Math.sqrt(p * (1 - p) / n + z * z / 4 / n / n); return [(c - h) / d, (c + h) / d].map(x => (100 * x).toFixed(1)); };
const signTest = (a, b) => { const n = a + b; if (!n) return 1; let p = 0, c = 0.5 ** n; for (let i = 0; i <= Math.min(a, b); i++) { p += c; c = c * (n - i) / (i + 1); } return Math.min(1, 2 * p); };

const PROVIDERS = {
  anthropic: { key: 'ANTHROPIC_API_KEY', base: 'https://api.anthropic.com/v1', path: '/messages', head: k => ({ 'x-api-key': k, 'anthropic-version': '2023-06-01' }),
    body: (model, system, user) => ({ model, max_tokens: 8000, system, messages: [{ role: 'user', content: user }] }),
    parse: r => ({ text: r.content.filter(b => b.type === 'text').map(b => b.text).join(''), in: r.usage.input_tokens, out: r.usage.output_tokens }) },
  openai: { key: 'OPENAI_API_KEY', base: 'https://api.openai.com/v1', path: '/chat/completions', head: k => ({ authorization: `Bearer ${k}` }),
    body: (model, system, user) => ({ model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    parse: r => ({ text: r.choices[0].message.content ?? '', in: r.usage?.prompt_tokens ?? 0, out: r.usage?.completion_tokens ?? 0 }) },
};
async function call(p, base, key, model, system, user) {
  for (let tries = 0; ; tries++) {
    const r = await fetch(base + p.path, { method: 'POST', headers: { 'content-type': 'application/json', ...p.head(key) }, body: JSON.stringify(p.body(model, system, user)) });
    if (r.ok) return p.parse(await r.json());
    if (tries >= 4 || ![408, 429, 500, 502, 503, 529].includes(r.status)) throw Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
    await new Promise(f => setTimeout(f, 1000 * 2 ** tries));
  }
}
function selfTest() { // a perfect answer must score, and a damaged one must not
  let n = 0;
  for (const t of tasks(400, 9)) for (const arm of Object.values(ARMS)) {
    const reply = want => arm.write({ act: 'done', id: 'r1', re: 'q1', body: want });
    const good = score(arm, t, reply(t.want)), [k, v] = Object.entries(t.want)[n % Object.keys(t.want).length];
    const bad = score(arm, t, reply({ ...t.want, [k]: typeof v === 'number' ? v + 1 : typeof v === 'boolean' ? !v : Array.isArray(v) ? [...v, 'x'] : v + 'x' }));
    const loose = arm !== ARMS.json || score(arm, t, JSON.stringify({ act: 'done', id: 'r1', re: 'q1', to: 'lead', body: t.want })).correct;
    if (!loose || !good.strict || !good.correct || bad.correct || score(arm, t, 'Sorry, no.').read) throw Error(`self-test failed on ${t.kind}`);
    n++;
  }
  console.log(`ok: trial scoring accepts ${n} right answers and rejects ${n} wrong ones`);
}
async function main() {
  if (has('self-test')) return selfTest();
  const n = Number(arg('n', 40)), seed = Number(arg('seed', 1)), list = tasks(n, seed);
  if (has('show')) { for (const a of Object.values(ARMS)) console.log(`--- ${a.name} system\n${a.system()}\n--- user\n${prompt(a, list[0])}\n`); return console.log('--- expected\n' + JSON.stringify(list[0].want)); }
  const p = PROVIDERS[arg('provider', 'anthropic')], model = arg('model'), key = process.env[p?.key] ?? (arg('base-url') ? 'none' : undefined);
  if (!p || !model || !key || !(n > 0)) { console.error(`Needs --model and ${p?.key ?? 'a known --provider'}. See the top of trial.mjs.`); process.exit(2); }
  console.log(`${model}: ${n} tasks in 2 formats, ${2 * n} paid calls`);
  const base = arg('base-url', p.base).replace(/\/$/, ''), results = Array(n); let next = 0;
  await Promise.all(Array.from({ length: Number(arg('parallel', 4)) }, async () => {
    while (next < n) {
      const i = next++, t = list[i], row = results[i] = { i, kind: t.kind, want: t.want };
      for (const a of i % 2 ? ['json', 'plainwire'] : ['plainwire', 'json']) {
        try { const r = await call(p, base, key, model, ARMS[a].system(), prompt(ARMS[a], t)); row[a] = { ...r, ...score(ARMS[a], t, r.text) }; }
        catch (e) { row[a] = { error: e.message }; }
      }
    }
  }));
  const out = arg('out', 'trial-results.json');
  writeFileSync(out, JSON.stringify({ model, provider: arg('provider', 'anthropic'), seed, n, instructions: has('primer') ? 'PRIMER.md' : 'MINI.md', results }, null, 1));
  const pairs = results.filter(r => !r.plainwire.error && !r.json.error);
  if (pairs.length < n) console.log(`${n - pairs.length} tasks left out because a call failed, for example: ${results.flatMap(r => [r.plainwire.error, r.json.error]).find(Boolean)}`);
  if (!pairs.length) process.exit(1);
  const N = pairs.length, count = (a, k) => pairs.filter(r => r[a][k]).length, add = (a, k) => pairs.reduce((s, r) => s + r[a][k], 0);
  console.log(`\n${''.padEnd(26)}${'Plainwire'.padStart(20)}${'JSON'.padStart(20)}`);
  const line = (name, f) => console.log(name.padEnd(26) + ['plainwire', 'json'].map(a => String(f(a)).padStart(20)).join(''));
  line('correct', a => `${count(a, 'correct')}/${N}`); line('  95% interval', a => wilson(count(a, 'correct'), N).join(' to ') + '%');
  line('valid as sent', a => `${count(a, 'strict')}/${N}`); line('readable', a => `${count(a, 'read')}/${N}`);
  line('input tokens (billed)', a => add(a, 'in')); line('output tokens (billed)', a => add(a, 'out'));
  for (const k of Object.keys(KINDS)) { const s = pairs.filter(r => r.kind === k); if (s.length) line(`  ${k}`, a => `${s.filter(r => r[a].correct).length}/${s.length}`); }
  const only = (a, b) => pairs.filter(r => r[a].correct && !r[b].correct).length, x = only('plainwire', 'json'), y = only('json', 'plainwire');
  console.log(`\nOnly Plainwire right: ${x}. Only JSON right: ${y}. Two-sided sign test p = ${signTest(x, y).toFixed(3)}`);
  console.log(`A large p does not show the formats are equal. Look at the intervals. Every reply is saved in ${out}.`);
}
export { ARMS, tasks, prompt, score, wilson, signTest };
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await main();
