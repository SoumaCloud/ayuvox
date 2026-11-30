// Uses real UI/state/API, with simulated recognition and speech playback.
import assert from 'node:assert/strict';
import {launch,teardown,recognition,select,text,until,click,role,win,requests} from './dom-harness.mjs';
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
 const first=recognition;
 first.say('Show patients',true);
 await until('second listening turn',()=>recognition!==first&&recognition?.onresult&&!recognition.stopped);
 assert.match(text('h1'),/Patients/);
 const second=recognition;
 second.say('Open Ananya Sen',true);
 await until('third listening turn',()=>recognition!==second&&recognition?.onresult&&!recognition.stopped);
 assert.equal(text('h1'),'Ananya Sen');
 recognition.say('Stop listening',true);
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
  let prior;
  for(let i=0;i<plan.questions.length;i++){
   await until('question '+i+' in '+language,()=>recognition!==prior&&recognition?.onresult&&!recognition.stopped&&select('#answer'));
   assert.equal(recognition.lang,language+'-IN');
   prior=recognition;
   recognition.say({en:'No concern today',hi:'आज कोई परेशानी नहीं है',bn:'আজ কোনো অসুবিধা নেই'}[language],true);
  }
  await until('review before saving',()=>select('[data-act=submitVisit]'));
  assert.equal(requests.filter(r=>r.path==='/api/action').length,before);
  await click('[data-act=submitVisit]');
  await until('explicit save',()=>!select('dialog[open]'));
  assert.equal(requests.filter(r=>r.path==='/api/action').length,before+1);
 }
 console.log('PASS: consecutive voice navigation and spoken stop; English, Hindi and Bengali check-ins ask and listen through every question, then require an explicit reviewed save.');
}finally{teardown()}
