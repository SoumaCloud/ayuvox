import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveTalk} from '../app/talk.mjs';

const patients = [
  {id:'p1',name:'Ananya Sen'}, {id:'p2',name:'Ravi Mehta'}, {id:'p3',name:'Mira Das'}
];
const doctor = {role:'doctor',patientId:'p2',patients,language:'en'};
const patient = {role:'patient',patientId:'p1',patients:[patients[0]],language:'bn-IN'};
const pharma = {role:'pharma',patients:[],language:'hi'};

test('doctor navigation resolves named reports, directory, shared views and portfolio',()=>{
  for (const [text,type,id] of [
    ['Open Ananya Sen','patient','p1'],['Open patient p3','patient','p3'],
    ['Show my patients','patients'],['View care plans','plans'],['Open weekly reports','reports'],
    ["Open Mira’s weekly report",'report','p3'],['Open this patient’s report','report','p2'],
    ['Play Ananya Sen’s weekly report','read','p1'],['Read my portfolio briefing','read'],
    ['Show my follow-ups','followups'],['Show concerns for Ravi','followups','p2'],
    ['Tell me about this patient’s follow-ups','followups','p2'],
    ['Go home','home'],['Show the demo guide','help'],['Switch roles','account']
  ]) {
    const intent=resolveTalk(text,doctor);
    assert.equal(intent.type,type,text);
    assert.equal(intent.patientId,id,text);
    assert.equal(intent.text,text);
  }
});

test('dictated changes preserve original instruction and require a separate review step',()=>{
  const text='Create a monitoring plan for Ananya Sen. Ask about pain and sleep daily at 6 pm in Bengali. Give me a weekly report.';
  assert.deepEqual(resolveTalk(text,doctor),{type:'plan',text,patientId:'p1',language:'en'});
  assert.equal(resolveTalk('Pause monitoring for Ravi Mehta',doctor).type,'plan');
  assert.equal(resolveTalk('Assign this medication case to support',doctor).type,'command');
  assert.equal(resolveTalk('Resolve my case',pharma).type,'cases');
  assert.equal(resolveTalk('Revoke sharing now',patient).type,'sharing');
  assert.equal(resolveTalk('Approve this follow-up',patient).type,'followups');
});

test('uncertain, conflicting or unauthorized patient targets never default to the current record',()=>{
  for(const text of ["Open Leila's weekly report",'Create a plan for Pooja','Open report for patient 104','Create a care plan for Pooja and contact Ravi','Compare Ananya Sen and Ravi Mehta','Start a care plan for Mira Chatterjee','Open a portfolio report for Mira Das']){
    assert.throws(()=>resolveTalk(text,doctor), /patient|portfolio/i,text);
  }
  const shared={...doctor,patients:[...patients,{id:'p4',name:'Mira Ghosh'},{id:'p5',name:'Anil Sen'}]};
  assert.throws(()=>resolveTalk('Open Mira',shared),/full patient name/);
  assert.equal(resolveTalk('Open Ananya Sen',shared).patientId,'p1');
  assert.throws(()=>resolveTalk('Open the patient directory',pharma));
  assert.throws(()=>resolveTalk('Open Ravi Mehta',patient));
  assert.throws(()=>resolveTalk("Open Ravi's report",patient), /your own care record/);
  assert.throws(()=>resolveTalk('some gibberish',doctor));
  assert.throws(()=>resolveTalk('Open the weekly report',{...doctor,role:'guest'}));
});

test('patient and programme navigation supports English, Hindi and Bengali',()=>{
  for(const [ctx,text,type] of [
    [patient,'Start my check-in','checkin'],[patient,'আমার চেক ইন শুরু করুন','checkin'],
    [patient,'আমার ফলো আপ দেখান','followups'],[patient,'मेरी सहमति दिखाएं','sharing'],
    [patient,'রিপোর্ট পড়ে শোনান','read'],[patient,'Read my weekly report','read'],
    [patient,'Open my care plan','plans'],[pharma,'Show assigned cases','cases'],
    [pharma,'Show programme briefing','report'],[pharma,'Read my briefing','read'],
    [pharma,'আমার কেস দেখান','cases'],[pharma,'मेरा खाता खोलें','account'],
    [doctor,'मेरे मरीजों को दिखाएं','patients'],[doctor,'রোগীদের দেখান','patients'],
    [doctor,'অনন্যা সেনের রিপোর্ট খুলুন','report'],[doctor,'रवि मेहता की रिपोर्ट','report']
  ]) {
    const intent=resolveTalk(text,ctx);
    assert.equal(intent.type,type,text);
    if (ctx===patient) assert.equal(intent.language,'bn');
  }
  assert.equal(resolveTalk('অনন্যা সেনের রিপোর্ট খুলুন',doctor).patientId,'p1');
  assert.equal(resolveTalk('रवि मेहता की रिपोर्ट',doctor).patientId,'p2');
});

test('missing and oversized commands stay in the sheet',()=>{
  assert.throws(()=>resolveTalk('  ',doctor),/1 to 4,000/);
  assert.throws(()=>resolveTalk('a'.repeat(4001),doctor),/1 to 4,000/);
});
