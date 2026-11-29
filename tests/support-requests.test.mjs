import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {seed,project,execute} from '../core/engine.mjs';
import {addSunitaDemo} from '../core/sunita-demo.mjs';
import {demoStore} from '../server/store.mjs';
import {api} from '../server/api.mjs';

const tenantId='demo-test',doc={tenantId,role:'doctor',userId:'carer',patientIds:['p4']},patient={tenantId,role:'patient',userId:'sunita',patientId:'p4'},pharma={tenantId,role:'pharma',userId:'programme'};
const demo=()=>{const s={...seed(),tenantId};addSunitaDemo(s);return s;};

test('Sunita Hindi fixture is additive, traceable to synthetic evidence, and stable across repeat opens',()=>{
  const before={...seed(),tenantId};
  before.patients[0].name='Edited name';
  const old=structuredClone(before);
  assert.equal(addSunitaDemo(before),true);
  assert.deepEqual(before.patients.slice(0,3),old.patients);
  const after=structuredClone(before);
  assert.equal(addSunitaDemo(before),false);
  assert.deepEqual(before,after);
  const self=project(before,patient);
  assert.deepEqual(self.patients.map(p=>[p.name,p.language]),[['Sunita Devi','hi']]);
  assert.equal(self.protocols[0].language,'hi');
  const scoped=project(before,pharma),invite=scoped.supportRequests[0];
  assert.equal(invite.requestedByName,'Dr Ramesh');
  assert.equal(invite.direction,'doctor_to_pharma');
  assert.equal(scoped.concerns.find(c=>c.id===invite.caseId).patientId,'p4');
  assert.ok(!JSON.stringify(scoped).includes('Sunita Devi'));
  assert.equal(self.observations[0].conversationId,self.conversations[0].id);
});

test('stock snapshot reveals only the named patient medication and reflects change in stock',()=>{
  let s=demo();
  const task={type:'stockEnquiry',patientId:'p4',medication:'Sample medicine D'};
  s=execute(s,doc,task);
  const stock=project(s,doc).supportRequests.find(r=>r.kind==='stock');
  assert.equal(stock.stockSnapshot.quantity,8);assert.equal(stock.status,'answered');
  assert.deepEqual(project(s,doc).inventory,[]);
  for(const actor of [pharma,{...doc,patientIds:['p3']},{...doc,tenantId:'other'},{...patient,patientId:'p1'}])assert.throws(()=>execute(s,actor,task));
  assert.throws(()=>execute(s,patient,{...task,medication:'Demonstration glucose test strips'}));
  s=execute(s,pharma,{type:'stockMove',itemId:'stock-sunita-medicine-d',delta:-8,note:'Synthetic issue'});
  s=execute(s,patient,task);
  const recent=s.supportRequests[0];
  assert.equal(recent.stockSnapshot.quantity,0);assert.match(recent.answer,/Out of stock/);
  assert.equal(s.supportRequests.find(r=>r.id===stock.id).stockSnapshot.quantity,8);
  s=execute(s,patient,{type:'consent',patientId:'p4',monitoring:true,sharing:false});
  assert.throws(()=>execute(s,patient,task));
  assert.equal(project(s,pharma).supportRequests.length,0);
  s=execute(s,patient,{type:'consent',patientId:'p4',monitoring:true,sharing:true});
  assert.equal(project(s,pharma).supportRequests.length,0);
});

test('unlisted inventory and scoped doctor discussions can be answered only by the responsible role',()=>{
  let s=demo();
  const other={...patient,userId:'another',patientId:'p2'};
  s=execute(s,other,{type:'stockEnquiry',patientId:'p2',medication:'Sample medicine B'});
  const pending=s.supportRequests[0];
  assert.equal(pending.status,'requested');
  const reply={type:'supportReply',requestId:pending.id,status:'answered',note:'Supplier has no matching packs in this synthetic programme.'};
  assert.throws(()=>execute(s,other,reply));s=execute(s,pharma,reply);
  assert.equal(project(s,other).supportRequests[0].answer,reply.note);
  const req={type:'discussionRequest',patientId:'p4',caseId:'case-sunita-support',topic:'Discuss refill access'};
  assert.throws(()=>execute(s,pharma,{...req,caseId:'case-does-not-exist'}));
  assert.throws(()=>execute(s,pharma,{...req,patientId:'p1'}));
  s=execute(s,pharma,req);s=execute(s,pharma,req);
  const open=s.supportRequests.filter(r=>r.direction==='pharma_to_doctor');
  assert.equal(open.length,1);
  const ack={type:'supportReply',requestId:open[0].id,status:'acknowledged',note:'I will review the synthetic case.'};
  assert.throws(()=>execute(s,pharma,ack));
  s=execute(s,doc,ack);s=execute(s,doc,{...ack,status:'answered',note:'The programme can confirm stock.'});
  assert.deepEqual(s.supportRequests.find(r=>r.id===open[0].id).history.map(h=>h.status),['requested','acknowledged','answered']);
  s=execute(s,patient,{type:'discussionRequest',patientId:'p4',topic:'A private question for my doctor'});
  assert.ok(!project(s,pharma).supportRequests.some(r=>r.topic.includes('private')));
  assert.equal(project(s,other).supportRequests.length,1);
});

test('persisted demo upgrade preserves edits and patient persona login opens the Hindi workspace',async()=>{
  const db=new DatabaseSync(':memory:');
  try{
    db.exec(await readFile(new URL('../drizzle/0000_demo.sql',import.meta.url),'utf8'));
    const DB={prepare(sql){const q=db.prepare(sql);return {bind(...v){return {first:()=>q.get(...v),run:()=>({meta:q.run(...v)})};}};}};
    const old={...seed(),tenantId};old.patients[0].name='Retained patient edit';
    db.prepare('insert into demo_workspaces values(?,?,?)').run(tenantId,7,JSON.stringify(old));
    const store=demoStore(DB);
    assert.equal((await store.read(tenantId)).revision,8);
    const upgraded=await store.read(tenantId);
    assert.equal(upgraded.revision,8);assert.equal(upgraded.state.patients[0].name,'Retained patient edit');
    assert.equal(upgraded.state.patients.filter(p=>p.id==='p4').length,1);
    const url='https://demo.example/api/';
    const login=await api(new Request(url+'login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'patient',demoPersona:'sunita'})}),{DB});
    assert.equal(login.status,200);
    const cookie=login.headers.get('Set-Cookie').split(';')[0];
    const view=await (await api(new Request(url+'workspace',{headers:{cookie}}),{DB})).json();
    assert.equal(view.patients.length,1);assert.equal(view.patients[0].id,'p4');assert.equal(view.protocols[0].language,'hi');
  }finally{db.close();}
});
