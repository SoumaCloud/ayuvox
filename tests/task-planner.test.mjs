import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {api} from '../server/api.mjs';
import {interpretCareTask,taskPlannerConfigured} from '../server/task-planner.mjs';

const abort=new AbortController().signal;
const doctor={role:'doctor',synthetic:true,patients:[{id:'p1',name:'Ananya Sen',condition:'private detail'},{id:'p4',name:'Sunita Devi'}]};
const openai={AYUVOX_ASSISTANT_PROVIDER:'openai',OPENAI_API_KEY:'local-test-key'};
const gemini={GEMINI_API_KEY:'local-test-key'};
const proposal=(type,target='none',extra={})=>({type,target,reason:'action',patientId:'',patientName:'',...extra});
function mockProvider(t,reply,env=openai){
  return t.mock.method(globalThis,'fetch',async(url,{body})=>{
    const data=JSON.parse(body);
    const g=env===gemini,payload=JSON.parse(g?data.contents[0].parts[0].text:data.messages[1].content);
    assert.equal(url,g?'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent':'https://api.openai.com/v1/chat/completions');
    const response=typeof reply==='function'?reply(payload,data):reply;
    return g?Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(response)}]}}]}):
      Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(response)}}]});
  });
}
test('OpenAI suggests a note for an explicitly named authorized patient and preserves Wispr dictation',async t=>{
  const text='Make a report on Ms Sunita Devi: she said she slept well.';
  mockProvider(t,(payload,data)=>{
    assert.equal(data.store,false);assert.equal(data.response_format.json_schema.strict,true);
    assert.equal(data.response_format.json_schema.schema.additionalProperties,false);
    assert.equal(payload.role,'doctor');
    assert.deepEqual(payload.roster,[{id:'p1',name:'Ananya Sen'},{id:'p4',name:'Sunita Devi'}]);
    assert.equal(payload.dictation,text);
    return proposal('draftNote','named',{patientId:'p4',patientName:'Sunita Devi'});
  });
  const body={text,language:'en',role:'pharma',patients:[{id:'stranger'}]};
  assert.deepEqual(await interpretCareTask(body,doctor,openai,abort),{type:'draftNote',patientId:'p4',text,language:'en'});
});
test('missing Ms Sudhir never opens the selected record and a mismatched surname requires clarification',async t=>{
  mockProvider(t,payload=>proposal('draftNote','named',{patientId:'p4',patientName:payload.dictation.includes('Rao')?'Sunita':'Sunita Devi'}));
  for(const text of ['Make a report on Ms Sudhir','Draft report for Sunita Rao','Draft report for Sunita Devi and Ananya Sen']){
    const r=await interpretCareTask({text,language:'en',patientId:'p4'},doctor,openai,abort);
    assert.equal(r.type,'clarify');assert.equal(r.patientId,undefined);
  }
});
test('clarification history supplies original user text for the review draft; enrollment is a distinct task',async t=>{
  mockProvider(t,payload=>{
    assert.equal(payload.history.length,1);
    return payload.dictation==='New patient'?proposal('enroll'):proposal('draftNote','named',{patientId:'p4',patientName:'Sunita Devi'});
  },gemini);
  const history=[{text:'Make a report on Ms Sudhir',question:'Which patient?'}];
  const added=await interpretCareTask({text:'New patient',language:'en',history},doctor,gemini,abort);
  assert.equal(added.type,'enroll');assert.equal(added.text,'Make a report on Ms Sudhir\nNew patient');
  const note=await interpretCareTask({text:'Sunita Devi',language:'en',history:[{text:'Make a note: slept well.',question:'Which patient?'}]},doctor,gemini,abort);
  assert.equal(note.type,'draftNote');assert.equal(note.text,'Make a note: slept well.\nSunita Devi');assert.equal(note.patientId,'p4');
  await assert.rejects(interpretCareTask({text:'Yes',language:'en',history:Array(5).fill(history[0])},doctor,gemini,abort),/four/);
});
test('role, target and provider output validation cannot be bypassed by generated commands',async t=>{
  const stub=mockProvider(t,proposal('draftLab','self'));
  const body={text:'Record a glucose value',language:'en'};
  assert.equal((await interpretCareTask(body,{role:'pharma',synthetic:true,patients:[]},openai,abort)).type,'clarify');
  assert.equal((await interpretCareTask({...body,patientId:'foreign'},{role:'patient',synthetic:true,patients:[doctor.patients[0]]},openai,abort)).type,'clarify');
  assert.equal(stub.mock.callCount(),1);
  assert.equal((await interpretCareTask(body,{role:'patient',synthetic:true,patients:[doctor.patients[0]]},openai,abort)).patientId,'p1');
  assert.equal((await interpretCareTask({...body,text:'Prescribe a new medicine for this patient'},doctor,openai,abort)).type,'clarify');
});
test('exhausted OpenAI credits return 402 with no automatic Gemini fallback',async t=>{
  assert.equal(taskPlannerConfigured({...gemini,AYUVOX_ASSISTANT_PROVIDER:'openai'},true),false);
  const f=t.mock.method(globalThis,'fetch',async url=>{assert.match(url,/openai.com/);return Response.json({error:{code:'credit_balance_exhausted'}},{status:429});});
  await assert.rejects(interpretCareTask({text:'Open my patients',language:'en'},doctor,{...openai,...gemini},abort),e=>e.status===402 && /credits/.test(e.message));
  assert.equal(f.mock.callCount(),1);
});
test('endpoint authenticates, scopes model context to a real patient session and leaves persistent data unchanged',async t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(await readFile(new URL('../drizzle/0000_demo.sql',import.meta.url),'utf8'));
  const env={...openai,AYUVOX_DEMO_TASK_PLANNER:'true',DB:{prepare(sql){const stmt=db.prepare(sql);return {bind(...a){return {first:()=>stmt.get(...a),run:()=>({meta:stmt.run(...a)})};}};}}};
  let cookie='';
  const post=(path,body)=>api(new Request('https://ayuvox.example/api/'+path,{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
  assert.equal((await post('voice/interpret',{text:'Test',language:'en'})).status,401);
  const login=await post('login',{role:'patient',demoPersona:'sunita'});cookie=login.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await login.json()).taskPlanner,true);
  mockProvider(t,payload=>{
    assert.equal(payload.role,'patient');assert.deepEqual(payload.roster,[{id:'p4',name:'Sunita Devi'}]);
    return proposal('askDoctor','self');
  });
  const before=db.prepare('select revision,state from demo_workspaces').get();
  const res=await post('voice/interpret',{text:'मुझे अपने डॉक्टर से बात करनी है',language:'hi',role:'doctor',patients:[{id:'invented'}]});
  assert.equal(res.status,200);assert.equal((await res.json()).type,'askDoctor');
  assert.deepEqual(db.prepare('select revision,state from demo_workspaces').get(),before);
  delete env.AYUVOX_DEMO_TASK_PLANNER;
  assert.equal((await post('voice/interpret',{text:'Help',language:'en'})).status,503);
});

test('a report creation request cannot be mistaken for reading an old report',async t=>{
 mockProvider(t,proposal('report','named',{patientId:'p1',patientName:'Ananya Sen'}));
 const text='Prepare a report for Ananya Sen. She reports better sleep.';
 const result=await interpretCareTask({text,language:'en'},doctor,openai,abort);
 assert.equal(result.type,'draftNote');assert.equal(result.text,text);assert.equal(result.patientId,'p1');
});
