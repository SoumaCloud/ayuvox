// The JS application, real request handler and SQLite are exercised in process.
// SpeechRecognition events, installed voices and speechSynthesis are simulated.
import assert from 'node:assert/strict';
import {launch,teardown,win,recognition,select,text,until,click,role} from './dom-harness.mjs';

const audio=[];
const voices=['en-IN','hi-IN','bn-IN'].map(lang=>({lang,localService:true,name:'QA '+lang}));
const synth={
  getVoices(){return voices;},cancel(){},
  speak(utterance){
    audio.push({text:utterance.text,lang:utterance.lang,voice:utterance.voice?.lang,
      micActive:Boolean(recognition&&!recognition.stopped)});
    queueMicrotask(()=>utterance.onend?.());
  }
};
class Utterance{constructor(text){this.text=text;}}
for(const t of [win,globalThis]){
  t.speechSynthesis=synth;t.SpeechSynthesisUtterance=Utterance;
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
const workspace=async()=>(await fetch('/api/workspace')).json();
const visibleSheet=()=>select('#ayuvox-talk[open]');
const active=()=>recognition&&!recognition.stopped&&recognition.onresult;
function normalizeNumbers(input){
  return input.replace(/[০-৯]/g,v=>String(v.charCodeAt(0)-0x09e6)).replace(/[०-९]/g,v=>String(v.charCodeAt(0)-0x0966));
}
async function command(words,{lang,feedback=true,expectSpoken=true}={}){
  const offset=audio.length;
  await click('button.talk-dock, .talk-dock button, .talk-dock[data-act]');
  await until('command sheet',visibleSheet);
  const selector=select('#talk-language');
  assert.ok(select('#talk-feedback'),'missing acknowledgement preference');
  if(lang&&selector.value!==lang){
    selector.value=lang;selector.dispatchEvent(new win.Event('change',{bubbles:true}));
  }
  const choice=select('#talk-feedback');
  if(choice.checked!==feedback){choice.checked=feedback;choice.dispatchEvent(new win.Event('change',{bubbles:true}));}
  if(!active()){
    if(select('[data-talk="browser"]').getAttribute('aria-pressed')==='false')await click('[data-talk="browser"]');
    else await click('[data-talk="mic"]');
  }
  await until('recognizer ready',active);
  assert.equal(recognition.lang,lang+'-IN');
  recognition.say(words,false);
  await until('visible partial',()=>text('#talk-interim')===words);
  assert.equal(audio.length,offset,'interim speech triggered a spoken reply');
  recognition.say(words,true);
  await until('final routed',()=>!visibleSheet());
  if(expectSpoken)await until('gesture produced speech',()=>audio.length>offset);
  await tick();
  const result=audio.slice(offset);
  if(!expectSpoken)assert.equal(result.length,0,'muted navigation still spoke');
  for(const chunk of result){
    assert.equal(chunk.lang,lang+'-IN');assert.equal(chunk.voice,lang+'-IN');
    assert.equal(chunk.micActive,false,'microphone was still listening to a spoken reply');
  }
  return result.map(c=>c.text).join(' ');
}
try{
  await launch();
  const hi=await command('मेरे मरीजों को दिखाएं',{lang:'hi'});
  assert.match(hi,/[\u0900-\u097f]/);assert.ok(select('#patientsearch'));
  assert.equal(audio.length,1,'simple navigation produced duplicate acknowledgements');
  await command('होम',{lang:'hi',feedback:false,expectSpoken:false});
  assert.match(text('h1'),/Hello, (Dr Sanmay|Doctor)|नमस्ते डॉक्टर सन्मय|নমস্কার ডাক্তার সন্ময়/);
  await click('button.talk-dock, .talk-dock button, .talk-dock[data-act]');
  assert.equal(select('#talk-language').value,'hi','language was not retained in this scope');
  assert.equal(select('#talk-feedback').checked,false,'mute preference was not retained');
  await click('[data-talk="cancel"]');

  const doctor=await workspace();
  const total=doctor.reports.reduce((count,r)=>count+r.completed,0);
  const overview=await command('সব রোগীর সাপ্তাহিক রিপোর্ট খুলুন',{lang:'bn'});
  assert.match(overview,/[\u0980-\u09ff]/);
  const doctorNumbers=normalizeNumbers(overview).match(/\d+/g)||[];
  assert.ok(doctorNumbers.includes(String(doctor.patients.length))&&doctorNumbers.includes(String(total)),
    'portfolio speech did not reflect scoped patient and check-in counts: '+overview);
  await click('dialog[open] [data-act="close"]');
  await role('patient');
  const patient=await workspace(),report=patient.reports[0];
  const own=await command('আমার সাপ্তাহিক রিপোর্ট পড়ে শোনান',{lang:'bn'});
  const ownNumbers=normalizeNumbers(own).match(/\d+/g)||[];
  assert.ok(ownNumbers.includes(String(report.completed))&&ownNumbers.includes(String(report.openConcerns)),
    'patient speech did not reflect individual completion and open-concern counts: '+own);
  const outsiders=doctor.patients.filter(p=>p.id!==patient.patients[0].id);
  for(const other of outsiders)assert.ok(!own.includes(other.name),'spoke a different patient’s name');
  await click('dialog[open] [data-act="close"]');

  await role('pharma');
  const pharma=await workspace();
  assert.deepEqual(pharma.patients,[]);assert.deepEqual(pharma.observations,[]);
  const programme=await command('রিপোর্ট পড়ে শোনান',{lang:'bn',feedback:false});
  const open=pharma.concerns.filter(c=>c.status!=='resolved').length;
  assert.ok((normalizeNumbers(programme).match(/\d+/g)||[]).includes(String(open)),
    'programme speech did not reflect its assigned open cases: '+programme);
  for(const q of [...doctor.patients.map(x=>x.name),...doctor.observations.map(o=>o.quote)]){
    if(q)assert.ok(!programme.includes(q),'programme speech contained a clinical name or private statement');
  }
  // Compare automatic readout with one explicit playback of the same report in the selected language.
  const beforeManual=audio.length;
  await click('dialog[open] [data-act="speakReport"]');
  await until('single manual playback',()=>audio.length>beforeManual);await tick();
  assert.equal(programme,audio.slice(beforeManual).map(item=>item.text).join(' '),'automatic report had an extra acknowledgement or duplicate report');
  assert.ok(audio.slice(beforeManual).every(item=>item.lang==='bn-IN'&&item.voice==='bn-IN'&&!item.micActive));
  console.log('PASS: Hindi spoken navigation, remembered mute, Bengali portfolio/patient/programme report counts and role scoping; all spoken chunks used matching synthesis voices with microphone capture stopped. Speech devices are simulated.');
}finally{teardown()}
