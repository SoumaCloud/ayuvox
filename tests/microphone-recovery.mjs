// Real Talk controls with simulated browser speech failure and recorder events.
import assert from 'node:assert/strict';
import {launch,teardown,recognition,select,text,until,click,win} from './dom-harness.mjs';
import {openTalk} from '../app/talk.mjs';
let trackStops=0,uploads=0;
const oldFetch=globalThis.fetch;
const tracks={stop(){trackStops++}};
Object.defineProperty(globalThis.navigator,'mediaDevices',{configurable:true,value:{async getUserMedia(){return {getTracks:()=>[tracks],getAudioTracks:()=>[tracks]}}}});
globalThis.MediaRecorder=class{
 static isTypeSupported(){return true}
 state='inactive';
 start(){this.state='recording'}
 stop(){this.state='inactive';queueMicrotask(()=>{this.ondataavailable?.({data:new Blob(['recorded audio'],{type:'audio/webm'})});this.onstop?.()})}
};
try{
 await launch();
 globalThis.fetch=async(path,init)=>{
  if(path!=='/api/voice/transcribe')return oldFetch(path,init);
  uploads++;
  return new Promise((resolve,reject)=>init.signal.addEventListener('abort',()=>reject(new DOMException('Cancelled','AbortError')),{once:true}));
 };
 openTalk({role:'doctor',scope:'recovery-test',voiceHosted:true,patients:[],language:'en',onIntent(){throw Error('Must not dispatch without a transcript')}});
 await until('native microphone start',()=>recognition?.onerror);
 recognition.onerror({error:'network'});
 await until('fallback permission',()=>!select('#talk-provider').hidden);
 assert.match(text('#talk-status'),/disconnected/);
 assert.equal(select('[data-talk=mic]').disabled,false);
 select('#talk-hosted-consent').click();
 await until('fallback recording',()=>select('#ayuvox-talk').dataset.phase==='listening');
 await click('[data-talk=mic]');
 await until('transcription pending',()=>uploads===1&&select('#ayuvox-talk').dataset.phase==='finishing');
 assert.equal(select('[data-talk=mic]').disabled,false,'processing must remain cancellable');
 assert.equal(select('[data-talk=mic]').getAttribute('aria-label'),'Cancel transcription');
 await click('[data-talk=mic]');
 await until('idle after cancel',()=>select('#ayuvox-talk').dataset.phase==='idle');
 assert.equal(trackStops,1);
 await click('[data-talk=cancel]');
 console.log('PASS: native speech disconnect offers consented recording on the same mic; pending transcription stays cancellable, tracks are released and no command is dispatched.');
}finally{globalThis.fetch=oldFetch;teardown()}
