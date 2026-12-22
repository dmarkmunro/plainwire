// npm install && node bench.mjs     or without packages: node bench.mjs --bytes
import { readFileSync } from 'node:fs'; import { encode } from './plainwire.mjs';
const T = {};
if (process.argv.includes('--bytes')) {
  T.utf8_bytes = s => Buffer.byteLength(s);
} else {
  for (const name of ['o200k','cl100k']) {
    const {encode: tokenize} = await import('gpt-tokenizer/encoding/' + name + '_base');
    T[name] = s => tokenize(s).length;
  }
}
const ref = r => ({ $ref: r });
const svc = ['auth', 'billing', 'search', 'email', 'gateway', 'reports', 'uploads', 'cache', 'queue', 'web'];
const rows = Array.from({ length: 20 }, (_, i) => ({ id: 100 + i, service: svc[i % 10], region: i % 2 ? 'us-east' : 'ca-central', errors: (i * 37) % 91, healthy: i % 4 !== 0 }));
const cases = {
  'task handoff': {
    msgs: [{ act: 'ask', id: '1', to: ['reviewer'], body: { goal: 'find why login fails on Safari since the Tuesday release', have: ['src/auth.py', 'logs/web.txt'], limit: 'read only, 5 min', need: ['cause', 'fix'] } }],
    chatty: `Hi! I'm working on an issue where users are reporting that login has been failing on Safari since the Tuesday release. Could you please take a look and figure out why this is happening? I've gathered the relevant files for you: the authentication code is in src/auth.py and the web logs are in logs/web.txt. Please don't modify anything, this should be a read-only investigation, and try to keep it to about 5 minutes. When you're done, please let me know the cause of the problem and what fix you would recommend. Thanks!`,
    tight: `Find why login fails on Safari since the Tuesday release. See src/auth.py and logs/web.txt. Read only, 5 min. Report the cause and fix.` },
  'result': {
    msgs: [{ act: 'done', id: '2', re: '1', body: { cause: 'session cookie sets SameSite=None without Secure', fix: 'add Secure at src/auth.py line 41', sure: 0.9, src: 'reproduced on Safari 18, gone after fix' } }],
    chatty: `I've completed my investigation into the Safari login issue. After reviewing the authentication code and the logs, I found that the root cause is that the session cookie is being set with SameSite=None but without the Secure attribute, which Safari rejects. To fix this, I'd recommend adding the Secure attribute at line 41 of src/auth.py. I'm quite confident in this, around 90%, because I was able to reproduce the issue on Safari 18 and it went away after applying the fix. Let me know if you'd like me to look into anything else!`,
    tight: `Cause: the session cookie sets SameSite=None without Secure. Fix: add Secure at src/auth.py line 41. 90% sure: reproduced on Safari 18, gone after the fix.` },
  '20-row table': { msgs: [{ act: 'tell', id: '3', body: { status: rows } }] },
  '4-message thread': {
    msgs: [
      { act: 'ask', id: '1', to: ['research'], body: { goal: 'compare three managed Postgres hosts for a 200 GB database in Canada', limit: 'under 400 CAD per month, daily backups required', need: ['price', 'backup policy', 'region'] } },
      { act: 'hold', id: '2', re: '1', body: { need: 'is high availability required? it doubles the price' } },
      { act: 'tell', id: '3', re: '2', body: { answer: 'no, single node is fine' } },
      { act: 'pass', id: '4', to: ['writer'], body: { goal: 'write a one page recommendation', have: [ref('1.goal'), ref('1.limit'), ref('3.answer')] } }],
    chatty: `Hi, could you please compare three managed Postgres hosts for a 200 GB database located in Canada? The budget is under 400 CAD per month and daily backups are required. For each one, I'd like the price, the backup policy and the region.
Thanks for the request. Before I continue comparing the managed Postgres hosts, I have a question: is high availability required? I'm asking because it would double the price.
Good question! No, high availability is not required. A single node is fine for this.
Hi, I'm handing this task over to you. Please write a one page recommendation. For context, we are comparing three managed Postgres hosts for a 200 GB database in Canada. The budget is under 400 CAD per month, daily backups are required, and high availability is not needed, so a single node is fine.`,
    tight: `Compare three managed Postgres hosts for a 200 GB database in Canada. Under 400 CAD per month, daily backups required. Report price, backup policy, region.
Is high availability required? It doubles the price.
No, single node is fine.
Write a one page recommendation comparing three managed Postgres hosts for a 200 GB database in Canada. Under 400 CAD per month, daily backups required, single node is fine.` } };
const pad = (s, n) => String(s).padStart(n), file = n => readFileSync(new URL(n, import.meta.url), 'utf8');
let toon = null; try { toon = (await import('@toon-format/toon')).encode; } catch {}
for (const [tn, f] of Object.entries(T)) {
  const sum = { json: 0, toon: 0, plain: 0 };
  console.log(`\n${tn.padEnd(18)}${['chatty', 'tight', 'json', 'json-min', 'toon', 'plainwire'].map(x => pad(x, 10)).join('')}`);
  for (const [n, c] of Object.entries(cases)) {
    const min = JSON.stringify(c.msgs), t = toon?.(c.msgs), p = encode(c.msgs);
    sum.json += f(min); sum.toon += t ? f(t) : 0; sum.plain += f(p);
    console.log(n.padEnd(18) + [c.chatty, c.tight, JSON.stringify(c.msgs, null, 2), min, t, p].map(s => pad(s ? f(s) : '-', 10)).join(''));
  }
  console.log('total'.padEnd(48) + pad(sum.json, 10) + pad(sum.toon || '-', 10) + pad(sum.plain, 10));
  console.log(`smaller than minified JSON: ${(100 * (1 - sum.plain / sum.json)).toFixed(1)}%`);
  for (const n of ['MINI.md', 'PRIMER.md']) console.log(`${n} costs ${f(file(n))}, the four examples save ${sum.json - sum.plain}`);
}
if (process.argv.includes('--examples')) for (const c of Object.values(cases)) console.log('\n' + encode(c.msgs));
