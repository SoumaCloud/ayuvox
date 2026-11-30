import test from 'node:test';
import assert from 'node:assert/strict';
import {configureVoiceOutput,speak,voiceOutputStatus} from './browser.mjs';

test('provider outage switches remaining playback to installed voice and suppresses repeated failed requests',async t=>{
 const saved=new Map();let calls=0;const spoken=[];
 const replacements={
  Audio:class{},URL:{createObjectURL(){},revokeObjectURL(){}},
  sessionStorage:{getItem(k){return k.startsWith('ayuvox:speech-output:')?'on':saved.get(k)||null},setItem(k,v){saved.set(k,v)}},
  speechSynthesis:{getVoices(){return [{lang:'hi-IN',localService:true}]},speak(u){spoken.push(u.text);queueMicrotask(()=>u.onend())},cancel(){}},
  SpeechSynthesisUtterance:class{constructor(text){this.text=text}},
  fetch:async()=>{calls++;return Response.json({error:'Voice temporarily unavailable'},{status:503})}
 };
 for(const [key,value]of Object.entries(replacements)){
  const previous=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,key,previous);else delete globalThis[key]});
 }
 configureVoiceOutput({enabled:true,scope:'fallback-test'});
 await speak('नमस्ते सुनीता जी।','hi');
 assert.equal(voiceOutputStatus('hi').provider,'device');
 await speak('आपकी रिपोर्ट तैयार है।','hi');
 assert.equal(calls,1);assert.deepEqual(spoken,['नमस्ते सुनीता जी।','आपकी रिपोर्ट तैयार है।']);
});
