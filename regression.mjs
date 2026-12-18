import assert from 'node:assert/strict';
import {encode,decode,resolve,LIMITS,ACTS} from './plainwire.mjs';
const msg = (body={}, extra={})=>({act:'tell',id:'1',body,...extra});
let checks=0;
function reject(fn, pattern) { assert.throws(fn,pattern); checks++; }
function round(m) { assert.deepEqual(decode(encode(m)),[m]); checks++; }
for (const act of ACTS) round(msg({x:'a\u2028b\u2029c',list:['NaN','Infinity','a,b'],rows:[{x:'é,東'}],note:'a\n\nb\n'}, {act,to:['a/b','b.c'],from:'x@y',re:'x-y'}));
for(const x of ['x|: lost','a[]: a,,b','a[a,b]:\n 1,','x[a,b]: 1,2','x[a,a]:','a: ^bad.id.2','x={"a":1,"\\u0061":2}','x={"__proto__":1}','x: 1\nx: 2','x[]: "unclosed','x[a,b]:\n 1'])
  reject(()=>decode('tell 1\n'+x),/line/);
for(const s of ['tell a.b','ask a/b','ask a@b','tell 1 re x.y','ask 1 >a,,b','ask 1 >,a','ask 1 >a,','ask 1 >a,a','tell 1\n\nask 1'])
  reject(()=>decode(s),/line/);
for(const extra of [{to:[]},{to:['a','a']},{to:['a','']},{to:'abc'},{to:[null]},{id:'a.b'},{id:1},{re:'a.b'},{from:''},{extra:true}])
  reject(()=>encode(msg({},extra)),/invalid|unknown/);
for(const s of ['1e999','-1e-999','9007199254740993','-9007199254740992','-0','1.00000000000000001']){
  for(const f of ['x: '+s,'x[]: 1, '+s,'x[a]:\n '+s,'x={"a":['+s+']}','"x y"='+s])
    reject(()=>decode('tell 1\n'+f),/unsafe number|precision loss/);
}
for(const s of ['NaN','Infinity','-Infinity','01','+5','1e','1.','.5']) reject(()=>decode('tell 1\nx: '+s),/unsafe/);
for(const v of [NaN,Infinity,-0,Number.MAX_SAFE_INTEGER+1,undefined,BigInt(2),new Date(),Array(2),{$ref:'x.y.2'}])
  reject(()=>encode(msg({nested:[{v}]})),/unsafe|unsupported|plain JSON|invalid/);
round(msg({x:[Number.MAX_SAFE_INTEGER,Number.MIN_VALUE,0.01,'9007199254740993'],s:'a\n\nb',nested:{a:true}}));
reject(()=>encode([msg(),msg()]),/duplicate/);
reject(()=>resolve({$ref:'1'},[msg(),msg()]),/duplicate/);
assert.equal(resolve({$ref:'a-1.x'},[msg({x:5},{id:'a-1'})]),5);
const full='a'.repeat(LIMITS.messageBytes-Buffer.byteLength(encode(msg({x:'a'})))+1);
round(msg({x:full}));
reject(()=>encode(msg({x:full+'é'})),/byte limit/);
reject(()=>decode('tell 1\nx: '+full+'é'),/byte limit/);
reject(()=>decode(' '.repeat(LIMITS.threadBytes+1)),/byte limit/);
reject(()=>encode(Array.from({length:17},(_,i)=>msg({x:full.slice(2)},{id:String(i)}))),/byte limit/);
const deep=n=>'['.repeat(n)+'0'+']'.repeat(n);
round(msg({x:JSON.parse(deep(32))}));
reject(()=>encode(msg({x:JSON.parse(deep(33))})),/depth/);
reject(()=>decode('tell 1\nx='+deep(33)),/depth/);
reject(()=>decode('tell 1\n'+'a.'.repeat(32)+'x: 1'),/depth/);
const cycle={}; cycle.x=cycle;
reject(()=>encode(msg(cycle)),/cyclic/);
console.log('ok:',checks,'regression cases plus reference lookup');
