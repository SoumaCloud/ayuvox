// Simulated microphone/provider audio; real UI, actions, persistence and authorization.
import assert from 'node:assert/strict';
import {launch,teardown,select,text,until,click,role,win,requests,configureDirectVoice} from './dom-harness.mjs';
const device=configureDirectVoice();
for(const target of [globalThis,win]){
 target.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};
 target.speechSynthesis={getVoices:()=>['en-IN','hi-IN','bn-IN'].map(lang=>({lang,localService:true})),cancel(){},speak(u){queueMicrotask(()=>u.onend?.())}};
}
const baseFetch=globalThis.fetch;
globalThis.fetch=async(path,options)=>{
 if(path==='/api/session'){const r=await baseFetch(path,options);return Response.json({...await r.json(),taskPlanner:true})}
 if(path==='/api/voice/interpret'){const {text,language}=JSON.parse(options.body);return Response.json({type:'draftNote',patientId:'p1',text,language})}
 return baseFetch(path,options);
};
async function allow(){const button=select('[data-voice=allow]');if(button)await click('[data-voice=allow]')}
async function voice(words){
 device.transcripts.push(words);await click('[data-act=talk]');await allow();await until('microphone recording',device.recording);
 await click('[data-talk=record]');await until('command completed',()=>!select('#ayuvox-talk[open]'));
}
try{
 await launch();
 await voice('Show my patients');await until('patient dashboard',()=>text('h1')==='Patients');
 assert.equal(device.clips[0].text,'Show my patients');assert.equal(device.tracks[0].stopped,true);
 const instruction='Prepare a report for Ananya Sen. She reports improved sleep.';
 device.transcripts.push(instruction);await click('[data-act=talk]');await allow();await until('microphone recording',device.recording);
 await click('[data-talk=record]');await until('spoken readback',()=>/Shall I save it as reviewed/.test(text('#talk-question')));
 assert.equal((await(await fetch('/api/workspace')).json()).clinicianNotes.filter(n=>n.patientId==='p1').length,0,'dictation alone cannot save a clinical note');
 device.transcripts.push('Yes, save it');await click('[data-talk=record]');await until('approval microphone',device.recording);
 await click('[data-talk=record]');await until('report saved by spoken approval',()=>!select('#ayuvox-talk[open]'));
 const view=await(await fetch('/api/workspace')).json();assert.equal(view.clinicianNotes[0].sourceText,instruction);
 await role('patient');
 select('#lang').value='hi';select('#lang').dispatchEvent(new win.Event('change',{bubbles:true}));
 await click('[data-act=patientstart]');select('#voiceConsent').checked=true;
 device.transcripts.push('आज मैं ठीक हूँ।');await click('[data-act=startsession]');await allow();await until('patient answer microphone',device.recording);
 const before=requests.filter(r=>r.path==='/api/action').length;
 await click('[data-act=focusAnswer]');
 await until('next spoken question',()=>select('#answer')&&device.recording()&&device.clips.at(-1).language==='hi');
 assert.equal(requests.filter(r=>r.path==='/api/action').length,before,'a voice answer cannot submit the whole visit');
 await click('[data-act=close]');await until('microphone released on close',()=>device.tracks.every(t=>t.stopped));
 await role('pharma');await voice('Show low stock');await until('medicine inventory',()=>/inventory/i.test(text('h1')));
 assert.ok(device.tracks.every(t=>t.stopped));
 console.log('PASS: one-tap in-app voice navigates doctor and medicine dashboards, prepares an editable report with explicit save, records a Hindi patient answer and advances the conversation, and releases every microphone track. Device and provider speech were simulated.');
}finally{teardown()}
