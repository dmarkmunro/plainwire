import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {compact, prepare, encode, decode, parseMessages, expand} from './plainwire.mjs';
const cli = (cmd,input) => spawnSync(process.execPath,['cli.mjs',cmd],{input,encoding:'utf8'});
const prefix = '{"act":"tell","id":"a","body":';
for (const raw of ['{"x":1,"x":2}', '{"x":1,"\\u0078":2}', '{"n":0.10000000000000001}', '{"x":-0}']) {
  assert.throws(()=>parseMessages(prefix+raw+'}'));
  assert.equal(cli('encode',prefix+raw+'}').status,1);
}
assert.equal(cli('decode',Buffer.from([0xff])).status,1);
const originals = [];
for(let i=0;i<180;i++) {
  originals.push({act:'tell',id:String(i),from:'s'+(i%2),to:['a'+(i%3)],
    body:{text:'🎯'.repeat(8),note:'first\nsecond\nthird\n',short:'ok', 'odd key':'z'.repeat(50), nested:{x:[1,false,null]}}});
}
const copy = structuredClone(originals);
const packed = compact(originals), thread = prepare(packed);
assert.deepEqual(originals,copy);
assert.deepEqual(packed.slice(0,6),originals.slice(0,6));
assert.deepEqual(packed[6].body.text,{$ref:'0.text'});
assert.deepEqual(packed.map(m=>thread.expand(m)),originals);
assert.equal(thread.resolve({$ref:'6.text'}),originals[0].body.text);
assert.throws(()=>prepare([packed[0],packed[0]]));
assert.throws(()=>compact(packed));
assert.throws(()=>thread.resolve({$ref:'missing'}));
assert.throws(()=>prepare(decode('ask a\nx: ^a.x')).resolve({$ref:'a.x'}));
const wire = cli('compact',JSON.stringify(originals));
assert.equal(wire.status,0);
assert.equal(wire.stdout,encode(packed));
assert.deepEqual(JSON.parse(cli('expand',wire.stdout).stdout),originals);
const huge = [{act:'tell',id:'a',body:{x:'x'.repeat(32800)}},
  {act:'tell',id:'b',body:{x:{$ref:'a.x'},y:{$ref:'a.x'}}}];
assert.throws(()=>expand(huge[1],huge),/byte limit/);
const escaped = [{act:'tell',id:'a',body:{x:'\t'.repeat(18000)}},huge[1]];
assert.throws(()=>expand(escaped[1],escaped),/byte limit/);
assert.throws(()=>expand({act:'done',id:'b',to:'lead',body:{}},[]),/invalid recipients/);
console.log('ok: strict JSON, CLI, prepared lookups, routing, lossless expansion and size limits');
