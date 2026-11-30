import {test} from 'node:test';
import assert from 'node:assert/strict';
import {configureVoiceOutput,speak,stopVoice,voiceCapabilities} from './browser.mjs';
import {chunkSpeechText} from './output.mjs';
const tick=()=>new Promise(done=>setImmediate(done));
class Element extends EventTarget {
 constructor(tag){super();this.tag=tag;this.dataset={};this.children=[]}
 setAttribute(){} showModal(){this.open=true}
 append(...children){for(const c of children){this.children.push(c);c.parent=this}}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this)}
 click(){this.dispatchEvent(new Event('click'))}
 find(predicate){if(predicate(this))return this;for(const child of this.children){const item=child.find(predicate);if(item)return item}}
}
function mocks(t,{block=false,pending=false,body='audio/mpeg'}={}){
 const doc={body:new Element('body'),createElement:t=>new Element(t)},sent=[],players=[],urls=[],revoked=[];
 class Player{
  constructor(){this.started=0;this.paused=0;players.push(this)}
  play(){this.started++;if(block&&this.started===1)return Promise.reject(new DOMException('Needs tap','NotAllowedError'));return Promise.resolve()}
  removeAttribute(){this.src=''}pause(){this.paused++}load(){}
 }
 t.mock.method(URL,'createObjectURL',()=>{const id='blob:test-'+urls.length;urls.push(id);return id});
 t.mock.method(URL,'revokeObjectURL',url=>revoked.push(url));
 for(const [key,val] of Object.entries({document:doc,Audio:Player,fetch:async(u,o)=>{
   assert.equal(u,'/api/voice/speak');assert.equal(o.credentials,'same-origin');
   sent.push({body:JSON.parse(o.body),signal:o.signal});if(pending)return new Promise((_,reject)=>o.signal.addEventListener('abort',()=>reject(new DOMException('Cancelled','AbortError')),{once:true}));
   return new Response('audio bytes',{headers:{'Content-Type':body}});
  }})){
  const prior=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{value:val,configurable:true,writable:true});
  t.after(()=>{if(prior)Object.defineProperty(globalThis,key,prior);else delete globalThis[key]});
 }
 return {sent,players,revoked,urls,choose(key){const b=doc.body.find(x=>x.dataset.output===key);assert.ok(b,'missing '+key+' button');b.click()},doc};
}
test('configured scope asks first, uploads only after consent, and reuses consent in this tab',async t=>{
 const {choose,sent,players,revoked,urls,doc}=mocks(t);configureVoiceOutput({enabled:true,scope:'output-1'});
 const first=speak('নমস্কার','bn');assert.equal(sent.length,0);
 assert.ok(doc.body.find(e=>e.textContent?.includes('OpenAI')));choose('allow');await tick();
 assert.deepEqual(sent[0].body,{text:'নমস্কার',language:'bn',consent:true});assert.equal(players[0].started,1);
 players[0].onended();await first;assert.deepEqual(revoked,urls);
 const second=speak('नमस्ते','hi');await tick();assert.equal(doc.body.children.length,0);
 assert.equal(sent[1].body.language,'hi');players[1].onended();await second;
 configureVoiceOutput({enabled:true,scope:'different-account'});const other=speak('Hi');choose('cancel');await assert.rejects(other,{name:'AbortError'});assert.equal(sent.length,2);
});
test('long output chunks stay within 3000 UTF-16 units and fetch one at a time',async t=>{
 const {sent,players,choose,revoked,urls}=mocks(t);configureVoiceOutput({enabled:true,scope:'output-long'});
 const text='Listening to the clinician’s weekly report. '.repeat(150)+'😀'.repeat(1600);
 const expected=chunkSpeechText(text);assert.ok(expected.length>=3);assert.ok(expected.every(x=>x.length<=3000&&!/[\uD800-\uDBFF]$/.test(x)));
 const read=speak(text);choose('allow');
 for(const [n,chunk] of expected.entries()){await tick();assert.equal(sent.length,n+1);assert.equal(sent[n].body.text,chunk);players[0].onended()}
 await read;assert.deepEqual(revoked,urls);
});
test('changing account aborts a pending provider request',async t=>{
 const {sent,choose}=mocks(t,{pending:true});configureVoiceOutput({enabled:true,scope:'output-pending'});
 const p=speak('Test');choose('allow');await tick();configureVoiceOutput({enabled:true,scope:'second-account'});
 await assert.rejects(p,{name:'AbortError'});assert.equal(sent[0].signal.aborted,true);
});
test('stopping playback pauses audio and revokes its object URL',async t=>{
 const {players,choose,revoked,urls}=mocks(t);configureVoiceOutput({enabled:true,scope:'output-stop'});const p=speak('Test');choose('allow');await tick();stopVoice();await assert.rejects(p,{name:'AbortError'});assert.ok(players[0].paused);assert.deepEqual(revoked,urls);
});
test('autoplay blocked by browser can resume on a direct user gesture',async t=>{
 const {choose,players,sent}=mocks(t,{block:true});configureVoiceOutput({enabled:true,scope:'output-ios'});const p=speak('Test');choose('allow');await tick();choose('play');await tick();assert.equal(players[0].started,2);assert.equal(sent.length,1);players[0].onended();await p;
});
test('missing configuration and invalid provider audio fail visibly without device fallback',async t=>{
 const {choose,sent,players}=mocks(t,{body:'text/html'});configureVoiceOutput({enabled:false,scope:'none'});
 assert.equal(voiceCapabilities('hi').synthesis,false);await assert.rejects(speak('नमस्ते','hi'),/OpenAI/);assert.equal(sent.length,0);
 configureVoiceOutput({enabled:true,scope:'bad-audio'});const p=speak('Test');choose('allow');await assert.rejects(p,/loaded/);assert.equal(players[0].started,0);
});

test('Gemini WAV replies play through the hosted output rather than a format-error fallback',async t=>{
 const {choose,sent,players}=mocks(t,{body:'audio/wav'});configureVoiceOutput({enabled:true,scope:'gemini-wav',provider:'gemini'});
 const reply=speak('নমস্কার','bn');choose('allow');await tick();
 assert.equal(sent.length,1);assert.equal(players[0].started,1);players[0].onended();await reply;
});
