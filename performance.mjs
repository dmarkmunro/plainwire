import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {encode, compact, prepare, resolve} from './plainwire.mjs';
const baseline = process.argv[2] ? (await import(process.argv[2])).resolve : resolve;
const rows = Array.from({length:1000}, (_,i)=>({act:'tell',id:String(i),body:{value:i}}));
const refs = rows.map((_,i)=>({$ref: ((i*37)%1000)+'.value'}));
function measure(prepared) {
  const start = performance.now();
  const thread = prepared && prepare(rows);
  let sum = 0;
  for (const ref of refs) sum += thread ? thread.resolve(ref) : baseline(ref,rows);
  const elapsed = performance.now()-start;
  assert.equal(sum,499500);
  return elapsed;
}
const a=[], b=[];
for (let i=0;i<9;i++) {
  if (i%2) { b.push(measure(true)); a.push(measure(false)); }
  else { a.push(measure(false)); b.push(measure(true)); }
}
const median = times => times.sort((x,y)=>x-y)[4];
const old = median(a), current = median(b);
console.log('1000 lookups, 1000 messages, median of 9 including index build');
console.log({oneShotMs:old,preparedMs:current,speedup:old/current});
for (const repeated of [false,true]) {
  const messages = Array.from({length:50}, (_,i)=>({act:'ask',id:String(i),to:['reviewer'],
    body:{task:'inspect service '+i,context:'Read only. Record the service name and response time. '.repeat(20)+(repeated?'':i)}}));
  const packed = compact(messages), thread = prepare(packed);
  assert.deepEqual(packed.map(m=>thread.expand(m)),messages);
  const before = Buffer.byteLength(encode(messages)), after = Buffer.byteLength(encode(packed));
  console.log({repeated,before,after,ratio:before/after});
}
