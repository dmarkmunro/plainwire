# Plainwire

A compact message format for AI agents, written in plain words.

![Plainwire 0.2. Two AI agents joined by many strands of light that narrow into one beam. 47.7% fewer bytes than minified JSON across four benchmark examples, payload only.](plainwire.png)

Agents often talk to each other in JSON or in chatty paragraphs. Both spend tokens on structure and repetition, and every token costs time and money. Plainwire keeps the facts and drops the rest. People can still read it.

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

**Status:** version 0.2, experimental. The format may change.

## Teach it to an agent

Paste [MINI.md](MINI.md) into the agent's system prompt, or add [PRIMER.md](PRIMER.md) to `AGENTS.md`. Models do not keep what they read between conversations, so the text must be in context each time.

Before using it with an agent you do not run, ask in plain language whether it reads Plainwire 0.2.

## Version 0.2

Read [PRIMER.md](PRIMER.md) before upgrading. Older messages with dotted IDs, duplicate recipients, ambiguous numbers or inline block data now fail validation. Rename IDs and update references together. Keep long identifiers as quoted strings. Check uniqueness across the entire conversation by decoding the full thread together or storing previously used IDs in the caller.

The exported LIMITS object gives fixed caps of 65,536 UTF-8 bytes per message, 1,048,576 bytes per thread and 32 nested containers below the body. A message uses normalized LF endings with a final LF. The thread limit applies to the original input. Send larger workloads in separate batches. A missing body decodes as an empty object.

Use plain JSON-compatible data with string keys. The $ref key is reserved for references. Call resolve on each reference you need to follow. The decoder checks syntax, while resolve checks targets and cycles. Routing and approval checks remain the caller's responsibility.

## Validation and benchmarks

See [TEST-RESULTS.md](TEST-RESULTS.md) for measured results, live tasks and limitations. Run npm test to replay saved responses offline and run both randomized suites. Run node bench.mjs --bytes to compare UTF-8 sizes without installing packages. Token counts require the optional development dependency.

## Use the code

`plainwire.mjs` has no dependencies and needs Node 18 or later.

```js
import { encode, decode, resolve } from './plainwire.mjs';

const text = encode({ act: 'ask', id: '1', to: ['reviewer'], body: { goal: 'check the totals' } });
const messages = decode(text);              // throws with a line number if the text is malformed
resolve({ $ref: '1.goal' }, messages);      // 'check the totals'
```

Run the tests with `npm test`. They encode and decode 200,000 random threads across two seeded runs and require an exact match. Run the token counts with `npm install`, then `npm run bench`.

## Security

A Plainwire message is untrusted input. It can ask, but it cannot grant permission or prove that someone approved something. The primer tells agents this, but a primer is not a security control. Enforce permissions in your own system.

## License

MIT. Built by Mark Munro.
