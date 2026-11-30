// Uses real UI/state/API, with simulated Flow insertion and speech playback.
import assert from 'node:assert/strict';
import {launch,teardown,flowInsert,select,text,until,click,role,win,requests} from './dom-harness.mjs';
const voices=['en-IN','hi-IN','bn-IN'].map(lang=>({lang,localService:true}));
for(const scope of [globalThis,win]){
 scope.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};
 scope.speechSynthesis={getVoices:()=>voices,cancel(){},speak(u){queueMicrotask(()=>u.onend?.())}};
}
try{
 await launch();
 await click('[data-act=talk]');
 select('#talk-continuous').checked=true;
 select('#talk-continuous').dispatchEvent(new win.Event('change',{bubbles:true}));
 for(const [words,heading] of [['Show patients','Patients'],['Open Ananya Sen','Ananya Sen']]){
   const prior=select('#talk-input');
   flowInsert(prior,words);
   await click('[data-talk=continue]');
   await until('next focused turn',()=>select('#talk-input')!==prior&&select('#talk-input')===document.activeElement);
   assert.equal(text('h1'),heading);
 }
 flowInsert(select('#talk-input'),'Stop listening');
 await click('[data-talk=continue]');
 await until('conversation stopped',()=>!select('#ayuvox-talk[open]'));
 assert.equal(requests.filter(r=>r.path==='/api/action').length,0);
 await role('patient');
 for(const language of ['en','hi','bn']){
  select('#lang').value=language;select('#lang').dispatchEvent(new win.Event('change',{bubbles:true}));
  await click('[data-act=patientstart]');
  select('#voiceConsent').checked=true;
  select('[data-act=startsession]').click();
  const before=requests.filter(r=>r.path==='/api/action').length;
  const plan=(await (await fetch('/api/workspace')).json()).protocols.find(p=>p.status==='active');
  for(let i=0;i<plan.questions.length;i++){
   await until('question '+i+' in '+language,()=>select('#answer')&&document.activeElement===select('#answer'));
   flowInsert(select('#answer'),{en:'No concern today',hi:'आज कोई परेशानी नहीं है',bn:'আজ কোনো অসুবিধা নেই'}[language]);
   await click('[data-act=nextQuestion]');
  }
  await until('review before saving',()=>select('[data-act=submitVisit]'));
  assert.equal(requests.filter(r=>r.path==='/api/action').length,before);
  await click('[data-act=submitVisit]');
  await until('explicit save',()=>!select('dialog[open]'));
  assert.equal(requests.filter(r=>r.path==='/api/action').length,before+1);
 }
 console.log('PASS: consecutive voice navigation and stop; English, Hindi and Bengali check-ins focus each reviewed Flow answer, then require an explicit reviewed save.');
}finally{teardown()}
