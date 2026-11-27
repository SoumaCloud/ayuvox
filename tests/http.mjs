// Run against a local demo instance. Each client gets a fresh, isolated synthetic workspace.
import assert from 'node:assert/strict';

const origin=new URL(process.argv[2] ?? 'http://127.0.0.1:4173').origin;
if (!['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname)) throw new Error('Use a loopback synthetic demo.');
function client(){
  const jar=new Map();
  return async(path,body,expected=200)=>{
    const headers={Cookie:[...jar].map(([key,value])=>key+'='+value).join('; ')};
    if(body!==undefined){headers.Origin=origin;headers['Content-Type']='application/json';}
    const res=await fetch(origin+'/api/'+path,{method:body!==undefined?'POST':'GET',headers,body:body===undefined?undefined:JSON.stringify(body)});
    for(const cookie of res.headers.getSetCookie()){
      const first=cookie.split(';')[0],i=first.indexOf('='),name=first.slice(0,i),value=first.slice(i+1);
      if(value)jar.set(name,value);else jar.delete(name);
    }
    const data=await res.json();
    assert.equal(res.status,expected,path+': '+JSON.stringify(data).slice(0,240));
    return data;
  };
}
const call=client(),separate=client();
assert.equal((await call('session')).mode,'demo');
await call('workspace',undefined,401);
await call('login',{role:'doctor'});
const role=async value=>{await call('login',{role:value});assert.equal((await call('session')).role,value);return call('workspace')};
const start=await call('workspace');
assert.ok(start.synthetic);
const instruction='Monitor pain and medication access daily at 6 PM in Bengali for thirty days. Flag worsening pain for clinician review.';
const action=(value,expected)=>call('action',value,expected);
const after=await action({type:'compile',patientId:'p1',instruction});
const draft=after.protocols.find(p=>p.instruction===instruction&&p.status==='draft');
assert.ok(draft&&!draft.missing.length);
await action({type:'approve',protocolId:draft.id});
await separate('login',{role:'doctor'});
assert.ok(!(await separate('workspace')).protocols.some(p=>p.id===draft.id),'another demo sees our protocol');
await role('patient');
await action({type:'compile',patientId:'p1',instruction},403);
const answer='ওষুধ কিনতে পারছি না।';
const talk={type:'conversation',patientId:'p1',protocolId:draft.id,language:'bn',turns:[{question:draft.questions.find(q=>q.topic==='affordability').text,answer}]};
const response=await action(talk);
const concern=response.concerns.find(c=>c.evidence===answer);
assert.ok(concern);
assert.equal(response.reports.length,1);
const evidence=response.observations.find(o=>o.id===concern.observationId);
assert.equal(evidence.quote,answer);
assert.ok(response.conversations.find(r=>r.id===evidence.conversationId));
const beforeShare=await role('pharma');
assert.ok(!beforeShare.concerns.some(c=>c.id===concern.id));
assert.deepEqual(beforeShare.observations,[]);
await role('doctor');
await action({type:'assign',concernId:concern.id});
await role('pharma');
const flow=async(status,note,expected=200)=>action({type:'transition',concernId:concern.id,status,note},expected);
await flow('resolved','Skip patient confirmation.',409);
await flow('acknowledged','Received sample case.');
await flow('in_review','Review in progress.');
await flow('verification_pending','A synthetic refill was arranged.');
await role('patient');
const verified=await flow('resolved','I received the refill.');
assert.equal(verified.concerns.find(c=>c.id===concern.id).history.at(-1).actor,'patient');
await action({type:'consent',patientId:'p1',monitoring:false,sharing:false});
await action(talk,403);
const revoked=await role('pharma');
assert.ok(!revoked.concerns.some(c=>c.patientId==='p1'));
await call('logout',{});
await call('workspace',undefined,401);
console.log('HTTP demo workflow passed: session login/logout, browser-workspace isolation, clinician review, scoped records, evidence, consent revocation, programme review and patient verification.');
