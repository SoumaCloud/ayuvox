// AI intent and Flow insertion are simulated; review, storage and role projection are real.
import assert from 'node:assert/strict';
import {launch,teardown,select,until,click,role,talk,win,requests} from './dom-harness.mjs';
const originalFetch=globalThis.fetch;
const instruction='Draft a report for Ananya Sen. She reports better sleep and wants to discuss her refill.';
try{
 globalThis.fetch=async(path,options)=>{
  if(path==='/api/session'){
   const r=await originalFetch(path,options),data=await r.json();
   return Response.json({...data,taskPlanner:true,assistantProvider:'openai'});
  }
  if(path==='/api/voice/interpret')return Response.json({type:'draftNote',patientId:'p1',language:'en',text:instruction});
  return originalFetch(path,options);
 };
 await launch();await talk(instruction,{osInsertion:true});
 await until('report review form',()=>select('#clinicianNoteForm'));
 const before=requests.filter(r=>r.path==='/api/action').length;
 select('#noteReviewed').checked=true;
 await click('#clinicianNoteForm button[type=submit]');
 await until('report saved',()=>!select('dialog[open] #clinicianNoteForm'));
 assert.equal(requests.filter(r=>r.path==='/api/action').length,before+1);
 const data=await(await fetch('/api/workspace')).json();
 assert.equal(data.clinicianNotes[0].sourceText,instruction);
 await role('patient');
 assert.ok(document.querySelector('#main').textContent.includes(instruction));
 await talk('I want to talk to my doctor',{osInsertion:true});
 await until('patient report offered',()=>select('#includeDoctorReport'));
 const message=select('#supportNote');message.value='Please review my report and contact me.';
 message.dispatchEvent(new win.InputEvent('input',{bubbles:true,inputType:'insertText'}));
 await click('[data-act=sendDiscussion]');
 await until('report request persisted',()=>requests.some(r=>r.path==='/api/action'&&r.payload?.type==='discussionRequest'&&r.status===200));
 const own=await(await fetch('/api/workspace')).json();
 const request=own.supportRequests.find(r=>r.topic==='Please review my report and contact me.');
 assert.ok(request.report.evidenceIds.length);
 await role('pharma');
 const programme=await(await fetch('/api/workspace')).json();
 assert.equal(programme.clinicianNotes.length,0);
 assert.ok(!programme.supportRequests.some(r=>r.id===request.id));
 console.log('PASS: Flow dictation prepares a clinician report, explicit review saves it, the patient sees it and can confirm sending their report to the doctor, programme staff cannot see either.');
}finally{globalThis.fetch=originalFetch;teardown()}
