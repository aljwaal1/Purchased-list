'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {planBackupMerge}=require('../shopping-quality.js');
const item=(id,name,extra={})=>({id,created:id,name,qty:1,price:0,priceKnown:false,cat:'other',note:'',done:false,...extra});
test('planned merge is non-destructive and counted: preserves legitimate repeated copies and is idempotent',()=>{
 const current=[item(1,'حليب'),item(2,'خبز',{done:true})];
 const copy=[item(1,'حليب'),item(3,'حليب'),item(2,'أرز')];
 const merged=planBackupMerge(current,copy);
 assert.deepEqual(merged.items.slice(0,2),current);
 assert.deepEqual(merged.items.slice(2).map(x=>x.name),['حليب','أرز']);
 assert.equal(new Set(merged.items.map(x=>x.id)).size,4);
 assert.equal(merged.added,2); assert.equal(merged.skipped,1);
 assert.deepEqual(planBackupMerge(merged.items,copy),{items:merged.items,added:0,skipped:3});
});
test('purchased status, changed quantity, notes and explicit zero do not collapse',()=>{
 const current=[item(1,'حليب')];
 const imported=[item(2,'حليب',{done:true}),item(3,'حليب',{priceKnown:true}),item(4,'حليب',{qty:2}),item(5,'حليب',{note:'خالٍ من اللاكتوز'})];
 assert.equal(planBackupMerge(current,imported).added,4);
});
test('refuses positive prices from a different currency and enforces safe merge limits',()=>{
 assert.throws(()=>planBackupMerge([], [item(1,'خبز',{price:2,priceKnown:true})],{currentCurrency:'ر.س',incomingCurrency:'د.أ'}),/عمل/);
 assert.throws(()=>planBackupMerge([item(1,'خبز')],[item(2,'أرز')],{limit:1}),/الحد/);
 assert.throws(()=>planBackupMerge([item(1,'خبز',{price:1e308,priceKnown:true})],[item(2,'أرز',{price:1e308,priceKnown:true})]),/الحد/);
});
