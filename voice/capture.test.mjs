import {test,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {listen,stopVoice,finishListening,voiceCapabilities} from './browser.mjs';
const bindings=['MediaRecorder','navigator','fetch','isSecureContext','AudioContext','setInterval','clearInterval'];
const originals=new Map(bindings.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
afterEach(()=>{stopVoice();for(const [k,desc] of originals){if(desc)Object.defineProperty(globalThis,k,desc);else delete globalThis[k]}});
const set=(key,value)=>Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fakeDevice({mime='audio/mp4',defer=false,bytes=5,response={text:'কাল্পনিক উত্তর',language:'bn'}}={}){
 const calls=[],track={stopped:false,stop(){this.stopped=true}};
 const stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
 let grant,opens=0,instance;
 class Recorder{
  static isTypeSupported(type){return type===mime}
  constructor(_stream,settings){assert.equal(settings.mimeType,mime);this.state='inactive';instance=this}
  start(){this.state='recording'}
  stop(){this.state='inactive';queueMicrotask(()=>{this.ondataavailable?.({data:new Blob([new Uint8Array(bytes)])});this.onstop?.()})}
 }
 set('isSecureContext',true);set('MediaRecorder',Recorder);
 set('navigator',{mediaDevices:{getUserMedia(){opens++;return defer?new Promise(r=>grant=()=>r(stream)):Promise.resolve(stream)}}});
 set('fetch',async (url,opts)=>{calls.push({url,opts});return Response.json(response)});
 return {calls,track,grant:()=>grant(),opened:()=>opens,recorder:()=>instance};
}
for(const [device,mime,extension] of [['mobile Safari','audio/mp4','m4a'],['mobile Chromium','audio/webm;codecs=opus','webm']]){
 test(device+' codec submits a single reviewed recording to same-origin transcription',async()=>{
  const d=fakeDevice({mime});let ready=false,processing=false;
  const turn=listen('bn',{provider:'hosted',consent:true,onReady:()=>ready=true,onProcessing:()=>processing=true});
  await tick();assert.equal(ready,true);assert.equal(d.calls.length,0);
  finishListening();finishListening();assert.equal(await turn,'কাল্পনিক উত্তর');
  assert.equal(processing,true);assert.equal(d.track.stopped,true);assert.equal(d.calls.length,1);
  const {opts,url}=d.calls[0];assert.equal(url,'/api/voice/transcribe');
  assert.equal(opts.body.get('audio').name,'answer.'+extension);assert.equal(opts.body.get('audio').size,5);
  assert.equal(opts.body.get('language'),'bn');assert.equal(opts.body.get('consent'),'true');
 });
}
test('consent and device support are required before microphone access',async()=>{
 const d=fakeDevice();await assert.rejects(listen('en',{provider:'hosted'}),/Confirm/);assert.equal(d.opened(),0);
 set('isSecureContext',false);assert.equal(voiceCapabilities().hosted,false);
 await assert.rejects(listen('en',{provider:'hosted',consent:true}),/cannot record/);assert.equal(d.opened(),0);
});
test('leaving during permission prompt releases a late stream without uploading',async()=>{
 const d=fakeDevice({defer:true});const turn=listen('bn',{provider:'hosted',consent:true});stopVoice();
 await assert.rejects(turn,{name:'AbortError'});d.grant();await tick();assert.equal(d.track.stopped,true);assert.equal(d.calls.length,0);
});
test('oversized recording is discarded without upload',async()=>{
 const d=fakeDevice({bytes:4*1024*1024+1});const turn=listen('bn',{provider:'hosted',consent:true});
 await tick();finishListening();await assert.rejects(turn,/too large/);assert.equal(d.track.stopped,true);assert.equal(d.calls.length,0);
});
test('an upload failure never restarts recording or submits text',async()=>{
 const d=fakeDevice({response:{language:'bn',text:''}});const turn=listen('bn',{provider:'hosted',consent:true});
 await tick();finishListening();await assert.rejects(turn,/No usable transcript/);assert.equal(d.calls.length,1);assert.equal(d.opened(),1);
});

test('a spoken turn finishes after silence, never before speech, and releases audio analysis',async t=>{
 const d=fakeDevice({response:{text:'Show patients',language:'en'}});let meter,now=0,amplitude=128,closed=false,disconnected=false;
 t.mock.method(Date,'now',()=>now);
 set('setInterval',fn=>{meter=fn;return 42});set('clearInterval',()=>{});
 set('AudioContext',class{constructor(){this.state='running'}resume(){return Promise.resolve()}close(){closed=true;return Promise.resolve()}createMediaStreamSource(){return {connect(){},disconnect(){disconnected=true}}}createAnalyser(){return {fftSize:2048,getByteTimeDomainData(data){data.fill(amplitude)}}}});
 const turn=listen('en',{provider:'hosted',consent:true});await tick();
 now=5000;meter();assert.equal(d.calls.length,0,'silence did not submit');
 amplitude=140;for(let i=0;i<4;i++){now+=100;meter()}
 amplitude=128;now+=1000;meter();assert.equal(d.calls.length,0,'short pause did not submit');
 now+=1000;meter();assert.equal(await turn,'Show patients');
 assert.equal(d.calls.length,1);assert.equal(d.track.stopped,true);assert.equal(closed,true);assert.equal(disconnected,true);
});
