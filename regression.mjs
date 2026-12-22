import assert from 'node:assert/strict'; import {readFileSync} from 'node:fs';
import {encode,decode,resolve,read,check,expand,LIMITS,ACTS} from './plainwire.mjs';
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
reject(()=>decode('tell 1\n'+'a.'.repeat(33)+'x: 1'),/depth/);
const cycle={}; cycle.x=cycle;
reject(()=>encode(msg(cycle)),/cyclic/);
// 0.3: nested objects at the depth limit round-trip. In 0.2 encode accepted this and decode refused it.
const nest=n=>{let v=1; for(let i=0;i<n;i++) v={a:v}; return v;};
round(msg({a:nest(32)}));
reject(()=>encode(msg({a:nest(33)})),/depth/);
reject(()=>encode(null),/must be an object/);
// 0.3: read keeps sound messages, reports faults and never throws on bad text.
const is=(got,want)=>{ assert.deepEqual(got,want); checks++; };
const reply='Here you go.\n\n```plainwire\ndone 2 re 1\nfix: x\ntell 3\nt[a,b]:\n1,2\n\ntell 4\nneed[]:\n- a\n```\nHope that helps!';
let r=read(reply);
is([r.ok,r.messages.map(m=>m.id),r.errors.map(e=>e.line),r.ignored.map(x=>x.line)],[false,['2'],[8,12],[1,14]]);
is(/Line 8.*\n.*Line 12|Line 8[^]*Line 12[^]*received: 2/.test(r.retry),true);
r=read('```\ndone 2 re 1\nfix: x\n```\nNote: this is prose'); is([r.ok,r.messages.length,r.retry],[true,1,'']);
r=read('ask 1\ngoal: deploy\n\nlimit: read only'); is([r.ok,r.messages,r.errors[0].line],[false,[],4]); // a stranded limit is never dropped
r=read('tell 1\npython: 3.10\nn: 100\nq: "3.10"'); is([r.ok,r.notes.length,r.notes[0].line],[true,1,2]);
r=read('ok thanks'); is([r.ok,r.notes.length],[true,1]);
r=read('tell 1\nx: 1',[{id:'1'}]); is([r.ok,/duplicate id/.test(r.errors[0].message)],[false,true]);
is(read('I have no idea.').ok,false); is(read('').ok,false);
is(read('tell 1\nn|:\n ```\n ask 2\n ```').messages[0].body.n,'```\nask 2\n```');
is(read(' '.repeat(LIMITS.threadBytes+1)).ok,false);
// 0.3: thread checks and reference expansion.
const th=decode('ask 1\ng: hi\n\ndone 2 re 9\nx[]: ^1.g, ^1.h, ^2.y\ny: ^2.y\n\nok 3 re 2\nz: ^1');
is(check(th).map(p=>[p.id,p.path]),[['2','re'],['2','x[1]'],['2','x[2]'],['2','y']]);
is(expand(th[2],th).body,{z:{g:'hi'}});
reject(()=>expand(th[1],th),/nothing at/);
reject(()=>expand(msg({x:{$ref:'1'}}),[msg({x:{$ref:'1'}})]),/circular/);
const wide={a:Array(9).fill('x'.repeat(9))}; for(let i=0;i<9;i++) wide['b'+i]=Array(9).fill({$ref:'1.'+(i?'b'+(i-1):'a')});
reject(()=>expand(msg({x:{$ref:'1.b8'}},{id:'2'}),[msg(wide)]),/byte limit/);
// vectors.json: the same cases any other implementation can use.
const {valid,invalid}=JSON.parse(readFileSync(new URL('./vectors.json',import.meta.url),'utf8'));
for(const v of valid){ is(decode(v.text),v.messages); is(encode(v.messages),v.canonical); }
for(const v of invalid) reject(()=>decode(v.text),/./);
console.log('ok:',checks,'regression checks');
