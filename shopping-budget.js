(function(root){
 'use strict';
 const currencies=['د.أ','ر.س','$','د.ع','﷼'];
 const max=999999999;
 const digits=currency=>currency==='د.أ'||currency==='د.ع'?3:2;
 const round=(v,c)=>+(v.toFixed(digits(c)))||0;
 function normalize(raw){
   if(!raw||typeof raw!=='object'||Array.isArray(raw)||!currencies.includes(raw.currency)||
      !Number.isFinite(raw.amount)||raw.amount<=0||raw.amount>max||round(raw.amount,raw.currency)!==raw.amount)return null;
   return {currency:raw.currency,amount:raw.amount};
 }
 function compare(items,budget,currency){
   let paid=0,pending=0,unknownPaid=0,unknownPending=0;
   for(const item of items){
     const amount=item.price*item.qty;
     if(item.priceKnown===false||!Number.isFinite(amount)||amount<0){if(item.done)unknownPaid++;else unknownPending++;continue}
     if(item.done)paid+=amount;else pending+=amount;
   }
   const cap=budget?.currency===currency?(normalize(budget)?.amount??null):null;
   return {paid:round(paid,currency),pending:round(pending,currency),unknownPaid,unknownPending,cap,remaining:cap===null?null:round(cap-paid-pending,currency)};
 }
 const api={normalize,compare,digits};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ShoppingBudget=api;
})(globalThis);
