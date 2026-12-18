# Plainwire 0.2.0 test results

18 December 2026 · Node.js 24.22.0 · Experimental release

## Decision

Use 0.2 for controlled pilots. All three task outcomes matched the expected answers in both formats. This small sample cannot establish accuracy across models, a cost advantage or production reliability.

## Live agent trial

Five isolated agent sessions participated. One generated a Plainwire request from a scenario. Its text was passed to a second agent, and a third answered a corresponding JSON request. Two more agents answered the remaining two tasks in one batch per format. The agents had format instructions and no external tools. The host relayed text between sessions. The agents did not run the codec themselves.

| Task | Expected result | Plainwire | JSON |
|---|---|---|---|
| Filter enabled sites strictly above 100 ms | “North, East” and Central, in order, 2 sites, 310 ms total, limit 100 | Pass | Pass |
| Calculate inventory costs | 975 cents, highest extended cost code 0010, in stock 0009 and 0010 as strings | Pass | Pass |
| Check two approvals | Hold, deploy false, reviewer missing, preserve the restriction | Pass | Pass |

Scoring required exact typed values and ordering. Plainwire also had to parse, retain routing fields, round-trip through the codec and resolve the threshold and restriction references. JSON used literal values for those references. The first JSON response required only the result fields. The test therefore compares task outcomes with different format requirements. Each task was attempted once per format. The sessions used the same model family. No cross-vendor, latency or token-cost conclusion follows.

The captured Plainwire messages, JSON answers and expected values are in interoperability.mjs. Offline replay checks those records without starting new sessions.

## Automated checks

Run npm test from the extracted plainwire directory with Node.js 18 or newer. No installation is needed for tests. This release was exercised on Node.js 24.22.0.

| Suite | Result |
|---|---|
| Original seeded generator | 100,000 threads passed |
| Second generator using different random sampling | 100,000 threads passed |
| Regression suite | 98 cases passed plus a reference lookup |
| Captured task outcomes | 3/3 Plainwire and 3/3 JSON |

Coverage includes all eight acts, inline block rejection, malformed tables, duplicate IDs and JSON keys, missing and circular references, numeric precision, recipients, Unicode separators, nested JSON, cycles, message and thread sizes and depth. Randomized runs can repeat inputs. They check data preservation, not an agent's reasoning.

## Payload sizes

Run node bench.mjs --bytes. These are UTF-8 bytes for the four bundled examples, excluding the primer and any transport overhead.

| Example | Minified JSON | Plainwire | Reduction |
|---|---:|---:|---:|
| Handoff | 205 | 156 | 23.9% |
| Result | 203 | 162 | 20.2% |
| Four-message thread | 565 | 390 | 31.0% |
| 20-row table | 1,588 | 632 | 60.2% |
| Total | 2,561 | 1,340 | 47.7% |

The table accounts for 956 of 1,221 bytes saved. The other three examples together saved 27.2%. Concise English was smaller for the handoff and result. The full primer alone takes 3,124 bytes in this release. Include instruction overhead in deployment estimates.

## Token counts

Run npm install, then node bench.mjs. These counts use the o200k tokenizer from gpt-tokenizer and exclude the primer.

| Example | Tight English | Minified JSON | Plainwire | Reduction from JSON |
|---|---:|---:|---:|---:|
| Handoff | 33 | 59 | 47 | 20.3% |
| Result | 40 | 60 | 49 | 18.3% |
| Four-message thread | 87 | 156 | 110 | 29.5% |
| 20-row table | not tested | 437 | 233 | 46.7% |

The cl100k tokenizer gave the same ranking. The full primer takes 801 tokens. Tight English was smaller than Plainwire in every example where it was tested.
