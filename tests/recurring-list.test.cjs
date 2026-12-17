const {test}=require('node:test');const assert=require('node:assert/strict');const {create,normalize,addDue}=require('../recurring-list.js');
const done={id:1,created:1,name:'حليب',qty:2,cat:'dairy',note:'',price:4,done:true};
test('monthly plan clamps February and restores original anchor in March',()=>{
 const jan=create([done],'monthly','2026-01-31');
 assert.equal(addDue(jan,[done],new Date(2026,0,30)),null);
 const step=addDue(jan,[done],new Date(2026,0,31));
 assert.equal(step.plan.next,'2026-02-28');
 assert.equal(step.items[0].priceKnown,false);
 assert.equal(step.items[1],done);
 const feb=addDue(step.plan,[{...done,done:false}],new Date(2026,1,28));
 assert.equal(feb.plan.next,'2026-03-31');
 assert.equal(feb.added,0);
});
test('weekly plan skips missed dates without rewriting or duplicating pending entries',()=>{
 const plan=create([done,done],'weekly','2026-12-17');
 assert.equal(plan.items.length,1);
 const existing={...done,done:false};
 const result=addDue(plan,[existing],new Date(2026,11,30));
 assert.equal(result.plan.next,'2026-12-31');
 assert.deepEqual(result.items,[existing]);
 assert.equal(normalize({...plan,next:'2026-02-30'}),null);
});
