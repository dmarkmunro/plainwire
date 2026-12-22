# Changelog

## 0.3.0, 22 December 2026

The wire format is still 0.2. Messages that 0.2.0 accepted are read the same way.

**Added**

- `read` takes a raw model reply. It sets aside code fences and surrounding text, keeps the sound messages, reports each fault with its line number and writes the text to send back to the agent.
- `check` finds broken replies and references in a thread.
- `expand` replaces references with their values. It stops at cycles and at the message limit.
- A Python codec that matches the JavaScript one.
- TypeScript types and a command line tool.
- `trial.mjs`, a paired accuracy trial of Plainwire against JSON on any model.
- `GUIDE.md`, with steps to install and use it.
- `SPEC.md`, and `vectors.json` for other implementations.

**Fixed**

- `encode` accepted objects nested 32 deep that `decode` then refused. Both now accept them.
- `encode(null)` gives a clear error.

**Changed**

- The primer went from 801 to 530 tokens and the short version from 172 to 169. Rules that only matter to software moved to `SPEC.md`.
- `MINI.md` includes a sample header, added after a trial in which one session wrote headers that could not be read.
- Both now tell agents to quote versions. Unquoted, `python: 3.10` is read as 3.1. `read` points this out when it happens.
- The headline figure is now tokens. It was bytes.
