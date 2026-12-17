'use strict';
(function installRepeats(global) {
  const day = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
  function parts(text){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(text))return null;
    const [y,m,d]=text.split('-').map(Number);
    if(y<1900||y>9998)return null;
    const check=new Date(y,m-1,d,12);
    return day(check)===text?[y,m,d]:null;
  }
  const key=row=>JSON.stringify([row.cat,row.name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ')]);
  function create(rows, cadence, start){
    const unique=new Map();
    for(const row of rows){
      const name=row.name?.trim(),qty=row.qty;
      if(!name || name.length>200 || !Number.isFinite(qty)||qty<1)continue;
      const item={name,qty,cat:['veg','fruit','meat','dairy','clean','med','bakery','other'].includes(row.cat)?row.cat:'other',note:String(row.note??'').slice(0,1000)};
      if(!unique.has(key(item)))unique.set(key(item),item);
      if(unique.size===200)break;
    }
    return normalize({cadence,next:start,anchor:parts(start)?.[2],items:[...unique.values()]});
  }
  function normalize(plan){
    if(!plan || !['weekly','monthly'].includes(plan.cadence) || !parts(plan.next) ||
       !Number.isInteger(plan.anchor)||plan.anchor<1||plan.anchor>31||
       !Array.isArray(plan.items)||!plan.items.length||plan.items.length>200)return null;
    const entries=[],seen=new Set();
    for(const item of plan.items){
      if(!item || typeof item.name!=='string'||!item.name.trim()||item.name.length>200||
         typeof item.note!=='string'||item.note.length>1000||!Number.isFinite(item.qty)||item.qty<1||
         !['veg','fruit','meat','dairy','clean','med','bakery','other'].includes(item.cat)||seen.has(key(item)))return null;
      seen.add(key(item));entries.push({name:item.name.trim(),qty:item.qty,cat:item.cat,note:item.note});
    }
    return {cadence:plan.cadence,next:plan.next,anchor:plan.anchor,items:entries};
  }
  function nextDate(plan,today){
    const [y,m,d]=parts(plan.next), [ty,tm,td]=parts(today);
    if(plan.cadence==='weekly'){
      const elapsed=Math.round((Date.UTC(ty,tm-1,td)-Date.UTC(y,m-1,d))/86400000);
      return day(new Date(y,m-1,d+(Math.floor(elapsed/7)+1)*7,12));
    }
    const current=new Date(ty,tm-1,Math.min(plan.anchor,new Date(ty,tm,0).getDate()),12);
    return day(day(current)>today?current:new Date(ty,tm,Math.min(plan.anchor,new Date(ty,tm+1,0).getDate()),12));
  }
  function addDue(raw, rows, now=new Date()){
    const plan=normalize(raw),today=day(now);
    if(!plan||!parts(today)||plan.next>today)return null;
    const present=new Set(rows.filter(row=>!row.done&&typeof row.name==='string').map(key));
    const ids=new Set(rows.map(row=>row.id));let id=now.getTime();
    const added=[];
    for(const row of plan.items){
      if(present.has(key(row)))continue;
      present.add(key(row));
      while(ids.has(id))id++;
      ids.add(id);added.push({...row,id:id++,created:now.getTime(),done:false,price:0,priceKnown:false});
    }
    const next=nextDate(plan,today);
    if(!parts(next)||rows.length+added.length>5000)return null;
    return {plan:{...plan,next},items:[...added,...rows],added:added.length};
  }
  const api={create,normalize,addDue};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else global.PurchaseRepeats=api;
})(globalThis);
