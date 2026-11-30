// Complete spoken conversations through the real HTTP handler, engine and SQLite demo store. All records are fictional.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {api} from '../server/api.mjs';
import {understand,interpret,mergeModel,planInstruction,digitize} from '../server/assistant.mjs';
import {compile} from '../core/protocol.mjs';

const origin='https://ayuvox.example';
async function clinic(){
  const d=new DatabaseSync(':memory:');
  d.exec(await readFile(new URL('../drizzle/0000_demo.sql',import.meta.url),'utf8'));
  const env={DB:{prepare(sql){const st=d.prepare(sql);return {bind(...v){return {first:()=>st.get(...v),run:()=>({meta:st.run(...v)})};}};}}};
  const call=async(path,body,cookie)=>{
    const res=await api(new Request(origin+'/api/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Origin:origin,...(cookie?{Cookie:cookie}:{})},body:body?JSON.stringify(body):undefined}),env);
    return {res,data:await res.json()};
  };
  const login=async(role,extra={},cookie)=>(await call('login',{role,...extra},cookie)).res.headers.get('set-cookie').split(';')[0];
  let n=0;
  const speaker=(cookie,language='en')=>async(text,extra={})=>{
    const {res,data}=await call('assistant',{text,language,requestId:'turn-'+(++n)+'-'+Date.now(),...extra},cookie);
    assert.equal(res.status,200,JSON.stringify(data));
    return data;
  };
  return {d,call,login,speaker};
}

test('doctor sets up a patient and monitoring plan by voice, corrects details, approves aloud; retry does not duplicate',async()=>{
  const {d,call,login,speaker}=await clinic();
  try{
    const doctor=await login('doctor'),say=speaker(doctor);
    let r=await say('There’s a new patient, Smira, forty-two. She has diabetes. Follow up every morning for a month, ask about her sugar and medicines, and keep her reports together.');
    assert.equal(r.status,'asking');
    assert.match(r.reply,/What time in the morning\?/);
    assert.deepEqual({name:r.task.fields.name,age:r.task.fields.age,condition:r.task.fields.condition,days:r.task.fields.days},{name:'Smira',age:42,condition:'diabetes',days:30});
    r=await say('nine');
    assert.equal(r.status,'confirming');
    assert.match(r.reply,/Smira, age 42, with diabetes/);
    assert.match(r.reply,/9:00 AM for 30 days/);
    r=await say('Actually, make that seven in the evening');
    assert.match(r.reply,/7:00 PM/);
    r=await say('Ask about sleep too');
    assert.match(r.reply,/blood sugar, taking medicines and sleep/);
    const before=(await call('workspace',null,doctor)).data.patients.length;
    const approval={text:'Yes, approve that',language:'en',requestId:'approve-smira-0001'};
    const done=await call('assistant',approval,doctor);
    assert.equal(done.data.status,'done');
    assert.equal(done.data.executed,true);
    assert.match(done.data.reply,/Smira is registered/);
    assert.match(done.data.reply,/starts when Smira grants monitoring consent/);
    const smira=done.data.view.patients.find(p=>p.name==='Smira');
    assert.deepEqual(done.data.navigate,{type:'patient',patientId:smira.id});
    const plan=done.data.view.protocols.find(p=>p.patientId===smira.id);
    assert.equal(plan.time,'19:00');assert.equal(plan.duration,30);
    assert.deepEqual(plan.questions.map(q=>q.topic).sort(),['adherence','glucose','sleep']);
    assert.ok(plan.clinicianApproval&&plan.status==='draft');
    // Network retry of the approval replays the receipt; nothing is created twice.
    const retry=await call('assistant',approval,doctor);
    assert.equal(retry.data.replayed,true);
    assert.equal(retry.data.view.patients.length,before+1);
    assert.match((await say('yes')).reply,/nothing waiting/);
    // The patient grants consent in their own workspace and the clinician-approved plan activates.
    const patient=await login('patient',{patientId:smira.id},doctor);
    const consent=await call('action',{type:'consent',patientId:smira.id,monitoring:true,sharing:false},patient);
    assert.equal(consent.data.protocols.find(p=>p.patientId===smira.id).status,'active');
  }finally{d.close()}
});

test('previously failed imperfect utterance keeps the setup intent and clarifies instead of guessing',async()=>{
  const {d,login,speaker}=await clinic();
  try{
    const say=speaker(await login('doctor'));
    let r=await say('a new patient is there make a dashboard schedule de call see has daites ask ques for that');
    assert.equal(r.status,'asking');
    assert.equal(r.task.kind,'enroll');
    assert.equal(r.task.fields.name,undefined,'must not invent the name "there"');
    assert.equal(r.task.fields.condition,undefined,'must not silently guess a diagnosis');
    assert.deepEqual(r.interpreted.uncertain,[{field:'condition',heard:'daites',guess:'diabetes'}]);
    assert.match(r.reply,/can’t place phone calls/);
    assert.match(r.reply,/name and age/);
    r=await say('Her name is Rekha Sharma, she is 55');
    assert.match(r.reply,/“daites”\. Did you mean diabetes\?/);
    r=await say('yes');
    assert.match(r.reply,/What time/);
    r=await say('9 am');
    assert.match(r.reply,/how many days/i);
    r=await say('two weeks');
    assert.equal(r.status,'confirming');
    assert.match(r.reply,/Rekha Sharma, age 55, with diabetes/);
    assert.match(r.reply,/9:00 AM for 14 days/);
    assert.doesNotMatch(r.reply,/phone calls/,'limitation is stated once');
    r=await say('yes');
    assert.equal(r.status,'done');
    assert.equal(r.view.patients.find(p=>p.name==='Rekha Sharma').condition,'diabetes');
  }finally{d.close()}
});

test('spoken report is drafted, re-targeted, approved and saved; the patient then hears it',async()=>{
  const {d,login,speaker}=await clinic();
  try{
    const doctor=await login('doctor'),say=speaker(doctor);
    let r=await say('Show the report for Ananya Sen');
    assert.equal(r.status,'navigated');
    assert.deepEqual(r.navigate,{type:'report',patientId:'p1'});
    assert.equal(r.task,null,'showing a report is not drafting one');
    r=await say('Make a report for Ravi Mehta. She reports better sleep and walked to the market.');
    assert.equal(r.status,'confirming');
    assert.match(r.reply,/Report for Ravi Mehta: “She reports better sleep and walked to the market\.”/);
    r=await say('No, I meant Ananya');
    assert.match(r.reply,/Report for Ananya Sen/);
    r=await say('add that her appetite is normal');
    assert.match(r.reply,/market\. her appetite is normal/);
    r=await say('yes, save it');
    assert.equal(r.status,'done');
    assert.match(r.reply,/Saved the reviewed report for Ananya Sen/);
    const note=r.view.clinicianNotes[0];
    assert.equal(note.patientId,'p1');
    assert.match(note.sourceText,/Make a report for Ravi Mehta/,'original transcript is kept separately');
    const patient=speaker(await login('patient',{patientId:'p1'},doctor));
    r=await patient('Play my doctor’s report');
    assert.equal(r.navigate.type,'doctorReport');
    assert.match(r.reply,/She reports better sleep and walked to the market\. her appetite is normal/);
  }finally{d.close()}
});

test('ambiguous time, pronouns, treatment requests and navigation in one conversation',async()=>{
  const {d,login,speaker}=await clinic();
  try{
    const say=speaker(await login('doctor'));
    let r=await say('Open Ravi Mehta’s readings');
    assert.equal(r.navigate.type,'labs');
    r=await say('Set up check-ins for her at 8 asking about sleep');
    assert.equal(r.task.fields.patientId,'p2','pronoun resolves to the patient in context');
    assert.match(r.reply,/8 in the morning or the evening\?/);
    r=await say('evening');
    assert.match(r.reply,/For Ravi Mehta: daily check-ins at 8:00 PM/);
    r=await say('show my patients');
    assert.equal(r.navigate.type,'patients');
    assert.equal(r.task.kind,'plan','navigation keeps the pending plan');
    r=await say('Double her metformin dose');
    assert.match(r.reply,/can’t change medicines or doses/);
    r=await say('cancel that');
    assert.equal(r.status,'cancelled');
  }finally{d.close()}
});

test('Hindi doctor setup and Bengali patient reading complete by voice',async()=>{
  const {d,login,speaker}=await clinic();
  try{
    const doctor=await login('doctor');
    const hindi=speaker(doctor,'hi');
    let r=await hindi('नया मरीज़, नाम सुनीता राय, उम्र 50, हर सुबह 8 बजे 14 दिन शुगर और दवा के बारे में पूछना');
    assert.equal(r.status,'confirming',r.reply);
    assert.equal(r.language,'hi');
    assert.match(r.reply,/सुनीता राय, उम्र 50/);
    assert.match(r.reply,/8:00 AM/);
    r=await hindi('हाँ');
    assert.equal(r.status,'done');
    assert.equal(r.view.protocols.find(p=>p.patientId===r.navigate.patientId).language,'hi');
    // English UI, Bengali speech: the reply follows the spoken language.
    const bengali=speaker(await login('patient',{patientId:'p1'},doctor),'en');
    r=await bengali('আমার সুগার 140');
    assert.equal(r.language,'bn');
    assert.match(r.reply,/140 mg\/dL না mmol\/L/);
    r=await bengali('mg/dL');
    assert.equal(r.status,'confirming');
    r=await bengali('হ্যাঁ');
    assert.equal(r.status,'done');
    assert.equal(r.view.measurements[0].value,140);
    assert.equal(r.view.measurements[0].verification,'patient-reported');
  }finally{d.close()}
});

test('patient asks the doctor for help and medicine-access staff record a case update by voice',async()=>{
  const {d,login,speaker}=await clinic();
  try{
    const doctor=await login('doctor');
    const patient=speaker(await login('patient',{patientId:'p1'},doctor));
    let r=await patient('I feel dizzy after lunch');
    assert.match(r.reply,/I’ll send your doctor: “I feel dizzy after lunch”/);
    r=await patient('send it');
    assert.equal(r.status,'done');
    assert.ok(r.view.supportRequests.some(q=>q.topic==='I feel dizzy after lunch'&&q.direction==='patient_to_doctor'));
    const pharma=speaker(await login('pharma',{},doctor));
    r=await pharma('show low stock');
    assert.equal(r.navigate.type,'lowStock');
    r=await pharma('Update the access case: pharmacy confirmed stock arrives Friday');
    assert.match(r.reply,/from assigned to acknowledged/);
    r=await pharma('yes');
    assert.equal(r.status,'done');
    assert.ok(r.view.concerns.some(c=>c.status==='acknowledged'&&c.history.at(-1).note==='pharmacy confirmed stock arrives Friday'));
  }finally{d.close()}
});

test('model output is accepted only when grounded in the transcript; provider failure is reported, not hidden',async()=>{
  const ctx={role:'doctor',roster:[{id:'p1',name:'Ananya Sen'}],task:null};
  const out=interpret('um the lady from yesterday, put her on the list',ctx);
  mergeModel(out,{intents:['enroll'],answer:'none',name:'Priya',sources:[{field:'name',words:'Priya'}],uncertain:[]},ctx);
  assert.equal(out.fields.name,undefined);
  assert.deepEqual(out.uncertain[0],{field:'name',heard:'Priya',guess:'Priya'});
  const failed=await understand('hmm whatever',ctx,{model:async()=>{throw Object.assign(new Error('Gemini voice is unavailable.'),{status:503});}});
  assert.equal(failed.providerError,'Gemini voice is unavailable.');
  const grounded=await understand('hmm the lady called Priya',ctx,{model:async()=>({intents:['enroll'],answer:'none',name:'Priya',sources:[{field:'name',words:'Priya'}],uncertain:[]})});
  assert.equal(grounded.interpreter,'rules','rules already found the name; no model call needed');
});

test('voice plan instructions always compile cleanly and number words normalize',()=>{
  for(const topics of [['glucose','adherence'],['sleep','pain','safety','affordability','mobility','appetite','recovery']])
    for(const language of ['en','hi','bn'])
      for(const time of ['00:00','09:30','12:00','19:00'])
        assert.deepEqual(compile(planInstruction({topics,days:30,time,language})).missing,[],planInstruction({topics,days:30,time,language}));
  assert.equal(digitize('forty-two and a hundred and forty'),'42 and 140');
});

test('a new-patient name the model labels as patientName is used once grounded in the transcript',()=>{
  const ctx={role:'doctor',roster:[{id:'p1',name:'Ananya Sen'}],task:null};
  const out=interpret('uh can you put the lady Kavya in the system',ctx);
  mergeModel(out,{intents:['enroll'],answer:'none',patientName:'Kavya',sources:[{field:'patientName',words:'Kavya'}],uncertain:[]},ctx);
  assert.equal(out.fields.name,'Kavya');
});

test('demo script: spoken setup for Sunita, then her weekly report by full name, then a medicine-access update',async()=>{
  const {d,login,speaker}=await clinic();
  try{
    const doctor=await login('doctor'),say=speaker(doctor);
    let r=await say('Add a patient named Sunita. She has diabetes. Prepare daily check-ins about her blood sugar and medicines for thirty days.');
    assert.equal(r.reply,'How old is Sunita?');
    r=await say('Fifty-four.');
    assert.equal(r.reply,'What time should the daily check-in be?');
    r=await say('Six in the evening, in Hindi.');
    assert.match(r.reply,/Sunita, age 54, with diabetes.*6:00 PM for 30 days in Hindi, asking about blood sugar and taking medicines\. Shall I save and approve this\?/);
    r=await say('Yes, approve that.');
    assert.equal(r.status,'done');
    r=await say('Show Sunita Devi’s weekly report.');
    assert.deepEqual(r.navigate,{type:'report',patientId:'p4'},'the longer full name wins over the new patient "Sunita"');
    const pharma=speaker(await login('pharma',{},doctor));
    r=await pharma('Update the access case: inventory checked, eight packs of Sample medicine D are available.');
    assert.match(r.reply,/from assigned to acknowledged/);
  }finally{d.close()}
});

test('a refusal that starts like a yes ("जी नहीं") never approves, and ungrounded model values are rejected',async()=>{
  const {d,login,speaker}=await clinic();
  try{
    const say=speaker(await login('doctor'));
    await say('Make a report for Ananya Sen. She reports better sleep.');
    for(const refusal of ['जी नहीं','Yes, no wait'])assert.notEqual((await say(refusal)).status,'done',refusal);
    assert.equal((await say('yes')).status,'done');
  }finally{d.close()}
  const ctx={role:'doctor',roster:[{id:'p1',name:'Ananya Sen'}],task:null};
  const out=interpret('please add the new lady',ctx);
  mergeModel(out,{intents:['enroll'],answer:'none',name:'Priya',age:24,sources:[{field:'name',words:'the'},{field:'age',words:'new'}],uncertain:[]},ctx);
  assert.deepEqual(out.fields,{});
  assert.equal(out.uncertain[0].guess,'Priya');
});
