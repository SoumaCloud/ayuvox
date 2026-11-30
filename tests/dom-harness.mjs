// Independent DOM integration. Dictation inserts text into a focused editable control.
// Run on Node 24 with jsdom installed, or point JSDOM_MODULE at jsdom's entry point.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {api} from '../server/api.mjs';

const {JSDOM}=await import(process.env.JSDOM_MODULE||'jsdom');
const base=new URL('../',import.meta.url);
registerHooks({resolve(specifier,context,next){
  if(specifier.startsWith('/voice/'))return {url:new URL(specifier.slice(1),base).href,shortCircuit:true};
  return next(specifier,context);
}});

const win=new JSDOM(await readFile(new URL('app/index.html',base),'utf8'),{
  url:'https://ayuvox.example',pretendToBeVisual:true
}).window;
Object.assign(globalThis,{window:win, document:win.document, sessionStorage:win.sessionStorage,
  localStorage:win.localStorage, isSecureContext:true});
win.scrollTo=()=>{};
win.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')};
win.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new win.Event('close'))};

const db=new DatabaseSync(':memory:');
db.exec(await readFile(new URL('drizzle/0000_demo.sql',base),'utf8'));
const env={DB:{prepare(sql){
  const statement=db.prepare(sql);
  return {bind(...args){return {first:()=>statement.get(...args),run:()=>({meta:statement.run(...args)})}}};
}}};
let cookie='';
const requests=[];
globalThis.fetch=async(path,options={})=>{
  const url=new URL(path,win.location.origin);
  assert.equal(url.origin,win.location.origin,'unexpected external request');
  const headers=new Headers(options.headers);
  if(cookie)headers.set('Cookie',cookie);
  if(options.method==='POST')headers.set('Origin',win.location.origin);
  const response=await api(new Request(url,{...options,headers}),env);
  const session=response.headers.get('set-cookie');
  if(session)cookie=session.split(';')[0];
  const payload=options.body?JSON.parse(options.body):null;
  requests.push({path:url.pathname,status:response.status,payload});
  return response;
};

let recordingRequests=0,directVoice=false;
for(const device of new Set([globalThis.navigator,win.navigator])){
  Object.defineProperty(device,'mediaDevices',{configurable:true,value:{getUserMedia(){
    recordingRequests++;
    return Promise.reject(new Error('The Flow input must never request browser microphone access.'));
  }}});
}
let recognition;
class TestRecognition {
  start(){recognition=this;queueMicrotask(()=>this.onstart?.());}
  stop(){queueMicrotask(()=>this.onend?.());}
  abort(){this.stopped=true;}
  say(transcript,isFinal){
    assert.ok(!this.stopped,'a stopped recognition session received speech');
    this.onresult({resultIndex:0,results:[{0:{transcript},length:1,isFinal}]});
  }
}
function enableRecognition(enabled){
  for(const target of [globalThis,win]){
    if(enabled)target.SpeechRecognition=TestRecognition;
    else delete target.SpeechRecognition;
  }
}
const select=selector=>document.querySelector(selector);
const text=selector=>select(selector)?.textContent||'';
async function until(description,get){
  for(let i=0;i<100;i++){
    const result=get();
    if(result)return result;
    await new Promise(resolve=>setTimeout(resolve,8));
  }
  throw new Error(description+'; UI: '+(text('dialog[open]')||text('#main')).slice(0,800));
}
async function click(selector){
  const el=await until('Expected enabled '+selector,()=>{const el=select(selector);return el&&!el.disabled&&el;});
  if(el.dataset.act==='startsession'&&select('#checkinContinuous'))select('#checkinContinuous').checked=false;
  el.click();await new Promise(resolve=>setImmediate(resolve));
}
async function role(next){
  const start=requests.length;
  await click('[data-act="account"]');
  await click('[data-act="switch"][data-ref="'+next+'"]');
  await until('switch to '+next,()=>!select('dialog[open]')&&select('.talk-dock')&&requests.slice(start).some(r=>r.path==='/api/login'&&r.payload.role===next)&&requests.slice(start).some(r=>r.path==='/api/workspace'&&r.status===200));
  const current=await (await fetch('/api/session')).json();
  win.localStorage.setItem('ayuvox-talk:'+current.scope+':continuous','off');
}
const sheet='#ayuvox-talk[open]';
let spoken=0;
function flowInsert(field,words){
  assert.ok(field,'missing dictation field');
  assert.equal(document.activeElement,field,'dictation needs a focused text field');
  field.setRangeText(words,0,field.value.length,'end');
  field.dispatchEvent(new win.InputEvent('input',{inputType:'insertText',data:words,bubbles:true}));
}
async function cancelPartialCommand(){
  await click('[data-act=talk]');
  flowInsert(select('#talk-input'),'Open patients');
  await click(sheet+' [data-talk=cancel]');
  assert.equal(select(sheet),null);
  assert.match(text('h1'),/Hello, (Dr Sanmay|Doctor)/);
  assert.equal(recognition,undefined,'browser recognition started');
}
async function talk(command){
  await click('[data-act=talk]');
  const input=await until('focused command field',()=>select('#talk-input'));
  const more=select('#talk-continuous');
  if(more.checked){more.checked=false;more.dispatchEvent(new win.Event('change',{bubbles:true}));}
  flowInsert(input,command);
  assert.ok(select(sheet),'review is required before continuing');
  await click(sheet+' [data-talk=continue]');
  try{await until('command routed',()=>!select(sheet));}
  catch(e){throw new Error('“'+command+'” left the conversation open: '+(text('#talk-question')||text('#talk-status')),{cause:e});}
  assert.equal(recognition,undefined,'browser recognition started');
  spoken++;
}

