import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {seed,execute} from '../core/engine.mjs';
import {telephoneEnabled,telephonePreferences,telephoneGateway} from '../server/telephone.mjs';

// All provider exchanges are injected fixtures using reserved fictional phone numbers.
const origin='https://example.test';
const env={SUPABASE_URL:'https://example.test',SUPABASE_ANON_KEY:'test',SUPABASE_SERVICE_ROLE_KEY:'test',
  AYUVOX_PHONE_ENABLED:'true',TWILIO_ACCOUNT_SID:'AC'+'a'.repeat(32),TWILIO_AUTH_TOKEN:'t'.repeat(32),
  TWILIO_FROM_NUMBER:'+12025550101',AYUVOX_TEST_PHONE:'+12025550102',AYUVOX_WEBHOOK_ORIGIN:origin,AYUVOX_CRON_SECRET:'s'.repeat(48),
  AYUVOX_PHONE_USER:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',AYUVOX_PHONE_TENANT:'dddddddd-bbbb-cccc-dddd-eeeeeeeeeeee',AYUVOX_PHONE_PATIENT:'p1'};
const actor={tenantId:env.AYUVOX_PHONE_TENANT,userId:env.AYUVOX_PHONE_USER,role:'patient',patientId:'p1'};
const sid='CA'+'b'.repeat(32);
const time=Date.parse('2026-11-28T12:32:00Z');
function fixture(){
  const copy=seed(time);
  copy.tenantId=actor.tenantId;
  const p=copy.protocols[0];
  // Use a currently approved window and two questions to exercise confirm/redo/commit.
  p.startsAt=new Date(time-2*86400000).toISOString();p.endsAt=new Date(Math.max(time,Date.now())+86400000).toISOString();
  p.questions=p.questions.slice(0,2);p.language='en';
  copy.conversations=copy.conversations.filter(c=>c.patientId!=='p1');
  let current={state:copy,revision:0};
  const store={read:async()=>structuredClone(current),save:async(_,revision,state)=>{
    if(revision!==current.revision)return false;current={state,revision:revision+1};return true;}};
  const issued=[];
  const send=async(url,opts)=>{issued.push({url,body:new URLSearchParams(opts.body)});return Response.json({sid}, {status:201});};
  const preferences=(enabled,who=actor)=>telephonePreferences(new Request(origin+'/api/calls/preferences',{method:'POST'}),env,who,store,{enabled},send);
  const dispatch=(secret=env.AYUVOX_CRON_SECRET)=>telephoneGateway(new Request(origin+'/api/calls/dispatch',{method:'POST',headers:{Authorization:'Bearer '+secret}}),env,store,send,time);
  async function hook(url,extra={},overrideSignature=null){
    const params={AccountSid:env.TWILIO_ACCOUNT_SID,CallSid:sid,From:env.TWILIO_FROM_NUMBER,To:env.AYUVOX_TEST_PHONE,...extra};
    const query=Object.keys(params).sort().map(k=>k+params[k]).join('');
    const signature=createHmac('sha1',env.TWILIO_AUTH_TOKEN).update(url+query).digest('base64');
    const req=new Request(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','X-Twilio-Signature':overrideSignature??signature},body:new URLSearchParams(params)});
    return (await telephoneGateway(req,env,store,send,time)).text();
  }
  return {store,issued,dispatch,preferences,hook};
}
const next=xml=>xml.match(/ action="([^"]+)"/)?.[1]?.replaceAll('&amp;','&');
test('only the configured tester can opt in and the scheduler reserves at most one daily call',async()=>{
  const f=fixture();
  assert.equal(telephoneEnabled(env,actor),true);
  assert.equal(telephoneEnabled({...env,AYUVOX_PHONE_ENABLED:''},actor),false);
  await assert.rejects(f.preferences(true,{...actor,userId:'other'}),/unavailable/);
  await assert.rejects(f.dispatch('wrong'),/authorization/);
  assert.deepEqual(await(await f.dispatch()).json(),{dispatched:false});
  assert.equal(f.issued.length,0);
  assert.equal((await(await f.preferences(true)).json()).enabled,true);
  await Promise.all([f.dispatch(),f.dispatch()]);
  assert.equal(f.issued.length,1);
  assert.equal(f.issued[0].body.get('To'),env.AYUVOX_TEST_PHONE);
  assert.equal(f.issued[0].body.get('Record'),'false');
  await assert.rejects(f.hook(f.issued[0].body.get('Url'),{},'AAAA'),/signature/);
  await assert.rejects(f.hook(f.issued[0].body.get('Url'),{To:'+12025550103'}),/participant/);
});
test('signed call follows DTMF consent, repeat and confirm; final replay cannot double-save',async()=>{
  const f=fixture();await f.preferences(true);await f.dispatch();
  let xml=await f.hook(f.issued[0].body.get('Url'));
  assert.match(xml,/Press one to consent/);
  xml=await f.hook(next(xml),{Digits:'1'});
  assert.match(xml,/moving around/);
  xml=await f.hook(next(xml),{SpeechResult:'Discard this answer'});
  assert.match(xml,/Discard this answer/);
  const second=await f.hook(next(xml),{Digits:'2'});
  assert.match(second,/moving around/);
  xml=await f.hook(next(second),{SpeechResult:'I walked outside & rested.'});
  assert.match(xml,/outside &amp; rested/);
  xml=await f.hook(next(xml),{Digits:'1'});
  assert.match(xml,/difficulty getting/);
  xml=await f.hook(next(xml),{SpeechResult:'I cannot afford the refill.'});
  const finalURL=next(xml);
  assert.match(await f.hook(finalURL,{Digits:'1'}),/was saved/);
  assert.match(await f.hook(finalURL,{Digits:'1'}),/was saved/);
  const {state}=await f.store.read();
  const saved=state.conversations.filter(c=>c.channel==='telephone');
  assert.equal(saved.length,1);
  assert.deepEqual(saved[0].turns.map(t=>t.answer),['I walked outside & rested.','I cannot afford the refill.']);
  assert.ok(state.observations.some(o=>o.conversationId===saved[0].id && o.quote==='I cannot afford the refill.'));
  assert.ok(state.concerns.some(c=>c.evidence==='I cannot afford the refill.'));
  assert.equal(state.telephoneRun.pending,undefined);
});
test('decline, monitoring withdrawal and disconnection clear partial data and commit no conversation',async()=>{
  for(const end of ['decline','withdraw','status']){
    const f=fixture();await f.preferences(true);await f.dispatch();
    let xml=await f.hook(f.issued[0].body.get('Url'));
    if(end==='decline')xml=await f.hook(next(xml),{Digits:'2'});
    else{
      xml=await f.hook(next(xml),{Digits:'1'});
      xml=await f.hook(next(xml),{SpeechResult:'Temporary answer.'});
      if(end==='withdraw'){
        const row=await f.store.read();
        await f.store.save('',row.revision,execute(row.state,actor,{type:'consent',patientId:'p1',monitoring:false,sharing:false}));
        xml=await f.hook(next(xml),{Digits:'1'});
      }else xml=await f.hook(f.issued[0].body.get('StatusCallback'),{CallStatus:'completed'});
    }
    assert.match(xml,/<Hangup\/>/);
    const {state}=await f.store.read();
    assert.ok(!state.conversations.some(c=>c.channel==='telephone'));
    assert.ok(!state.telephoneRun.pending);assert.deepEqual(state.telephoneRun.turns,[]);
  }
});
