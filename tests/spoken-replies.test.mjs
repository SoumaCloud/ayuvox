import test from 'node:test';
import assert from 'node:assert/strict';
import {navigationReply, preferredTalkLanguage, setTalkLanguage, spokenFeedbackEnabled, setSpokenFeedback, reportSpeech, talkHelp, talkExamples} from '../app/spoken-replies.mjs';
import {resolveTalk} from '../app/talk.mjs';

test('language and automatic reply choices persist per user scope', t=>{
  const prefs=new Map();
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>prefs.get(k),setItem:(k,v)=>prefs.set(k,v)}});
  t.after(()=>original?Object.defineProperty(globalThis,'localStorage',original):delete globalThis.localStorage);
  assert.equal(preferredTalkLanguage('bn-IN','patient'),'bn');
  setTalkLanguage('hi','doctor');setSpokenFeedback(false,'doctor');
  assert.equal(preferredTalkLanguage('en','doctor'),'hi');assert.equal(spokenFeedbackEnabled('doctor'),false);
  assert.equal(preferredTalkLanguage('bn','patient'),'bn');assert.equal(spokenFeedbackEnabled('patient'),true);
  setTalkLanguage('other','doctor');assert.equal(preferredTalkLanguage('en','doctor'),'hi');
});

test('each offered spoken example resolves in its displayed language and workspace',()=>{
  for(const [role,languages] of Object.entries(talkExamples)) for(const [language,examples] of Object.entries(languages)) {
    assert.ok(talkHelp(role,language).includes(examples[0]));
    for(const text of examples) assert.ok(resolveTalk(text,{role,language,patients:[]}).type,text);
  }
  const doctor={role:'doctor',patients:[]};
  for(const text of ['नया मरीज','नया मरीज़ जोड़ें','मरीज़ का पंजीकरण','নতুন রোগী','একজন রোগী যোগ করুন']) {
    assert.equal(resolveTalk(text,doctor).type,'enroll',text);
  }
  assert.match(navigationReply('patient','hi','Ravi'),/Ravi का रिकॉर्ड/);
  assert.match(navigationReply('sharing','bn'),/সেটিংস/);
  assert.equal(navigationReply('read','hi'),'');
});

test('weekly speech uses source counts and referenced same-patient measurements with provenance',()=>{
  const r={patientId:'p1',text:'Original English report.',completed:4,previousCompleted:2,openConcerns:1,measurementIds:['m1','m2']};
  const v={role:'doctor',patients:[{id:'p1',name:'Mira'}],reports:[r],concerns:[{status:'reported',kind:'affordability'},{status:'resolved'}],briefing:{text:'Original portfolio.'},measurements:[
    {id:'m1',patientId:'p1',name:'Blood glucose',value:105,unit:'mg/dL',verification:'patient-reported'},
    {id:'m2',patientId:'p2',name:'SECRET',value:500,unit:'x',verification:'clinician-reviewed'},
    {id:'m3',patientId:'p1',name:'Out of period',value:600,unit:'x'}
  ]};
  assert.equal(reportSpeech(v,r,'en','p1'),r.text);
  const hi=reportSpeech(v,r,'hi','p1');assert.match(hi,/4 चेक-इन/);assert.match(hi,/2 चेक-इन/);assert.match(hi,/रक्त शर्करा 105 mg\/dL.*मरीज़ द्वारा बताया गया/);assert.doesNotMatch(hi,/500|600|SECRET/);
  const bn=reportSpeech(v,v.briefing,'bn');assert.match(bn,/4টি চেক-ইন/);assert.match(bn,/1টি ওষুধ/);
  assert.equal(reportSpeech(v,r,'bn','p2'),'এই রিপোর্টটি পাওয়া যাচ্ছে না।');
  assert.equal(reportSpeech({...v,role:'pharma'},r,'hi','p1'),'यह रिपोर्ट उपलब्ध नहीं है।');
  assert.equal(reportSpeech({...v,role:'pharma'},v.briefing,'bn'),'ভাগ করা 1টি সহায়তার কেসে ফলো-আপ বাকি আছে।');
});
