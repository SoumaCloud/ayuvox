// Independent DOM integration. Speech recognition is an event-producing test double.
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
  el.click();await new Promise(resolve=>setImmediate(resolve));
}
async function role(next){
  await click('[data-act="account"]');
  await click('[data-act="switch"][data-ref="'+next+'"]');
  await until('switch to '+next,()=>!select('dialog[open]')&&select('.talk-dock')&&requests.some(r=>r.path==='/api/login'&&r.payload.role===next));
}
const sheet='#ayuvox-talk[open]';
let spoken=0;
async function cancelPartialCommand(){
  enableRecognition(true);
  const before=recognition;
  await click('button.talk-dock, .talk-dock button, .talk-dock[data-act]');
  await until('listening before cancel',()=>recognition!==before&&recognition?.onresult);
  recognition.say('Open patients',false);
  await until('partial command visible',()=>text('#talk-interim').includes('Open patients'));
  const late=recognition.onresult;
  await click(sheet+' [data-talk="cancel"]');
  await until('recording stopped after cancel',()=>!select(sheet)&&recognition.stopped);
  late({results:[{0:{transcript:'Open patients'},length:1,isFinal:true}]});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(text('h1'),'Hello, Doctor');
}

async function talk(command,{osInsertion=false}={}){
  enableRecognition(!osInsertion);
  const before=recognition;
  const dockButton=select('button.talk-dock, .talk-dock button, .talk-dock[data-act]');
  assert.ok(dockButton,'expected a central Talk control');
  dockButton.click();
  await until('voice sheet',()=>select(sheet));
  const input=await until('command field',()=>select('#talk-input'));
  if(osInsertion){
    await click(sheet+' [data-talk="wispr"]');
    await until('focused device dictation field',()=>document.activeElement===input);
    input.setRangeText(command,0,input.value.length,'end');
    input.dispatchEvent(new win.InputEvent('input',{data:command,inputType:'insertText',bubbles:true}));
    assert.equal(recognition,before,'unsupported browser attempted browser recognition');
  }else{
    if(select(sheet+' [data-talk="browser"]').getAttribute('aria-pressed')==='false')await click(sheet+' [data-talk="browser"]');
    await until('browser recognition started',()=>recognition!==before&&recognition?.onresult);
    const partial=command.split(' ').slice(0,2).join(' ');
    recognition.say(partial,false);
    await until('interim transcript',()=>text('#talk-interim').includes(partial));
    assert.equal(input.value,'','an interim transcript was treated as final');
    recognition.say(command,true);
    await until('spoken navigation dispatched',()=>!select(sheet));
    assert.ok(recognition.stopped,'microphone did not stop after a final result');
    spoken++;
  }
  if(osInsertion)await click(sheet+' [data-talk="continue"]');
  await until('command routed',()=>!select(sheet));
}
try{
  enableRecognition(true);
  await import(new URL('app/main.mjs',base));
  await until('clinician greeting',()=>text('h1')==='Hello, Doctor');
  await cancelPartialCommand();
  await talk('Open Ananya Sen');
  await until('selected synthetic patient',()=>text('h1').includes('Ananya Sen'));
  assert.equal(requests.filter(r=>r.path==='/api/action').length,0);

  // Professional fallback: a dictation utility inserts plain text into a focused editable field.
  await talk('Open weekly report',{osInsertion:true});
  await until('evidence-linked report',()=>select('dialog[open] [data-act="speakReport"]'));
  await click('dialog[open] [data-act="close"]');

  await talk('Create a care plan for Ananya Sen');
  const clinicianInput=await until('editable clinician instruction',()=>select('dialog[open] #instruction'));
  assert.equal(select('#cmdPatient').value,'p1');
  clinicianInput.focus();
  const instruction='Monitor medication access daily at 6 PM for thirty days in Bengali. Flag medication access for clinician review.';
  clinicianInput.setRangeText(instruction,0,clinicianInput.value.length,'end');
  clinicianInput.dispatchEvent(new win.InputEvent('input',{data:instruction,inputType:'insertText',bubbles:true}));
  await click('dialog[open] [data-act="interpret"]');
  await until('reviewable monitoring configuration',()=>select('dialog[open] [data-act="approve"]'));
  assert.equal(requests.at(-1).payload.type,'compile');
  assert.equal(requests.at(-1).payload.instruction,instruction);
  await click('dialog[open] [data-act="approve"]');
  await until('clinician approval accepted',()=>!select('dialog[open]'));

  await role('patient');
  await talk('আমার সম্মতি দেখান');
  await until('patient consent settings',()=>select('#consentform'));
  await talk('আমার চেক ইন শুরু করুন');
  const consent=await until('consent gate before microphone check-in',()=>select('#voiceConsent'));
  assert.equal(consent.checked,false);
  consent.checked=true;
  await click('[data-act="startsession"]');
  const before=recognition;
  await click('[data-act="listen"]');
  await until('recognition for Bengali clinical response',()=>recognition!==before&&recognition?.lang==='bn-IN');
  recognition.say('ওষুধ',false);
  await until('interim patient answer',()=>text('#voiceStatus').includes('ওষুধ'));
  assert.equal(select('#answer').value,'');
  const answer='ওষুধ কিনতে পারছি না।';
  recognition.say(answer,true);
  await until('reviewable final answer',()=>select('#answer').value===answer);
  assert.equal(requests.filter(r=>r.payload?.type==='conversation').length,0);
  await click('[data-act="nextQuestion"]');
  await click('[data-act="submitVisit"]');
  await until('patient conversation persisted',()=>!select('dialog[open]'));
  const submitted=requests.find(r=>r.payload?.type==='conversation');
  assert.equal(submitted.status,200); assert.equal(submitted.payload.turns[0].answer,answer);

  await role('pharma');
  await talk('Open programme briefing');
  await until('scoped programme report',()=>select('[data-act="speakReport"]'));
  if(select('dialog[open] [data-act="close"]'))await click('dialog[open] [data-act="close"]');
  await talk('Show my assigned cases',{osInsertion:true});
  await until('programme case queue',()=>select('[data-act="case"]'));
  assert.ok(!document.body.textContent.includes(answer),'unassigned clinical evidence leaked into programme UI');
  assert.deepEqual(requests.filter(r=>r.path==='/api/action').map(r=>r.payload.type),['compile','approve','conversation']);
  assert.ok(requests.every(r=>r.status===200));
  console.log('PASS: all three central Talk controls navigate from reviewed speech, the unsupported-recognition fallback accepts focused text insertion, clinician approval gates changes, and a Bengali partial/final answer becomes a stored clinical observation after confirmation. '+spoken+' navigation commands used simulated browser speech events.');
}finally{
  db.close();
  win.close();
}
