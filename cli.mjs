#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { encode, decode, read, check, parseMessages, compact, prepare } from './plainwire.mjs';
const HELP = `Usage: plainwire <command> [file]     reads standard input when no file is given

  encode   JSON message or array to Plainwire
  compact  JSON to Plainwire with repeated text shared via references
  expand   Plainwire to JSON with references replaced by values
  decode   Plainwire to JSON (strict)
  read     raw model reply to JSON, with errors, notes and text to send back
  check    exit 1 if a thread has bad syntax, broken replies or broken references
  stats    compare sizes with minified JSON (input may be JSON or Plainwire)`;
const [cmd, file] = process.argv.slice(2);
if (!['compact', 'expand', 'encode', 'decode', 'read', 'check', 'stats'].includes(cmd)) { console.log(HELP); process.exit(cmd && !/^(-h|--help|help)$/.test(cmd) ? 2 : 0); }
const print = v => console.log(JSON.stringify(v, null, 2));
try {
  const text = new TextDecoder('utf-8', {fatal:true}).decode(readFileSync(file ?? 0));
  if (cmd === 'encode') process.stdout.write(encode(parseMessages(text)));
  if (cmd === 'compact') process.stdout.write(encode(compact(parseMessages(text))));
  if (cmd === 'expand') {
    const msgs = decode(text), thread = prepare(msgs);
    let bytes = 0;
    const expanded = msgs.map(msg => {
      const result = thread.expand(msg);
      bytes += Buffer.byteLength(encode(result)) + (bytes ? 1 : 0);
      if (bytes > 1048576) throw Error('expanded thread exceeds byte limit');
      return result;
    });
    print(expanded);
  }
  if (cmd === 'decode') print(decode(text));
  if (cmd === 'read') { const r = read(text); print(r); process.exitCode = r.ok ? 0 : 1; }
  if (cmd === 'check') {
    const msgs = decode(text), bad = check(msgs);
    for (const p of bad) console.error(`message ${p.id}, ${p.path}: ${p.message}`);
    if (!bad.length) console.log(`ok: ${msgs.length} messages`);
    process.exitCode = bad.length ? 1 : 0;
  }
  if (cmd === 'stats') {
    const msgs = /^\s*[[{]/.test(text) ? [parseMessages(text)].flat() : decode(text);
    const mini = readFileSync(new URL('./MINI.md', import.meta.url), 'utf8');
    let unit = 'bytes', count = s => Buffer.byteLength(s);
    try { const t = await import('gpt-tokenizer/encoding/o200k_base'); unit = 'o200k tokens'; count = s => t.encode(s).length; } catch { console.log('Install gpt-tokenizer to count tokens. Showing bytes.'); }
    const j = count(JSON.stringify(msgs)), p = count(encode(msgs)), m = count(mini), saved = j - p;
    console.log(`${msgs.length} messages, ${unit}\nminified JSON  ${j}\nPlainwire      ${p}  (${(100 * saved / j).toFixed(1)}% smaller)\nMINI.md        ${m}`);
    console.log(saved <= 0 ? 'JSON is smaller for this input.' : saved > m ? `Net saving after the instructions: ${saved - m}` : `The instructions cost more than this input saves. It takes about ${Math.ceil(m / saved)} times this much traffic per copy of MINI.md to break even.`);
  }
} catch (e) { console.error(`plainwire: ${e.message}`); process.exit(1); }
