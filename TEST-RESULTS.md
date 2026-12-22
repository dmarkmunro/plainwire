# Plainwire 0.3.0 test results

22 December 2026 · Node.js 18.20.8, 22.24.0 and 24.24.0 · Python 3.13.18 · Experimental release

## Decision

Use 0.3 for controlled pilots. The codec is well tested. Model accuracy is not. No live model was run for this release, and the instructions given to agents have changed since the 0.2 trial. Run `trial.mjs` on your model before relying on the format.

## Automated checks

`npm test` needs no packages. `npm run crosscheck` also needs Python.

| Suite | Result |
|---|---|
| Regression suite, including 38 shared vectors | 167 checks passed |
| Two seeded generators, through `decode` and `read` | 200,000 threads passed |
| JavaScript against Python | Agreed on 99,970 threads: 55,221 accepted and 44,749 rejected by both |
| Python unit tests | 6 passed |
| Trial scoring | 800 right answers accepted, 800 wrong answers rejected |
| Replay of the saved 0.2 task outcomes | 3/3 Plainwire and 3/3 JSON |

Half of the cross-check texts are damaged at random. The comparison covers `encode`, `decode`, `read`, `check` and `expand`. It was tested by planting four faults in the Python codec, and it caught all four. The 99,970 run is `node crosscheck.mjs 100000`. The default is 20,000. Randomized runs can repeat inputs. They check data preservation, not an agent's reasoning.

The two codecs differ in one known way. JavaScript moves keys such as `"0"` to the front of an object, so key order can differ. The data is the same.

## Token counts

Run `npm install`, then `npm run bench`. These use the o200k tokenizer from gpt-tokenizer and exclude instructions.

| Example | Tight English | Minified JSON | TOON | Plainwire | Reduction from JSON |
|---|---:|---:|---:|---:|---:|
| Handoff | 33 | 59 | 71 | 47 | 20.3% |
| Result | 40 | 60 | 60 | 49 | 18.3% |
| Four-message thread | 87 | 156 | 191 | 110 | 29.5% |
| 20-row table | not tested | 437 | 271 | 233 | 46.7% |
| Total | | 712 | 593 | 439 | 38.3% |

The table accounts for 204 of the 273 tokens saved. The other three examples together saved 25.1%. The cl100k tokenizer gave 37.7% overall. Neither is the tokenizer of every model, so counts will vary.

| Instructions | 0.2.0 | 0.3.0 |
|---|---:|---:|
| MINI.md | 172 | 159 |
| PRIMER.md | 801 | 530 |

With MINI.md in context once, the four examples save 114 tokens in total. With PRIMER.md they cost 257 more than JSON.

## Payload sizes

Run `node bench.mjs --bytes`. The four examples take 2,561 bytes as minified JSON and 1,340 as Plainwire, 47.7% less. The payloads have not changed since 0.2. Tokens are the better guide to model cost, so they are now the headline figure.

## Live agent trial from 0.2

Three tasks were tried once per format with one model family, and all matched the expected answers in both formats. The sessions used the 0.2.0 instructions. The saved messages are in `interoperability.mjs`. This sample is too small to support any claim about accuracy.

## Accuracy trial, not yet run

`trial.mjs` runs each task in both formats with the same facts and questions. The tasks cover filtering a table, handling codes such as `0010`, preserving a restriction through a handoff and writing a table from prose. It reports exact-match accuracy with 95% intervals, how many replies were valid as sent, billed tokens including instructions and a paired sign test. It was tested against a local stand-in server only.

With 100 tasks and no failures, the 95% interval still runs from 96.3% to 100%. Use more tasks to detect small differences.
