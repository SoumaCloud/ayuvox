// The browser and voice events are simulated. The compiler and HTTP service are real.
import assert from 'node:assert/strict';
import {win,launch,teardown,flowInsert,click,select,until,requests} from './dom-harness.mjs';
import {localAnswer,spokenSkip} from '../app/guided-language.mjs';
const scenarios={
 en:['Synthetic Sam','forty two years old','follow-up for sleep','English','blood sugar and sleep','six PM','thirty days','Follow the clinic policy'],
 hi:['कल्पना','बयालीस साल','मधुमेह के लिए निगरानी','हिंदी','ब्लड शुगर और नींद','शाम के छह बजे','३० दिन','क्लिनिक की नीति'],
 bn:['কল্পনা','৪২ বছর','ডায়াবেটিসের জন্য পর্যবেক্ষণ','বাংলা','ব্লাড সুগার ও ঘুম','সন্ধ্যা ছয়টা','ত্রিশ দিন','ক্লিনিকের নীতি']
};
const messages=[];
const synth={getVoices(){return Object.keys(scenarios).map(k=>({lang:k+'-IN',localService:true}))},speak(v){messages.push([v.lang,v.text]);queueMicrotask(()=>v.onend?.())},cancel(){}};
for(const target of [globalThis,win]){target.speechSynthesis=synth;target.SpeechSynthesisUtterance=class{constructor(text){this.text=text}}}
try{
 await launch();const {startGuidedIntake}=await import('../app/guided-intake.mjs');
 for(const [lang,answers] of Object.entries(scenarios)){
  const before=messages.length;
  startGuidedIntake('',lang);
  for(const [i,field] of ['name','age','condition','language','questions','time','duration','escalation'].entries()){
   await until(lang+' input '+field,()=>select('#guidedQuestion')?.dataset.field===field && document.activeElement===select('#guidedAnswer'));
   flowInsert(select('#guidedAnswer'),answers[i]);
   await click('[data-guided=next]');
   await until('next field',()=>select('#guidedQuestion')?.dataset.field!==field);
  }
  await until('parsed daily plan',()=>select('#intakePreview')?.textContent.includes('18:00'));
  assert.equal(select('#newAge').value,'42');assert.equal(select('#newCondition').value,answers[2]);assert.equal(select('#newName').value,answers[0]);
  assert.equal(select('#newLang').value,lang);assert.ok(select('#intakePreview').textContent.includes('30 days'));
  assert.ok(select('#intakeform').parentElement.textContent.includes(answers[4]),'Original dictated wording was lost.');
  assert.ok(messages.length-before>=8);
  assert.ok(messages.slice(before).every(([locale,text])=>locale===lang+'-IN' && (lang==='en'||(lang==='hi'?/[\u0900-\u097f]/:/[\u0980-\u09ff]/).test(text))));
  document.getElementById('dialog').close();
 }
 assert.equal(requests.filter(r=>r.path==='/api/action').length,0);
 assert.equal(localAnswer('duration','দুই সপ্তাহ','bn'),'2 weeks');
 assert.equal(localAnswer('age','४२ साल','hi'),'42');
 assert.equal(localAnswer('time','সকাল ৭টা','bn'),'7:00 am');
 assert.throws(()=>localAnswer('questions','नींद नहीं पूछें','hi'));
 assert.throws(()=>localAnswer('escalation','রক্তে শর্করা ১০০ হলে ওষুধ বদলান','bn'));
 assert.throws(()=>localAnswer('time','छह बजे','hi'));
 assert.equal(spokenSkip('বাদ দিন'),true);
 console.log('PASS: eight guided prompts and reviewed Flow insertions in each locale; exact Bengali and Hindi transcript preserved; script digits, oral numbers, AM/PM, scope and unsupported medical rules verified with simulated speech.');
}finally{teardown()}
