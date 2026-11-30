// Exercises real DOM controls and persisted requests, with reviewed Flow insertions supplied by the harness.
import assert from 'node:assert/strict';
import {launch,teardown,select,text,until,click,talk,role,requests,flowInsert} from './dom-harness.mjs';
const workspace=async()=>(await fetch('/api/workspace')).json();
const close=()=>click('dialog[open] [data-act=close]');
try{
  await launch();
  assert.match(text('#roleGreeting'),/Hello, Doctor Sanmay/);
  await talk('Today’s check-ins');await until('schedule visible',()=>text('#dialog').includes('active monitoring plans'));await close();
  await click('[data-act=account]');await click('[data-act=demoSunita]');
  await until('Hindi demo greeting',()=>text('#roleGreeting').includes('नमस्ते सुनीता जी'));
  assert.equal((await workspace()).patients[0].name,'Sunita Devi');
  await talk('मेरी दवा उपलब्ध है?');
  await until('selected listed medicine',()=>select('#stockMedicine')?.value==='Sample medicine D');
  assert.equal(requests.filter(r=>r.payload?.type==='stockEnquiry').length,0);
  await click('[data-act=submitStockInquiry]');await until('inventory result',()=>text('dialog').includes('8 packs'));
  assert.equal((await workspace()).supportRequests.find(r=>r.kind==='stock').stockSnapshot.quantity,8);
  await close();
  await talk('मुझे डॉक्टर से बात करनी है');
  await until('draft message',()=>select('#supportNote'));
  flowInsert(select('#supportNote'),'मुझे मुलाकात का समय चाहिए।');
  await click('[data-act=sendDiscussion]');await until('appointment request',()=>text('dialog').includes('मुझे मुलाकात का समय चाहिए।'));
  assert.equal((await workspace()).supportRequests.find(r=>r.direction==='patient_to_doctor').status,'requested');
  await close();
  await role('pharma');assert.match(text('#roleGreeting'),/Dr Ramesh/);
  await talk('Discuss the medicine with Dr Ramesh');await until('invitation',()=>text('dialog').includes('Sample medicine D'));
  assert.doesNotMatch(text('dialog'),/मुझे मुलाकात का समय चाहिए/);
  await click('[data-act=reviewSupport][data-ref="sunita-case-discussion"]');
  flowInsert(select('#supportNote'),'Checked the synthetic medicine inventory.');
  await click('[data-act=answerSupport]');await until('programme reply',()=>text('dialog').includes('Checked the synthetic medicine inventory.'));
  assert.equal((await workspace()).supportRequests.find(r=>r.id==='sunita-case-discussion').status,'answered');
  await close();await role('doctor');await click('[data-act=supportInbox]');
  const request=(await workspace()).supportRequests.find(r=>r.direction==='patient_to_doctor');
  await click('[data-act=reviewSupport][data-ref="'+request.id+'"]');
  flowInsert(select('#supportNote'),'Care team will coordinate a time.');
  await click('[data-act=answerSupport]');await until('doctor reply',()=>text('dialog').includes('Care team will coordinate a time.'));
  console.log('PASS: scoped Sanmay/Sunita/drug-support greetings, spoken schedule, reviewed stock enquiry with actual balance, private appointment request and two-way doctor/programme replies.');
}finally{teardown()}
