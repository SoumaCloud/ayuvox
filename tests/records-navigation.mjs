import assert from 'node:assert/strict';
import {launch,teardown,win,select,text,until,click,role,talk,requests} from './dom-harness.mjs';

const field=(id,value)=>{
  const input=select('#'+id); assert.ok(input,'missing '+id); input.value=String(value);
  input.dispatchEvent(new win.Event('input',{bubbles:true}));
};
async function submit(id,pending){
  const form=select('#'+id); assert.ok(form&&form.checkValidity(),'invalid form '+id);
  form.dispatchEvent(new win.Event('submit',{bubbles:true,cancelable:true}));
  await until('submitted '+id,pending??(()=>!form.isConnected || (form.closest('dialog') && !form.closest('dialog').open)));
}
const view=async()=>(await fetch('/api/workspace')).json();
const apiAction=(payload,key)=>fetch('/api/action',{method:'POST',headers:{'Content-Type':'application/json',...(key?{'idempotency-key':key}:{})},body:JSON.stringify(payload)});
const button=(act,id)=>'[data-act="'+act+'"]'+(id?'[data-ref="'+id+'"]':'');

try{
  await launch();
  const {intakeModal}=await import('../app/records.mjs');
  intakeModal('New patient Miss Smira, age 42, has type 2 diabetes. Ask her about blood sugar and sleep daily at six PM for thirty days in English. Flag concerns for clinician review.');
  await until('intake review form',()=>select('#intakeform'));
  assert.equal(select('#newName').value,'Smira');assert.equal(select('#newAge').value,'42');
  assert.equal(select('#newCondition').value,'type 2 diabetes');
  assert.ok(!requests.some(r=>r.payload?.type==='enroll'));
  field('newMedications','Synthetic medicine D');
  field('newPlan','Ask about blood sugar daily at 6 PM for thirty days in English. Follow the clinic escalation policy.');
  await until('server-compiled questions',()=>text('#intakePreview').includes('your meter'));
  await submit('intakeform');
  const initial=await view(),p=initial.patients.find(p=>p.name==='Smira');
  assert.ok(p.id&&p.synthetic);assert.deepEqual(p.medications,['Synthetic medicine D']);
  const plan=initial.protocols.find(plan=>plan.patientId===p.id);
  assert.ok(plan&&!plan.missing.length&&plan.status==='draft');assert.equal(p.consent.monitoring,false);
  assert.equal((await apiAction({type:'approve',protocolId:plan.id})).status,403);
  await click(button('editProfile',p.id));
  field('newCondition','Synthetic glucose follow-up');
  await submit('profileform');
  assert.equal((await view()).patients.find(v=>v.id===p.id).condition,'Synthetic glucose follow-up');

  await talk('Show labs for Smira');
  await click(button('newLab',p.id));
  field('labValue',97);field('labDate','2026-01-15T09:30');field('labSource','Synthetic reviewed lab report');
  await submit('labform');
  let lab=(await view()).measurements.find(m=>m.patientId===p.id);
  assert.equal(lab.value,97);assert.equal(lab.verification,'clinician-reviewed');
  await click(button('correctLab',lab.id));field('labValue',98);field('labReason','Fictional transcription correction');
  await submit('correctform');
  lab=(await view()).measurements.find(m=>m.id===lab.id);
  assert.equal(lab.value,98);assert.equal(lab.revisions[0].value,97);
  assert.equal(lab.reason,'Fictional transcription correction');

  // A second clinician tab saves while the first tab still displays the previous revision.
  await click(button('correctLab',lab.id));
  const captured=Number(select('#correctform').dataset.revision);
  assert.equal(captured,lab.revision);
  const concurrent=await apiAction({type:'correctMeasurement',measurementId:lab.id,expectedRevision:captured,
    value:99,unit:lab.unit,source:lab.source,measuredAt:lab.measuredAt,reason:'Independent synthetic correction.'});
  assert.equal(concurrent.status,200);
  field('labValue',100);field('labReason','Stale first-tab correction.');
  await submit('correctform',()=>requests.at(-1)?.status===409);
  assert.equal((await view()).measurements.find(m=>m.id===lab.id).value,99);
  await click('dialog[open] [data-act="close"]');

  await talk('Open Smira');
  await click(button('demoPatient',p.id));
  await until('new patient session',()=>select('#lang'));
  const patientView=await view();
  assert.deepEqual(patientView.patients.map(x=>x.id),[p.id]);
  assert.ok(!patientView.protocols.some(plan=>plan.status==='draft'));
  assert.deepEqual(patientView.inventory,[]);
  assert.equal((await apiAction({type:'correctMeasurement',measurementId:lab.id})).status,403);
  const noConsent={type:'reading',patientId:p.id,value:109,unit:'mg/dL',source:'Synthetic meter',measuredAt:new Date().toISOString()};
  assert.equal((await apiAction(noConsent)).status,403);
  await talk('Open sharing preferences');
  select('#monitoring').checked=true;select('#sharing').checked=false;
  await submit('consentform',()=>requests.at(-1)?.payload?.type==='consent'&&requests.at(-1).status===200);
  await talk('Show my glucose');
  await click(button('newReading',p.id));
  field('labValue',109);field('labSource','Synthetic patient meter');
  await submit('readingform');
  let personal=(await view()).measurements.find(m=>m.source==='Synthetic patient meter');
  assert.equal(personal.verification,'patient-reported');assert.equal(personal.value,109);
  await click(button('correctLab',personal.id));field('labValue',108);field('labReason','Patient reread the synthetic meter.');
  await submit('correctform');
  personal=(await view()).measurements.find(m=>m.id===personal.id);
  assert.equal(personal.value,108);assert.equal(personal.revisions[0].value,109);
  await role('doctor');
  assert.equal((await apiAction({type:'correctMeasurement',measurementId:personal.id})).status,403);
  await click(button('nav','Monitoring agents'));await click(button('preview',plan.id));
  await click(button('approve',plan.id));
  await until('approved clinician plan',()=>!select('dialog[open]'));
  assert.ok((await view()).protocols.some(x=>x.id===plan.id&&x.status==='active'));

  await role('pharma');
  await talk('Show low stock');
  await until('stockroom',()=>text('h1')==='Medicine inventory');
  assert.deepEqual((await view()).measurements,[]);
  await click(button('newStock'));
  field('stockName','QA synthetic test material');field('stockUnit','packs');field('stockReorder',2);
  await submit('stockitemform');
  const item=(await view()).inventory.find(x=>x.name==='QA synthetic test material');
  assert.equal(item.quantity,0);
  await click(button('stock',item.id));field('stockCount',3);field('stockNote','Synthetic delivery.');
  await submit('stockmoveform',()=>text('dialog').includes('Synthetic delivery.'));
  field('stockDirection',-1);field('stockCount',2);field('stockNote','Synthetic issue.');
  await submit('stockmoveform',()=>text('dialog').includes('Synthetic issue.'));
  const consume={type:'stockMove',itemId:item.id,delta:-1,note:'Concurrent synthetic issue.'};
  const [a,b]=await Promise.all([apiAction(consume,'different-key-A'),apiAction(consume,'different-key-B')]);
  assert.deepEqual([a.status,b.status].sort(),[200,400],'only one issue may consume the last pack');
  const final=(await view()).inventory.find(x=>x.id===item.id);
  assert.equal(final.quantity,0);
  assert.equal(final.movements.filter(m=>m.note==='Concurrent synthetic issue.').length,1);
  assert.deepEqual((await view()).patients,[]);
  console.log('PASS: spoken enrollment preview, reviewed profile edit, consent before approval, manual lab entry, patient glucose entry, same-author corrections with history, programme isolation and concurrent stock issuance.');
}finally{teardown()}
