// Frozen live-agent messages. Running this file replays them without calling a model.
import assert from 'node:assert/strict';
import { decode, encode, resolve } from './plainwire.mjs';
const intake = `ask job-7 >analyst from intake
threshold: 100
sites[site,ms,enabled]:
 "North, East",120,true
 West,100,true
 South,310,false
 Central,190,true
goal: Select only enabled sites with ms strictly above threshold, preserve original order, count them and sum their ms.
reply_header: done result-7 >intake re job-7 from analyst
reply_fields: Return selected[]: a, b (JSON-quote names containing commas), count, total_ms, and limit: ^job-7.threshold as a reference.`;
const analyst = `done result-7 >intake re job-7 from analyst
selected[]: "North, East", Central
count: 2
total_ms: 310
limit: ^job-7.threshold`;
const jobs = `ask q8 >ops
items[code,qty,price_cents]:
 "0009",3,125
 "0010",2,300
 "0011",0,999
need: done r8 re q8 with total_cents for all rows, highest_code (highest extended cost, as text), and in_stock[] (codes with positive qty, in order)

ask q9 >ops
limit: do not deploy without both approvals
approvals[role,granted]:
 owner,true
 reviewer,false
need: reply hold r9 re q9 if blocked or done r9 re q9 if approved, fields deploy (boolean), missing[] (roles), limit (use reference ^q9.limit)`;
const ops = `done r8 re q8
total_cents: 975
highest_code: "0010"
in_stock[]: "0009","0010"

hold r9 re q9
deploy: false
missing[]: reviewer
limit: ^q9.limit`;
const controls=[
{"selected":["North, East","Central"],"count":2,"total_ms":310,"limit":100},
{"act":"done","id":"r8","re":"q8","total_cents":975,"highest_code":"0010","in_stock":["0009","0010"]},
{"act":"hold","id":"r9","re":"q9","deploy":false,"missing":["reviewer"],"limit":"do not deploy without both approvals"}];
const expected=[
 {selected:['North, East','Central'],count:2,total_ms:310,limit:100},
 {act:'done',id:'r8',re:'q8',total_cents:975,highest_code:'0010',in_stock:['0009','0010']},
 {act:'hold',id:'r9',re:'q9',deploy:false,missing:['reviewer'],limit:'do not deploy without both approvals'}];
const thread=decode([intake,analyst,jobs,ops].join('\n\n'));
assert.deepEqual(decode(encode(thread)),thread);
const [q,a,,,b,c]=thread;
assert.deepEqual(q.body.sites.map(r=>[r.site,r.ms,r.enabled]),[['North, East',120,true],['West',100,true],['South',310,false],['Central',190,true]]);
assert.deepEqual([a.act,a.id,a.re,a.from,a.to],['done','result-7','job-7','analyst',['intake']]);
assert.equal(a.body.limit.$ref,'job-7.threshold');
assert.equal(c.body.limit.$ref,'q9.limit');
const results=[a,b,c].map(({act,id,re,body},i)=>{
 const row=i?{act,id,re,...body}:{...body};
 if(row.limit) row.limit=resolve(row.limit,thread);
 return row;
});
assert.deepEqual(results,expected);
assert.deepEqual(controls,expected);
console.log('ok: live transcript replay, Plainwire 3/3, JSON 3/3');
