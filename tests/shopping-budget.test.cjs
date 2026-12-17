const {test}=require('node:test');
const assert=require('node:assert/strict');
const budget=require('../shopping-budget.js');
test('budget compares known purchases separately and treats a known zero as priced',()=>{
 const s=budget.compare([{price:5,qty:2,done:true},{price:1.25,qty:4,done:false},{price:0,qty:2,done:true,priceKnown:true},{price:0,qty:1,done:true,priceKnown:false},{price:0,qty:1,priceKnown:false}],{currency:'د.أ',amount:20},'د.أ');
 assert.deepEqual(s,{paid:10,pending:5,unknownPaid:1,unknownPending:1,cap:20,remaining:5});
});
test('different currencies do not reuse or convert a budget; reject malformed values',()=>{
 assert.equal(budget.compare([],{currency:'د.أ',amount:20},'$').cap,null);
 for(const raw of [{currency:'EUR',amount:2},{currency:'د.أ',amount:0},{currency:'د.أ',amount:'20'},{currency:'$',amount:1.001},[]]) assert.equal(budget.normalize(raw),null);
 assert.deepEqual(budget.normalize({currency:'د.أ',amount:1.125}),{currency:'د.أ',amount:1.125});
});
test('compares totals at display precision',()=>{
 const s=budget.compare([{price:.1,qty:3,done:true}],{currency:'$',amount:.3},'$');
 assert.equal(s.remaining,0);
});
