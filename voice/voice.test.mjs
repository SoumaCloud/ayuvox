import {test} from 'node:test';
import assert from 'node:assert/strict';
import {questions} from '../core/protocol.mjs';
import {speak, listen, stopVoice, finishListening, questionFor, voiceCapabilities} from './browser.mjs';
import {createTranscriptionSession} from './provider.mjs';

function property(t, object, key, value) {
  const descriptor = Object.getOwnPropertyDescriptor(object,key);
  Object.defineProperty(object,key,{value,configurable:true});
  t.after(() => descriptor ? Object.defineProperty(object,key,descriptor) : delete object[key]);
}
function recog(t) {
  let current;
  class Recognition {
    constructor(){ current = this; }
    start(){ this.onstart?.(); }
    stop(){ this.stopped = true; }
    abort(){ this.aborted = true; }
  }
  property(t,globalThis,'webkitSpeechRecognition',Recognition);
  return () => current;
}
function speech(t, voices) {
  const utterances = [];
  const synth = {getVoices:()=>voices,cancel(){},speak(u){utterances.push(u);}};
  property(t,globalThis,'speechSynthesis',synth);
  property(t,globalThis,'SpeechSynthesisUtterance',class { constructor(text){this.text=text;} });
  return utterances;
}

test('every canonical question has two localized equivalents; custom prompts remain clinician-authored', () => {
  for (const [topic,text] of Object.entries(questions)) {
    assert.equal(questionFor(topic,'en-IN'),text);
    assert.match(questionFor(topic,'hi'),/\p{Script=Devanagari}/u);
    assert.match(questionFor(topic,'bn-IN'),/\p{Script=Bengali}/u);
  }
  assert.equal(questionFor('custom','bn'),null);
  assert.throws(()=>questionFor('pain','fr'), /Choose English/);
});

test('browser input surfaces interim Bengali and returns only a final answer', async t => {
  const current = recog(t);
  let interim, ready = false;
  const result = listen('bn', {onInterim:text=>interim=text, onReady:()=>ready=true});
  assert.ok(ready);
  const rec = current();
  assert.equal(rec.lang,'bn-IN');
  rec.onresult({results:[{isFinal:false,0:{transcript:'আমার'}}]});
  assert.equal(interim,'আমার');
  finishListening();
  assert.ok(rec.stopped);
  rec.onresult({results:[{isFinal:true,0:{transcript:'আমার ঘুম ভালো হয়েছে।'}}]});
  assert.equal(await result,'আমার ঘুম ভালো হয়েছে।');
  assert.ok(rec.aborted);
});

test('permission denial, lack of speech, and user interruption never produce answers', async t => {
  const current = recog(t);
  const denied = listen('hi'); current().onerror({error:'not-allowed'});
  await assert.rejects(denied,/denied/);
  const silence = listen('hi'); current().onend();
  await assert.rejects(silence,/No final transcript/);
  const stopped = listen('en'); stopVoice();
  await assert.rejects(stopped,{name:'AbortError'});
  assert.ok(current().aborted);
});

test('playback chooses a matching installed voice; missing Bengali fails visibly', async t => {
  const hiVoice = {name:'test',lang:'hi-IN',localService:true};
  const queue = speech(t,[hiVoice]);
  assert.ok(voiceCapabilities('hi').voiceReady);
  assert.equal(voiceCapabilities('bn').voiceReady,false);
  await assert.rejects(speak('বাংলা','bn'),/No Bengali voice/);
  const playing = speak('कैसी नींद आई?', 'hi-IN');
  assert.equal(queue.length,1);
  assert.equal(queue[0].voice,hiVoice);
  queue[0].onend();
  await playing;
});

test('starting a new recording cancels a spoken briefing', async t => {
  speech(t,[{lang:'en-GB'}]);
  const current = recog(t);
  const briefing = speak('One weekly briefing.', 'en');
  const input = listen('en'); current().onend();
  await assert.rejects(briefing,{name:'AbortError'});
  await assert.rejects(input,/No final/);
});

test('server mints transcription-only credentials and returns only the ephemeral token', async t => {
  const old = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'test-fixture';
  t.after(()=> {if(old === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY=old;});
  let request;
  property(t,globalThis,'fetch',async (url, options)=>{
    assert.equal(url,'https://api.openai.com/v1/realtime/client_secrets');
    request = JSON.parse(options.body);
    return Response.json({value:'ephemeral-fixture',expires_at:100,session:{sensitive:'unused'}});
  });
  await assert.rejects(createTranscriptionSession('fr'),/Choose English/);
  const token = await createTranscriptionSession('hi');
  assert.deepEqual(token,{value:'ephemeral-fixture',expires_at:100});
  assert.equal(request.session.type,'transcription');
  assert.equal(request.expires_after.seconds,30);
  assert.deepEqual(request.session.audio.input.transcription.languages,['hi']);
  assert.equal(request.session.audio.input.turn_detection,null);
});

test('cancel while waiting for microphone permission releases even a late stream', async t => {
  property(t,globalThis,'isSecureContext',true);
  property(t,globalThis,'RTCPeerConnection',class {});
  let grant, stopped = false;
  property(t,globalThis.navigator,'mediaDevices',{getUserMedia:()=>new Promise(resolve=>grant=resolve)});
  const turn = listen('en',{provider:'realtime'});
  stopVoice();
  await assert.rejects(turn,{name:'AbortError'});
  grant({getTracks:()=>[{stop(){stopped=true;}}]});
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(stopped);
});

test('realtime transport commits one answer, includes interim feedback and stops mic on completion', async t => {
  property(t,globalThis,'isSecureContext',true);
  let chan, micStopped=false, connectionClosed=false;
  const track = {enabled:true,stop(){micStopped=true;}};
  property(t,globalThis.navigator,'mediaDevices',{getUserMedia:async()=>({getTracks:()=>[track],getAudioTracks:()=>[track]})});
  class FakePeer {
    addTrack(){}
    createDataChannel(){ return chan={close(){},sent:[],send(msg){this.sent.push(JSON.parse(msg));}}; }
    async createOffer(){return {sdp:'offer'};}
    async setLocalDescription(){}
    async setRemoteDescription(){chan.onopen();}
    close(){connectionClosed=true;}
  }
  property(t,globalThis,'RTCPeerConnection',FakePeer);
  property(t,globalThis,'fetch',async url=> url==='/api/voice/session' ? Response.json({value:'temp'}) : new Response('answer'));
  let ready, interim;
  const open = new Promise(resolve=>ready=resolve);
  const turn = listen('bn',{provider:'realtime',onReady:ready,onInterim:text=>interim=text});
  await open;
  assert.equal(track.enabled,true);
  const send = (type,fields) => chan.onmessage({data:JSON.stringify({type,...fields})});
  send('conversation.item.input_audio_transcription.delta',{delta:'ওষুধ'});
  assert.equal(interim,'ওষুধ');
  finishListening(); finishListening();
  assert.deepEqual(chan.sent,[{type:'input_audio_buffer.commit'}]);
  assert.equal(track.enabled,false); assert.ok(micStopped);
  send('conversation.item.input_audio_transcription.completed',{transcript:'ওষুধ পাওয়া যায়নি'});
  assert.equal(await turn,'ওষুধ পাওয়া যায়নি');
  assert.ok(connectionClosed);
});
