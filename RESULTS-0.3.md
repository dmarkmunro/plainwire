# Plainwire 0.3.0 test results

22 December 2026 · Node.js 18.20.8, 22.24.0 and 24.24.0 · Python 3.13.18 · Experimental release

## Decision

Use 0.3 for controlled pilots. The codec is well tested. Evidence on model accuracy is encouraging but thin: two trials of 40 tasks on one model. Run `trial.mjs` on your own model before relying on the format.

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
| MINI.md | 172 | 169 |
| PRIMER.md | 801 | 530 |

With MINI.md in context once, the four examples save 104 tokens in total. With PRIMER.md they cost 257 more than JSON.

## Payload sizes

Run `node bench.mjs --bytes`. The four examples take 2,561 bytes as minified JSON and 1,340 as Plainwire, 47.7% less. The payloads have not changed since 0.2. Tokens are the better guide to model cost, so they are now the headline figure.

## Live agent trial from 0.2

Three tasks were tried once per format with one model family, and all matched the expected answers in both formats. The sessions used the 0.2.0 instructions. The saved messages are in `interoperability.mjs`. This sample is too small to support any claim about accuracy.

## Accuracy trials

22 December 2026. Claude Haiku, 40 tasks per trial, each answered once in both formats. The tasks cover filtering a table, handling codes such as `0010`, preserving a restriction through a handoff and writing a table from prose. Scoring needs exact typed values. The tasks and scoring were fixed before each trial started.

| | Trial 1 Plainwire | Trial 1 JSON | Trial 2 Plainwire | Trial 2 JSON |
|---|---:|---:|---:|---:|
| Correct | 34/40 | 38/40 | 40/40 | 40/40 |
| Readable as sent | 35/40 | 40/40 | 40/40 | 40/40 |

**Trial 1.** Five Plainwire replies from one session began `act done, id r1, re q1` instead of `done r1 re q1`. The prompt had described the header in those words, which favoured JSON. With only the header line corrected, all five answers were right. The other three misses, one Plainwire and two JSON, came from a question that did not say whether out-of-stock items counted.

**Changes.** The prompt describes the act and id the same way for both formats, the stock question is clear and MINI.md has a sample header. Trial 2 used new tasks. All three changes were made together, so the trial cannot say which one helped.

**Limits.** Each format ran in eight sessions of five tasks, so answers within a session are not independent and the usual error margins are too narrow. Perfect scores mean the tasks were too easy to separate the formats. Some sessions made extra tool calls against instructions. Those that explained them said they were unrelated to the answers. The model saw MINI.md, not PRIMER.md. Billed tokens were not measured.

The answers and scores are in `trial-data.json`. The instructions used in trial 1 are in the repository history at commit 0f28752.

`trial.mjs` runs the same kind of trial through an API with one task per call, which avoids the session problem. That mode has only been tested against a local stand-in server.
