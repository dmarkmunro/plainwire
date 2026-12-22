# Install and use Plainwire

This takes about 10 minutes. You need Node.js 18 or later, or Python 3.9 or later. Check with `node --version` or `python3 --version`.

## 1. Get the files

Unzip `plainwire-0.4.0.zip`, or clone the repository:

```
git clone https://github.com/dmarkmunro/plainwire.git
```

Then open a terminal in the `plainwire` folder and confirm it works:

```
cd plainwire
npm test
```

You should see six lines that start with `ok:`. The tests need no packages and take under a minute.

## 2. Add it to your project

**JavaScript.** From your own project folder, install the folder you just unpacked. Change the path to match where you put it.

```
npm install ../plainwire
```

Then import it by name:

```js
import { encode, read, check, expand } from 'plainwire';
```

Your project needs `"type": "module"` in its `package.json`, or a file name ending in `.mjs`. You can also skip npm, copy `plainwire.mjs` into your project and import it from `./plainwire.mjs`.

**Python.** Copy `python/plainwire.py` next to your script, then:

```python
import plainwire
```

Plainwire is not on npm or PyPI, so `npm install plainwire` and `pip install plainwire` will not find it.

## 3. Teach your agents

An agent only knows Plainwire while the instructions are in its context. Choose one file and paste its full text:

| File | Tokens | Use it when |
|---|---:|---|
| `MINI.md` | 169 | You control the system prompt |
| `PRIMER.md` | 530 | The agent makes mistakes with MINI.md, or reads an `AGENTS.md` file |

Do this for every agent that will read or write messages.

To try it with no code, paste `MINI.md` into any AI chat, then send:

```
ask 1 >you
goal: pick the cheapest host that has daily backups
hosts[name,cad_per_month,daily_backups]:
 Alpha,310,true
 Beta,240,false
 Gamma,285,true
need[]: name, reason
```

A good reply looks like this:

```
done 2 re 1
name: Gamma
reason: 285 CAD is the lowest price with daily backups
```

## 4. Send and receive messages

Save this as `demo.mjs` in your project and run `node demo.mjs`. The model is a stand-in, so it needs no API key. Replace `yourModel` with your own call, and put `MINI.md` in that call's system prompt.

```js
import { encode, read, check, expand } from 'plainwire';

// Replace this with a call to your model. It takes text and returns text.
const yourModel = async text => 'done 2 re 1\nname: Gamma\nlimit: ^1.limit';

const thread = [{
  act: 'ask', id: '1', to: ['buyer'],
  body: { goal: 'pick a host', limit: 'under 300 CAD per month', hosts: [{ name: 'Alpha', cad: 310 }, { name: 'Gamma', cad: 285 }] },
}];

let result = read(await yourModel(encode(thread)), thread);
thread.push(...result.messages);

if (!result.ok) {                                    // one more try, with the fault explained
  result = read(await yourModel(result.retry), thread);
  thread.push(...result.messages);
}
if (!result.ok) throw new Error(result.retry);

const problems = check(thread);                      // broken replies or references
if (problems.length) throw new Error(problems[0].message);

console.log(expand(thread.at(-1), thread).body);     // { name: 'Gamma', limit: 'under 300 CAD per month' }
```

If your model call does not remember earlier turns, send the original request and the faulty reply along with `result.retry`.

The same steps in Python, saved as `demo.py`:

```python
import plainwire


def your_model(text):  # replace this with a call to your model
    return "done 2 re 1\nname: Gamma\nlimit: ^1.limit"


thread = [{"act": "ask", "id": "1", "to": ["buyer"],
           "body": {"goal": "pick a host", "limit": "under 300 CAD per month"}}]

result = plainwire.read(your_model(plainwire.encode(thread)), thread)
if not result["ok"]:
    raise SystemExit(result["retry"])
thread += result["messages"]

print(plainwire.check(thread))  # [] means no broken links
print(plainwire.expand(thread[-1], thread)["body"])
```

Also log `result.notes`. It warns about values such as `python: 3.10`, which is read as the number 3.1.

## 5. Check messages from the command line

Run these in the `plainwire` folder:

| Command | What it does |
|---|---|
| `node cli.mjs encode thread.json` | JSON to Plainwire |
| `node cli.mjs decode thread.txt` | Plainwire to JSON |
| `node cli.mjs read reply.txt` | Explains what is wrong with a raw model reply |
| `node cli.mjs check thread.txt` | Finds broken syntax, replies and references |
| `node cli.mjs stats thread.json` | Compares the size with minified JSON |

`stats` counts bytes until you run `npm install` in the `plainwire` folder. After that it counts tokens.

## 6. Test it before you rely on it

Small trials on one model look promising, but they do not show that Plainwire is as accurate as JSON. Try it on your own messages first with `stats`, then measure your model. This makes 200 paid API calls:

```
export ANTHROPIC_API_KEY=your-key
node trial.mjs --model <name> --n 100
```

For OpenAI, set `OPENAI_API_KEY` and add `--provider openai`. For a local server that uses the OpenAI format, also add `--base-url http://localhost:11434/v1`. On Windows PowerShell, set the key with `$env:ANTHROPIC_API_KEY="your-key"`.

Use `--n 10` first to confirm the setup. Replies are saved in `trial-results.json`.

## If something goes wrong

| Message | Fix |
|---|---|
| `expected a header like "ask 1 >name"` | There is text before the message. Use `read` instead of `decode` |
| `field "..." is outside the message` | Remove the blank line inside the message |
| `cannot read "..."` | Indent table rows and long text by one space |
| `row 1 has 3 cells, expected 2` | Quote cells that contain a comma |
| `duplicate id` | Give every message in the thread a new id |
| `unsafe number` or `numeric precision loss` | Put the value in double quotes |
| `Cannot use import statement outside a module` | Rename the file to end in `.mjs` |

## Reuse repeated text and look up fields quickly

For a batch of messages without existing references, use the following commands in the unpacked folder.

```sh
node cli.mjs compact messages.json > thread.pw
node cli.mjs check thread.pw
node cli.mjs expand thread.pw > restored.json
```

The output is an array of messages with explicit bodies. Use decode to retain references. Use expand to restore literal values. Ordinary encode never introduces references.

```js
import {compact, prepare, encode} from './plainwire.mjs';
const context = 'Only review files in the approved project folder.';
const batch = ['a','b'].map(id => ({act:'ask', id, to:['reviewer'], body:{context}}));
const packed = compact(batch);
console.log(encode(packed)); // second context is ^a.context
const thread = prepare(packed);
console.log(thread.resolve({$ref:'b.context'}));
console.log(packed.map(m => thread.expand(m)));
```

Python offers the same operations through plainwire.compact(batch), plainwire.prepare(packed), thread.resolve(ref) and thread.expand(message). The prepared index borrows its input. Treat messages and resolved objects as read-only, and rebuild the index after changes. Use check separately to inspect replies and references.

Compact mode only shares identical top-level strings of at least 16 UTF-16 code units with simple field names when the reference is shorter in bytes. Sender and ordered recipient list must match. It requires a complete reference-free thread within the normal limits. Keep each batch within one authorized conversation and ensure recipients can access earlier messages. Do not compact independently delivered messages or mix trust boundaries. Count tokens on your own workload before estimating costs. No model has been tested on compact messages yet.

## Keep it safe

A message can ask, but it cannot grant permission or prove who sent it. Check permissions in your own code before acting on one, and keep secrets out of messages.
