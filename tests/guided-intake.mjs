// Real app, request handler and SQLite store. Device speech I/O is simulated.
import assert from 'node:assert/strict';
import {launch,teardown,win,recognition,select,text,until,click,talk,requests} from './dom-harness.mjs';

const questionsSpoken=[];
const fakeSynth={
  getVoices(){return ['en-IN','hi-IN','bn-IN'].map(lang=>({lang,localService:true,name:'Test voice '+lang}));},
  speak(utterance){questionsSpoken.push(utterance.text);queueMicrotask(()=>utterance.onend?.());},
  cancel(){}
};
class TestUtterance {constructor(text){this.text=text;}}
for(const target of [globalThis,win]){
  target.speechSynthesis=fakeSynth;
  target.SpeechSynthesisUtterance=TestUtterance;
}
const view=async()=>(await fetch('/api/workspace')).json();
const mutations=()=>requests.filter(r=>r.path==='/api/action');
const field=()=>select('#guidedQuestion')?.dataset.field;
const questionFor=async key=>{
  await until('current guided question '+key,()=>field()===key);
  assert.equal(document.querySelectorAll('dialog[open] #guidedIntake #guidedQuestion').length,1);
  assert.ok(!select('#intakeform'),'manual editor appeared before review');
};
const listening=()=>recognition && !recognition.stopped && recognition.onresult;
async function answer(key,response){
  await questionFor(key);await until('listening for '+key,listening);
  recognition.say(response,true);
  await until('question advanced after '+key,()=>field()!==key);
  assert.equal(mutations().length,0,'a guided answer wrote to the record');
}
try{
  await launch();
  const initial=await view();
  await talk('Add a patient');
  await questionFor('name');await until('listening for name',listening);
  const first=recognition;
  first.say('Sam',false);
  assert.equal(field(),'name');
  await click('#guidedIntake [data-guided="pause"]');
  await until('pause released microphone',()=>first.stopped);
  assert.equal(field(),'name');
  assert.equal(mutations().length,0);
  await click('#guidedIntake [data-guided="repeat"]');
  await until('repeat starts a new recording',()=>recognition!==first&&listening());
  await answer('name','Synthetic Sam');
  await answer('age','forty two years old');
  await answer('condition','Synthetic follow-up after consultation.');
  await answer('language','English');
  await answer('questions','blood sugar and sleep');
  await answer('time','six PM');
  await answer('duration','thirty days');
  await answer('escalation','Follow the clinic escalation policy.');
  await until('editable review form',()=>select('#intakeform') && !select('dialog[open] #guidedIntake'));
  assert.equal(select('#newName').value,'Synthetic Sam');
  assert.equal(select('#newAge').value,'42');
  assert.equal(select('#newLang').value,'en');
  assert.match(select('#newPlan').value,/blood sugar/i);
  assert.match(select('#newPlan').value,/sleep/i);
  assert.ok(questionsSpoken.length>=8,'expected spoken prompts across the guided interview');
  const reviewed=await view();assert.equal(reviewed.patients.length,initial.patients.length);
  const name=select('#newName');name.value='Synthetic Sam Patel';
  name.dispatchEvent(new win.Event('input',{bubbles:true}));
  const form=select('#intakeform');assert.ok(form.checkValidity());
  form.dispatchEvent(new win.Event('submit',{bubbles:true,cancelable:true}));
  await until('reviewed enrollment written',()=>mutations().some(r=>r.payload.type==='enroll'&&r.status===200));
  const saved=await view();
  const patient=saved.patients.find(p=>p.name==='Synthetic Sam Patel');
  assert.deepEqual(saved.patients.length,initial.patients.length+1);
  assert.equal(patient.age,42);assert.equal(patient.consent.monitoring,false);
  const draft=saved.protocols.find(p=>p.patientId===patient.id);
  assert.equal(draft.status,'draft');assert.deepEqual(draft.missing,[]);assert.equal(draft.duration,30);assert.equal(draft.time,'18:00');
  assert.equal(mutations().length,1);
  console.log('PASS: center-microphone enrollment, eight sequential spoken questions, partial transcript, pause/repeat/retry, spoken age and duration, optional review edits and exactly one enrollment write after explicit save. Speech recognition and playback used test doubles.');
}finally{teardown()}
