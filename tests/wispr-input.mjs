// Exercise the browser-visible boundary of OS dictation: text arrives in the active field.
// No real microphone, Wispr app installation or cloud audio service is required.
import assert from 'node:assert/strict';
import {launch,teardown,win,select,text,until,click,requests} from './dom-harness.mjs';
function insert(selector,value){
  const e=select(selector);assert.equal(document.activeElement,e,'field must already have focus: '+selector);
  e.setRangeText(value,0,e.value.length,'end');
  e.dispatchEvent(new win.InputEvent('input',{inputType:'insertFromPaste',data:value,bubbles:true}));
}
async function command(value){
  await click('.talk-dock');
  assert.ok(!select('#talk-input').closest('[hidden]'));
  assert.match(text('#talk-method'),/Wispr Flow/);
  insert('#talk-input',value);assert.ok(text('#talk-status'));
  await click('[data-talk="continue"]');
  await until('closed command sheet',()=>!select('#ayuvox-talk'));
}
try{
  await launch();
  let captures=0;
  class ForbiddenRecognizer{constructor(){captures++;throw Error('Ayuvox must use Wispr Flow for input.');}}
  globalThis.SpeechRecognition=win.SpeechRecognition=ForbiddenRecognizer;
  globalThis.webkitSpeechRecognition=win.webkitSpeechRecognition=ForbiddenRecognizer;
  for(const nav of [globalThis.navigator,win.navigator])Object.defineProperty(nav,'mediaDevices',{configurable:true,value:{getUserMedia(){captures++;throw Error('Unexpected capture');}}});
  await command('New patient');
  await until('name field',()=>select('#guidedQuestion')?.dataset.field==='name');
  insert('#guidedAnswer','Synthetic Asha');
  await click('[data-guided=next]');await until('age',()=>select('#guidedQuestion')?.dataset.field==='age');
  insert('#guidedAnswer','forty two');await click('[data-guided=manual]');
  assert.equal(select('#newName').value,'Synthetic Asha');assert.equal(select('#newAge').value,'42');
  assert.equal(requests.filter(r=>r.payload?.type==='enroll').length,0);
  await click('dialog[open] [data-act=close]');await click('[data-act=account]');await click('[data-act=demoSunita]');
  await until('patient home',()=>!!select('[data-act=patientstart]'));
  await command('Start my check-in');const consent=select('#voiceConsent');assert.equal(consent.checked,false);
  consent.checked=true;await click('[data-act=startsession]');insert('#answer','आज मेरी शुगर 105 थी।');
  await click('[data-act=nextQuestion]');insert('#answer','मैंने दवा ली।');await click('[data-act=nextQuestion]');
  insert('#answer','दवा मिल गई।');await click('[data-act=nextQuestion]');
  assert.match(text('#dialog'),/दवा मिल गई/);await click('[data-act=submitVisit]');
  await command('मुझे डॉक्टर से बात करनी है');insert('#supportNote','मुलाकात का समय चाहिए।');
  await click('[data-act=sendDiscussion]');
  await until('saved discussion request',()=>requests.some(r=>r.payload?.topic==='मुलाकात का समय चाहिए।'&&r.status===200));
  assert.equal(captures,0);
  assert.equal(requests.filter(r=>/transcrib|transcription|voice\/session/.test(r.path)).length,0);
  console.log('PASS: focused desktop/mobile-compatible fields accept OS-style text insertion for Talk, guided intake, Hindi check-in and support notes; explicit submission gates writes; no browser microphone or transcription used.');
}finally{teardown()}
