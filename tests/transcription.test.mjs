import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {api} from '../server/api.mjs';

const origin='https://clinic.example',at=path=>origin+'/api/'+path;
async function setup(t) {
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(await readFile(new URL('../drizzle/0000_demo.sql',import.meta.url),'utf8'));
  const env={OPENAI_API_KEY:'test-config-only',AYUVOX_DEMO_HOSTED_STT:'true',DB:{prepare(sql){const stmt=db.prepare(sql);return {bind(...v){return {first:()=>stmt.get(...v),run:()=>({meta:stmt.run(...v)})};}};}}};
  let cookie='';
  async function post(path,body){
    return api(new Request(at(path),{method:'POST',headers:{cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
  }
  async function role(who){
    const login=await post('login',{role:who});
    assert.equal(login.status,200);
    cookie=login.headers.get('Set-Cookie').split(';')[0];return login.json();
  }
  function upload(lang='hi',consent='true',blob=new Blob([new Uint8Array([1,2,3])],{type:'audio/webm'}),from=origin){
    const form=new FormData();
    form.set('language',lang);form.set('consent',consent);form.set('audio',blob,'private-person-name.webm');
    return api(new Request(at('voice/transcribe'),{method:'POST',body:form,headers:{cookie,Origin:from}}),env);
  }
  return {env,post,role,upload};
}

test('transcription accepts explicitly consented clips for three roles; forwards only audio, model and language',async t=>{
  const f=await setup(t);const languages=['en','hi','bn'];const outputs=['Open my patients','मेरा नाम सुनीता है','আমার ওষুধ এসেছে'];
  const sent=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(url,'https://api.openai.com/v1/audio/transcriptions');
    assert.equal(init.headers.Authorization,'Bearer test-config-only');
    assert.deepEqual([...init.body.keys()].sort(),['file','languages[]','model']);
    assert.equal(init.body.get('file').name,'dictation.webm');
    assert.equal(init.body.get('model'),'gpt-transcribe');
    const language=init.body.get('languages[]');sent.push(language);
    return Response.json({text:outputs[languages.indexOf(language)]});
  });
  assert.equal((await f.upload()).status,401);
  for(const [i,role] of ['doctor','patient','pharma'].entries()){
    const session=await f.role(role);assert.equal(session.voiceHosted,true);
    const r=await f.upload(languages[i]);assert.equal(r.status,200);
    assert.deepEqual(await r.json(),{text:outputs[i],language:languages[i]});
  }
  assert.deepEqual(sent,languages);
});

test('missing consent, oversized/unsupported audio, origin, disabled demo and patient revocation block provider calls',async t=>{
  const f=await setup(t);await f.role('patient');
  const blocked=t.mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected provider call');});
  assert.equal((await f.upload('hi','false')).status,403);
  assert.equal((await f.upload('gibberish')).status,400);
  assert.equal((await f.upload('hi','true',new Blob(['x'],{type:'text/html'}))).status,415);
  assert.equal((await f.upload('hi','true',new Blob([new Uint8Array(4*1024*1024+1)],{type:'audio/webm'}))).status,413);
  assert.equal((await f.upload('hi','true',undefined,'https://other.example')).status,403);
  delete f.env.AYUVOX_DEMO_HOSTED_STT;
  assert.equal((await f.upload()).status,503);
  f.env.AYUVOX_DEMO_HOSTED_STT='true';
  assert.equal((await f.post('action',{type:'consent',patientId:'p1',monitoring:false,sharing:false})).status,200);
  assert.equal((await f.upload()).status,403);
  assert.equal(blocked.mock.callCount(),0);
});

test('transcription provider failure is sanitized and tenant-user quota bounds repeated requests',async t=>{
  const f=await setup(t);await f.role('doctor');
  const provider=t.mock.method(globalThis,'fetch',async()=>Response.json({error:'Sensitive provider detail'}, {status:500}));
  const error=await f.upload('en');assert.equal(error.status,503);assert.ok(!(await error.text()).includes('Sensitive'));
  for(let i=1;i<10;i++)assert.equal((await f.upload('en')).status,503);
  assert.equal((await f.upload('en')).status,429);assert.equal(provider.mock.callCount(),10);
});
