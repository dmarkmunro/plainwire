# Plainwire

A compact message format for AI agents, written in plain words.

![Plainwire 0.4. Two AI agents joined by many strands of light that narrow into one beam. 38% fewer tokens than minified JSON across four benchmark examples, instructions not included.](plainwire.png)

```
ask 1 >reviewer
goal: find why login fails on Safari
have[]: src/auth.py, logs/web.txt
limit: read only, 5 min
need[]: cause, fix

done 2 re 1
cause: session cookie sets SameSite=None without Secure
fix: add Secure at src/auth.py line 41
sure: 0.9
src: reproduced on Safari 18, gone after fix
```

**New in 0.4.0:** `prepare` speeds up repeated lookups and `compact` shares repeated text across messages. Wire 0.2 readers can read both. See the [guide](GUIDE.md) and [results](TEST-RESULTS.md).

People can read it, software can check it and it takes fewer tokens than JSON.

**Status:** package 0.4.0, wire format 0.2, experimental. The format may change.

**Start here:** [GUIDE.md](GUIDE.md) covers installing it, teaching it to an agent and sending your first message. [How Plainwire works](How-Plainwire-Works.pdf) (PDF) explains it step by step, starting with a one-page summary.

## When it pays off

Token counts with the o200k tokenizer. Lower is better.

| Message | Tight English | Minified JSON | TOON | Plainwire | Saved against JSON |
|---|---:|---:|---:|---:|---:|
| Task handoff | **33** | 59 | 71 | 47 | 12 |
| Result | **40** | 60 | 60 | 49 | 11 |
| 4-message thread | **87** | 156 | 191 | 110 | 46 |
| 20-row table | not tested | 437 | 271 | **233** | 204 |
| All four | | 712 | 593 | 439 | 273 (38.3%) |

The agent also needs instructions. [MINI.md](MINI.md) costs 169 tokens each time it is in context and [PRIMER.md](PRIMER.md) costs 530.

- **Use it** for tables and long threads. One 20-row table pays for MINI.md.
- **Skip it** for a few short messages. It takes about 15 handoffs to pay for MINI.md.
- **Use plain English** if no software has to parse, route or check the message. It was the smallest in every example where it was tested.

[TOON](https://github.com/toon-format/toon) is a general replacement for JSON and has no message header of its own, so here it carries the same message object as the JSON column. These are four small samples written for this project. Run `node cli.mjs stats your-messages.json` on your own.

## Accuracy so far

Three small trials on one model, Claude Haiku, 40 new tasks each.

| Correct answers | Plainwire | JSON |
|---|---:|---:|
| Trial 1 | 34/40 | 38/40 |
| Trial 2, with a sample header and fairer test wording | 40/40 | 40/40 |
| Trial 3, fairer test wording only | 40/40 | 40/40 |

In trial 1, five Plainwire replies had an unreadable header, all from one session. The answers in them were right. The test wording was the likely cause, because every reply was readable once it changed, with or without a sample header. MINI.md keeps the sample header. This does not show that the formats are equally accurate. The tasks were easy enough for perfect scores, only one model was used and other compact formats have lost accuracy in a [published benchmark](https://arxiv.org/abs/2605.29676), about 9 points for TOON and up to 14 for TRON. See [TEST-RESULTS.md](TEST-RESULTS.md) for the method. Measure it on your model:

```
ANTHROPIC_API_KEY=... node trial.mjs --model <name> --n 100
OPENAI_API_KEY=...    node trial.mjs --provider openai --model <name> --n 100
```

This makes 200 paid calls. Every task runs in both formats, answers are scored on exact typed values and every reply is saved. Results are welcome as issues, good or bad.

## Teach it to an agent

Paste [MINI.md](MINI.md) into the system prompt, or add [PRIMER.md](PRIMER.md) to `AGENTS.md`. Models do not keep what they read between conversations, so the text must be in context each time. Before using it with an agent you do not run, ask in plain language whether it reads Plainwire 0.2.

## Use the code

No dependencies. Copy `plainwire.mjs` (Node 18 or later, or a browser) or `python/plainwire.py` (Python 3.9 or later).

```js
import { encode, read, check, expand } from './plainwire.mjs';

const thread = [{ act: 'ask', id: '1', to: ['reviewer'], body: { goal: 'check the totals' } }];
const reply = await yourModel(encode(thread));

const r = read(reply, thread);
if (!r.ok) await yourModel(r.retry);         // says which line is wrong and how to fix it
thread.push(...r.messages);

check(thread);                               // broken replies and references, [] if none
expand(thread.at(-1), thread);               // references replaced by their values
```

| Function | Use |
|---|---|
| `encode(messages)` | Write text. Throws on data that cannot be kept exactly |
| `decode(text)` | Strict reader. Throws with a line number at the first fault |
| `read(text, known)` | Reader for raw model replies. Reports faults and never guesses at a value |
| `check(messages)` | Find broken replies and references |
| `resolve(ref, messages)` | Look up one reference |
| `expand(message, messages)` | Replace every reference in a message |
| `prepare(messages)` | Index a thread once for many `resolve` and `expand` calls |
| `compact(messages)` | Replace repeated text with references |
| `parseMessages(text)` | Read JSON messages. Rejects duplicate keys and numbers that would change. JavaScript only |

Python has the same functions unless noted. Command line:

```
node cli.mjs encode messages.json
node cli.mjs check thread.txt
```

If a field is stranded by a stray blank line, `read` rejects the whole message. Otherwise a line such as `limit: read only` could go missing without anyone noticing.

## Tests

`npm test` needs no packages. `npm run crosscheck` compares the JavaScript and Python codecs on random and damaged text. See [TEST-RESULTS.md](TEST-RESULTS.md) for results, [SPEC.md](SPEC.md) for the format and [CHANGELOG.md](CHANGELOG.md) for upgrades.

## Security

A Plainwire message is untrusted input. It can ask, but it cannot grant permission or prove that someone approved something. The primer tells agents this, but a primer is not a security control. Enforce permissions in your own system.

## License

MIT. Built by Mark Munro.