async function converse(...turns){
  await click('[data-act=talk]');
  await until('focused command field',()=>select('#talk-input'));
  const more=select('#talk-continuous');
  if(more.checked){more.checked=false;more.dispatchEvent(new win.Event('change',{bubbles:true}));}
  const replies=[];
  for(const words of turns){
    const sent=requests.filter(r=>r.path==='/api/assistant').length;
    flowInsert(select('#talk-input'),words);
    await click(sheet+' [data-talk=continue]');
    await until('assistant answered “'+words+'”',()=>requests.filter(r=>r.path==='/api/assistant').length>sent&&!select(sheet+'[aria-busy]'));
    replies.push(select(sheet)?text('#talk-question'):'');
  }
  return replies;
}
export async function launch(){
  enableRecognition(true);
  await import(new URL('app/main.mjs',base));
  await until('clinician greeting',()=>/Hello, (Dr Sanmay|Doctor)/.test(text('h1')));
  const session=await (await fetch('/api/session')).json();
  win.localStorage.setItem('ayuvox-talk:'+session.scope+':continuous','off');
}
export function teardown(){
  try{
    if(!directVoice)assert.equal(recordingRequests,0,'browser microphone permission requested');
    assert.equal(recognition,undefined,'browser recognition started');
    if(!directVoice)assert.ok(!requests.some(r=>r.path==='/api/voice/transcribe'||r.path==='/api/voice/session'),'speech-input provider requested');
  }finally{db.close();win.close();}
}
export {win,recognition,select,text,until,click,role,sheet,spoken,talk,converse,requests,cancelPartialCommand,flowInsert};

// Device capture and speech responses are simulated; the app, reviewed saves and database remain real.
export function configureDirectVoice(){
 directVoice=true;const transcripts=[],clips=[],tracks=[];let recorder;
 Object.defineProperty(globalThis.navigator,'mediaDevices',{configurable:true,value:{async getUserMedia(){recordingRequests++;const track={stopped:false,stop(){this.stopped=true}};tracks.push(track);return {getTracks:()=>[track],getAudioTracks:()=>[track]}}}});
 globalThis.MediaRecorder=class{static isTypeSupported(mime){return mime==='audio/mp4'}constructor(){this.state='inactive';recorder=this}start(){this.state='recording'}stop(){this.state='inactive';queueMicrotask(()=>{this.ondataavailable?.({data:new Blob(['recorded voice'])});this.onstop?.()})}};
 const baseFetch=globalThis.fetch;
 globalThis.fetch=async(path,options={})=>{
  if(path==='/api/voice/transcribe'){
   assert.equal(options.body.get('consent'),'true');assert.ok(options.body.get('audio').size);const language=options.body.get('language');
   const words=transcripts.shift();assert.ok(words,'a recording must have a test transcript');clips.push({text:words,language});return Response.json({text:words,language});
  }
  const r=await baseFetch(path,options);
  if(path==='/api/session'){const data=await r.json();return Response.json({...data,voiceHosted:true,voiceProvider:'gemini'})}
  return r;
 };
 return {transcripts,clips,tracks,recording:()=>recorder?.state==='recording',opens:()=>recordingRequests};
}
