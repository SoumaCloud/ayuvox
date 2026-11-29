import test from 'node:test';
import assert from 'node:assert/strict';
import {speechConfigured,renderSpeech} from '../server/speech.mjs';

test('OpenAI output is gated and renders supplied multilingual text without generating advice',async t=>{
  assert.equal(speechConfigured({OPENAI_API_KEY:'test'},false),false);
  assert.equal(speechConfigured({OPENAI_API_KEY:'test',AYUVOX_DEMO_OPENAI_SPEECH:'true'},false),true);
  const texts={en:'Hello, Doctor Sanmay.',hi:'नमस्ते सुनीता जी।',bn:'নমস্কার সুনীতা।'};
  const sent=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(url,'https://api.openai.com/v1/audio/speech');
    assert.equal(init.headers.Authorization,'Bearer test');
    sent.push(JSON.parse(init.body));
    return new Response(new Uint8Array([73,68,51]),{headers:{'Content-Type':'audio/mpeg'}});
  });
  for(const [language,text]of Object.entries(texts)){
    const r=await renderSpeech({language,text,consent:true},{OPENAI_API_KEY:'test'},new AbortController().signal);
    assert.equal(r.headers.get('cache-control'),'no-store');
    assert.equal(r.headers.get('content-type'),'audio/mpeg');
    assert.equal(sent.at(-1).input,text);
  }
  for(const body of [{text:'hello',language:'en'},{text:'hello',language:'xx',consent:true},{text:'x'.repeat(3001),language:'en',consent:true}]){
    await assert.rejects(()=>renderSpeech(body,{},new AbortController().signal));
  }
  assert.equal(sent.length,3);
});

test('provider errors are presented without exposing response or credentials',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response('private provider diagnostic',{status:401}));
  await assert.rejects(()=>renderSpeech({language:'en',text:'Hello',consent:true},{OPENAI_API_KEY:'test'},new AbortController().signal),/Check the server configuration/);
});
