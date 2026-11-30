import assert from 'node:assert/strict';
import {launch,teardown,select,until,converse,win} from './dom-harness.mjs';
const original=globalThis.fetch;
let modelRequests=0;
globalThis.fetch=async(path,options)=>{
 if(path==='/api/session'){const r=await original(path,options);return Response.json({...await r.json(),taskPlanner:true})}
 if(path==='/api/voice/interpret'){modelRequests++;throw new Error('Enrollment must not wait for a model response')}
 return original(path,options);
};
const spoken=[];
for(const target of [globalThis,win]){
 target.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};
 target.speechSynthesis={getVoices:()=>[{lang:'en-IN',localService:true}],cancel(){},speak(u){spoken.push(u.text);queueMicrotask(()=>u.onend?.())}};
}
try{
 const words='a new patient is there make a dashboard schedule de call see has daites ask ques for that and';
 await launch();
 const {parseIntake}=await import('../app/records.mjs');assert.equal(parseIntake(words).name,'');
 const [first,second]=await converse(words,'Her name is Rekha Sharma, she is 55');
 assert.match(first,/set up a new patient\. What is their name and age\?/);
 assert.match(first,/can’t place phone calls/);
 assert.match(second,/“daites”\. Did you mean diabetes\?/,'uncertain diagnosis is asked about, not guessed');
 assert.equal(modelRequests,0);
 await until('spoken response produced',()=>spoken.some(x=>x.includes('name and age')));
 assert.equal(select('#intakeform'),null);
 assert.ok(!(await (await original('/api/workspace')).json()).patients.some(p=>/there/i.test(p.name)));
 console.log('PASS: the exact reported new-patient request starts a spoken dashboard setup immediately, asks for the missing name and age, flags the misheard diagnosis, and never fabricates a name or waits on a model.');
}finally{globalThis.fetch=original;teardown()}
