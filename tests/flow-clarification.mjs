// Exercise the real Talk sheet with simulated OS text insertion and interpreter responses.
import assert from 'node:assert/strict';
import {launch,teardown,recognition,select,text,until,click,flowInsert,requests} from './dom-harness.mjs';
import {openTalk} from '../app/talk.mjs';

try{
 await launch();
 const turns=[],intents=[];
 openTalk({role:'doctor',scope:'clarify-test',patients:[],language:'en',
   async interpret(words,{history,signal}){
     turns.push({words,history});
     assert.equal(signal.aborted,false);
     return history.length?{type:'patients',language:'en',text:words}:{type:'clarify',reply:'Which workspace would you like?'};
   },onIntent:intent=>intents.push(intent)});
 flowInsert(select('#talk-input'),'Please help me find it.');
 await click('[data-talk=continue]');
 assert.equal(text('#talk-question'),'Which workspace would you like?');
 assert.equal(select('#talk-input').value,'');
 assert.equal(document.activeElement,select('#talk-input'));
 flowInsert(select('#talk-input'),'The patient list');
 await click('[data-talk=continue]');
 await until('reviewed answer dispatched',()=>intents.length===1);
 assert.equal(intents[0].type,'patients');
 assert.deepEqual(turns[1].history,[{role:'user',text:'Please help me find it.'},{role:'assistant',text:'Which workspace would you like?'}]);
 let finish;
 openTalk({role:'doctor',patients:[],language:'en',interpret:(words,{signal})=>new Promise(resolve=>{finish=()=>{assert.ok(signal.aborted);resolve({type:'patients'})}}),onIntent:()=>assert.fail('cancelled request dispatched')});
 flowInsert(select('#talk-input'),'Open patients');
 await click('[data-talk=continue]');
 await click('[data-talk=cancel]');
 finish();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(recognition,undefined);
 assert.ok(!requests.some(x=>x.path==='/api/voice/transcribe'));
 console.log('PASS: focused Flow input, editable transcript, clarification context, cancellation and no browser capture or recording uploads.');
}finally{teardown()}
