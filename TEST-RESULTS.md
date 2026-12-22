# Plainwire 0.4.0 test results

22 December 2026 · Node.js 18.20.8, 22.24.0 and 24.24.0 · Python 3.13.18 · Experimental release

## Decision

Use 0.4 for controlled pilots. The codec is well tested. Evidence on model accuracy is encouraging but thin: three trials of 40 tasks on one model. Run `trial.mjs` on your own model before relying on the format. No model has been tested on compact messages.

## Automated checks

`npm test` needs no packages. `npm run crosscheck` also needs Python.

| Suite | Result |
|---|---|
| Regression suite, including 38 shared vectors | 167 checks passed |
| Two seeded generators, through `decode` and `read` | 200,000 threads passed |
| Strict JSON, command line, `prepare`, `compact` and size limits | Passed |
| JavaScript against Python | Agreed on 99,979 threads: 55,306 accepted and 44,673 rejected by both |
| `compact` and `prepare` in both languages | 99,979 threads restored exactly, sharing 1,761 repeated texts |
| Python unit tests | 8 passed |
| Trial scoring | 800 right answers accepted, 800 wrong answers rejected |
| Compatibility | 0.2.0, 0.3.0 and 0.4.0 encode and decode 50,000 threads identically |

The cross-check figures are from `node crosscheck.mjs 100000`. The default is 20,000. Randomized runs can repeat inputs.

## Repeated lookups

Run `npm run performance`. Resolving 1,000 references across 1,000 messages was about 130 times faster with `prepare` than with `resolve` on the Linux test machine, and about 152 times on the development machine. Timings vary. A single lookup gains nothing.

## Compact messages

The test sends 50 tasks to one reviewer, each with a 1,080-byte context.

| Context | Plainwire | Compact | Reduction |
|---|---:|---:|---:|
| Identical | 56,729 bytes | 4,201 bytes | 92.6% |
| Unique | 56,719 bytes | 56,719 bytes | 0% |

This is the size sent between programs. If you expand messages before giving them to a model, the prompt is as long as before.

## Token counts

Unchanged from 0.3.0: 439 tokens against 712 for minified JSON across four examples, 38.3% less, excluding instructions. MINI.md takes 169 tokens and PRIMER.md 530. See [RESULTS-0.3.md](RESULTS-0.3.md) for the breakdown.

## Accuracy trials

Claude Haiku, 40 new tasks per trial, each answered once in both formats. All three trials are scored with the same rules.

| | Plainwire | JSON | MINI.md | Test wording |
|---|---:|---:|---|---|
| Trial 1 | 34/40 | 38/40 | No sample header | Original |
| Trial 2 | 40/40 | 40/40 | Sample header | Fairer |
| Trial 3 | 40/40 | 40/40 | No sample header | Fairer |

Five of the six Plainwire misses in trial 1 were unreadable headers from one session. Trial 3 had no sample header and every reply was readable, so the original test wording was the likely cause. The sample header stays in MINI.md as a precaution.

In trial 3, ten JSON replies from two sessions wrote `to` as text or null instead of a list. Their answers were right and count as correct. The unreleased 0.4.0 build scored them as wrong because `expand` had begun to check headers. The scorer now ignores optional header fields, and the self-test covers this.

**Limits.** Each format ran in eight sessions of five tasks, so answers within a session are not independent. Perfect scores mean the tasks were too easy to separate the formats. Some sessions made extra tool calls against instructions. Those that explained them said they were unrelated to the answers. Billed tokens were not measured. Every answer is in `trial-data.json`.
