import assert from 'node:assert/strict';
import {launch,teardown,select,until,talk,win} from './dom-harness.mjs';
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
 await talk(words);
 await until('spoken missing name question',()=>select('#guidedQuestion')?.dataset.field==='name');
 assert.match(select('#guidedQuestion').textContent,/patient dashboard/);
 assert.equal(select('#guidedAnswer').value,'');assert.equal(modelRequests,0);
 await until('spoken response produced',()=>spoken.some(x=>x.includes('What is the patient')));
 assert.equal(select('#intakeform'),null);
 console.log('PASS: the exact reported new-patient request starts a spoken dashboard setup immediately, asks for the missing patient name, and never fabricates a name or waits on a model.');
}finally{globalThis.fetch=original;teardown()}
