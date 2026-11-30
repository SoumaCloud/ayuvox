import test from 'node:test';
import assert from 'node:assert/strict';
import {renderSpeech,speechConfigured} from '../server/speech.mjs';
import {geminiTranscription} from '../server/gemini.mjs';
const env={GEMINI_API_KEY:'test-gemini-key',AYUVOX_VOICE_PROVIDER:'gemini',AYUVOX_DEMO_OPENAI_SPEECH:'true'};
const signal=()=>new AbortController().signal;
const wav=new Uint8Array(48);wav.set(new TextEncoder().encode('RIFF'),0);wav.set(new TextEncoder().encode('WAVE'),8);
test('Gemini speech preserves all three transcripts, uses provider-specific auth and returns WAV',async t=>{
 assert.equal(speechConfigured(env,false),true);
 assert.equal(speechConfigured({GEMINI_API_KEY:'test'},false),false);
 const sent=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/interactions');
  assert.equal(options.headers['x-goog-api-key'],'test-gemini-key');
  const body=JSON.parse(options.body);sent.push(body);
  assert.equal(body.store,false);assert.equal(body.model,'gemini-3.8-flash-lite-tts');
  return Response.json({steps:[{type:'model_output',content:[{type:'audio',mime_type:'audio/wav',data:Buffer.from(wav).toString('base64')}]}]});
 });
 const texts={en:'Hello, Doctor.',hi:'नमस्ते सुनीता जी।',bn:'নমস্কার সুনীতা।'};
 for(const [language,text]of Object.entries(texts)){
  const r=await renderSpeech({language,text,consent:true},env,signal());
  assert.equal(r.headers.get('content-type'),'audio/wav');assert.equal(r.headers.get('cache-control'),'no-store');
  assert.equal(sent.at(-1).input[0].content[0].text,text);
 }
 await assert.rejects(()=>renderSpeech({text:'hello',language:'en'},env,signal()),/Allow/);
 assert.equal(sent.length,3);
});
test('Gemini transcription returns the original script and transmits no filename',async t=>{
 const texts=['Hello doctor','नमस्ते डॉक्टर','নমস্কার ডাক্তার'];let i=0;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  const body=JSON.parse(options.body);
  assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
  assert.equal(body.contents[0].parts[1].inlineData.mimeType,'audio/wav');assert.equal(body.contents[0].parts[1].inlineData.data,Buffer.from(wav).toString('base64'));
  assert.ok(!JSON.stringify(body).includes('patient-name.wav'));
  return Response.json({candidates:[{content:{parts:[{text:texts[i++]}]}}]});
 });
 for(const [index,language]of ['en','hi','bn'].entries()){
  const r=await geminiTranscription(new File([wav],'patient-name.wav',{type:'audio/wav'}),language,env,signal());
  assert.deepEqual(r,{text:texts[index],language});
 }
});
test('Gemini failure messages exclude provider diagnostics and credentials',async t=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({error:{message:'secret provider details'}},{status:429}));
 await assert.rejects(()=>renderSpeech({text:'Hello',language:'en',consent:true},env,signal()),/Gemini voice quota/);
});
test('Gemini malformed audio is rejected before browser playback',async t=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({steps:[{type:'model_output',content:[{type:'audio',mime_type:'audio/wav',data:btoa('bad audio')}]}]}));
 await assert.rejects(()=>renderSpeech({text:'Hello',language:'en',consent:true},env,signal()),/incomplete audio/);
});
