import assert from 'node:assert/strict';
import {launch,teardown,win,recognition,select,text,until,click,role,spoken,talk,requests,cancelPartialCommand} from './dom-harness.mjs';

try{
  await launch();
  await cancelPartialCommand();
  await talk('Open Ananya Sen');
  await until('selected synthetic patient',()=>text('h1').includes('Ananya Sen'));
  assert.equal(requests.filter(r=>r.path==='/api/action').length,0);

  // Professional fallback: a dictation utility inserts plain text into a focused editable field.
  await talk('Open weekly report',{osInsertion:true});
  await until('evidence-linked report',()=>select('dialog[open] [data-act="speakReport"]'));
  await click('dialog[open] [data-act="close"]');

  await talk('Create a care plan for Ananya Sen');
  const clinicianInput=await until('editable clinician instruction',()=>select('dialog[open] #instruction'));
  assert.equal(select('#cmdPatient').value,'p1');
  clinicianInput.focus();
  const instruction='Monitor medication access daily at 6 PM for thirty days in Bengali. Flag medication access for clinician review.';
  clinicianInput.setRangeText(instruction,0,clinicianInput.value.length,'end');
  clinicianInput.dispatchEvent(new win.InputEvent('input',{data:instruction,inputType:'insertText',bubbles:true}));
  await click('dialog[open] [data-act="interpret"]');
  await until('reviewable monitoring configuration',()=>select('dialog[open] [data-act="approve"]'));
  assert.equal(requests.at(-1).payload.type,'compile');
  assert.equal(requests.at(-1).payload.instruction,instruction);
  await click('dialog[open] [data-act="approve"]');
  await until('clinician approval accepted',()=>!select('dialog[open]'));

  await role('patient');
  await talk('আমার সম্মতি দেখান');
  await until('patient consent settings',()=>select('#consentform'));
  await talk('আমার চেক ইন শুরু করুন');
  const consent=await until('consent gate before microphone check-in',()=>select('#voiceConsent'));
  assert.equal(consent.checked,false);
  consent.checked=true;
  await click('[data-act="startsession"]');
  const before=recognition;
  await click('[data-act="listen"]');
  await until('recognition for Bengali clinical response',()=>recognition!==before&&recognition?.lang==='bn-IN');
  recognition.say('ওষুধ',false);
  await until('interim patient answer',()=>text('#voiceStatus').includes('ওষুধ'));
  assert.equal(select('#answer').value,'');
  const answer='ওষুধ কিনতে পারছি না।';
  recognition.say(answer,true);
  await until('reviewable final answer',()=>select('#answer').value===answer);
  assert.equal(requests.filter(r=>r.payload?.type==='conversation').length,0);
  await click('[data-act="nextQuestion"]');
  await click('[data-act="submitVisit"]');
  await until('patient conversation persisted',()=>!select('dialog[open]'));
  const submitted=requests.find(r=>r.payload?.type==='conversation');
  assert.equal(submitted.status,200); assert.equal(submitted.payload.turns[0].answer,answer);
  const saved=await (await fetch('/api/workspace')).json();
  const evidence=saved.observations.find(o=>o.quote===answer);
  assert.ok(evidence&&saved.conversations.some(c=>c.id===evidence.conversationId));
  assert.equal(evidence.verification,'patient-reported');

  await role('pharma');
  await talk('Open programme briefing');
  await until('scoped programme report',()=>select('[data-act="speakReport"]'));
  if(select('dialog[open] [data-act="close"]'))await click('dialog[open] [data-act="close"]');
  await talk('Show my assigned cases',{osInsertion:true});
  await until('programme case queue',()=>select('[data-act="case"]'));
  assert.ok(!document.body.textContent.includes(answer),'unassigned clinical evidence leaked into programme UI');
  assert.deepEqual(requests.filter(r=>r.path==='/api/action').map(r=>r.payload.type),['compile','approve','conversation']);
  assert.ok(requests.every(r=>r.status===200));
  console.log('PASS: all three central Talk controls navigate from final speech events, the unsupported-recognition fallback accepts focused text insertion, clinician approval gates changes, and a Bengali partial/final answer becomes a stored clinical observation after confirmation. '+spoken+' navigation commands used simulated browser speech events.');
}finally{
  teardown();
}
