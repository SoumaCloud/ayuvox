import {appState as s,h,btn,date,tag,list,heading,box,modal,kv,empty} from './ui.mjs';
let filter='all';
export function stockFilter(value){filter=value==='low'?'low':'all'}
export function inventory(){
 const items=s.data.inventory||[],low=items.filter(i=>i.quantity<=i.reorderPoint);
 const shown=filter==='low'?low:items;
 return heading('Medicine inventory',low.length?low.length+' item'+(low.length===1?' is':'s are')+' at or below the reorder level.':'All items are above their reorder levels.',btn('Add item','newStock','','linebtn','plus'))+
 `<div class="tabs">${btn('All items','stockFilter','all',filter==='all'?'active':'')}${btn('Low stock','stockFilter','low',filter==='low'?'active':'')}</div>`+
 box('Stock levels',list(shown,i=>`<button type="button" class="case-row" data-act="stock" data-ref="${h(i.id)}"><span class="follow-copy"><strong>${h(i.name)}</strong><small>Reorder at ${h(i.reorderPoint)} ${h(i.unit)}</small></span>${tag(i.quantity+' '+i.unit,i.quantity<=i.reorderPoint?'warn':'dot')}</button>`,'No items in this view.'));
}
const numberField=(id,label,value,min='')=>`<label class="fieldlabel">${h(label)}<input id="${id}" class="field" type="number" step="1" required value="${h(value)}" ${min!==''?'min="'+min+'"':''}></label>`;
export function stockModal(id){
 const i=(s.data.inventory||[]).find(x=>x.id===id);if(!i)throw new Error('Stock item unavailable.');
 modal(i.name,`${kv('On hand',i.quantity+' '+i.unit)}${kv('Reorder at',i.reorderPoint+' '+i.unit)}
 <form id="stockmoveform" data-id="${h(id)}"><h3>Record stock movement</h3><div class="field-pair"><label class="fieldlabel">Movement<select class="field" id="stockDirection"><option value="1">Stock received</option><option value="-1">Stock issued</option></select></label>${numberField('stockCount','Quantity ('+i.unit+')','',1)}</div>
 <label class="fieldlabel">Reason<input class="field" id="stockNote" required maxlength="240" placeholder="e.g. Synthetic delivery received"></label><button class="button" type="submit">Save movement</button></form>
 <details><summary>Reorder level</summary><form id="stockreorderform" data-id="${h(id)}">${numberField('stockReorder','Reorder at ('+i.unit+')',i.reorderPoint,0)}<button type="submit" class="linebtn">Update level</button></form></details>
 <h3>Movement history</h3><div class="scroll-list">${list([...(i.movements||[])].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)),m=>`<div class="entry"><strong>${m.delta>0?'+':''}${h(m.delta)} ${h(i.unit)}</strong><p>${h(m.note)}</p><span class="tiny">${h(date(m.at,true))}</span></div>`,'No stock movements recorded.')}</div>`);
}
export function newStock(){
 modal('Add stock item',`<form id="stockitemform"><label class="fieldlabel">Item name<input id="stockName" class="field" required maxlength="100" placeholder="Synthetic medicine"></label><label class="fieldlabel">Stock unit<input id="stockUnit" class="field" required maxlength="32" placeholder="e.g. packs"></label>${numberField('stockReorder','Reorder level',0,0)}<p class="context">Record an opening balance as a stock movement after creating the item.</p><button type="submit" class="button">Create item</button></form>`);
}
export function stockAction(form){const v=id=>document.getElementById(id).value.trim();if(form.id==='stockitemform')return {type:'stockItem',name:v('stockName'),unit:v('stockUnit'),reorderPoint:Number(v('stockReorder'))};
 return form.id==='stockmoveform'?{type:'stockMove',itemId:form.dataset.id,delta:Number(v('stockDirection'))*Number(v('stockCount')),note:v('stockNote')}:{type:'stockReorder',itemId:form.dataset.id,reorderPoint:Number(v('stockReorder'))}}
