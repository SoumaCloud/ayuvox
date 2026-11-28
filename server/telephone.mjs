// Twilio is optional. The only dialable number and its synthetic participant are operator-provisioned.
import {execute,project} from '../core/engine.mjs';
import {configured,problem} from './supabase.mjs';

const textEncoder=new TextEncoder();
const noStore={'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'};
const json=(data,status=200)=>Response.json(data,{status,headers:noStore});
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const say=text=>'<Say>'+esc(text)+'</Say>';
const twiml=inside=>new Response('<?xml version="1.0" encoding="UTF-8"?><Response>'+inside+'</Response>',{headers:{...noStore,'Content-Type':'application/xml; charset=utf-8'}});
const bye=()=>twiml('<Hangup/>');
const finished=['committed','declined','expired','failed','withdrawn','disconnected'];
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const phone=/^\+[1-9][0-9]{7,14}$/;
const callSid=/^CA[0-9a-f]{32}$/i;

function config(env) {
  if(env.AYUVOX_PHONE_ENABLED!=='true'||!configured(env))return null;
  const {TWILIO_ACCOUNT_SID:sid,TWILIO_AUTH_TOKEN:token,TWILIO_FROM_NUMBER:from,AYUVOX_TEST_PHONE:to,
    AYUVOX_PHONE_USER:userId,AYUVOX_PHONE_PATIENT:patientId,AYUVOX_PHONE_TENANT:tenantId,
    AYUVOX_WEBHOOK_ORIGIN:origin,AYUVOX_CRON_SECRET:secret}=env;
  if(!/^AC[0-9a-f]{32}$/i.test(sid)||!/^\w{32,}$/.test(token)||!phone.test(from)||!phone.test(to)||from===to||
    !uuid.test(userId)||!uuid.test(tenantId)||!patientId||!secret||secret.length<32) return null;
  try{if(new URL(origin).origin!==origin||!origin.startsWith('https://'))return null;}catch{return null;}
  return {sid,token,from,to,secret,origin,identity:{tenantId,userId,patientId,role:'patient'}};
}
export function telephoneEnabled(env,s){
  const c=config(env);
  return Boolean(c&&s?.role==='patient'&&s.userId===c.identity.userId&&s.tenantId===c.identity.tenantId&&s.patientId===c.identity.patientId);
}
async function digest(value){
  const bytes=await crypto.subtle.digest('SHA-256',textEncoder.encode(value));
  return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
const grantKey=c=>digest([c.sid,c.to,c.identity.tenantId,c.identity.patientId,c.identity.userId].join('|'));
function activeGrant(state,c,key){
  return state.tenantId===c.identity.tenantId && state.synthetic===true && state.telephoneGrant?.key===key &&
    state.patients.some(p=>p.id===c.identity.patientId && p.synthetic===true && p.consent.monitoring===true);
}
async function mutate(store,id,fn){
  for(let i=0;i<5;i++){
    const row=await store.read(id);
    if(!row) throw problem(404,'Clinical workspace unavailable.');
    const {state,result}=fn(structuredClone(row.state));
    if(!state||await store.save(id,row.revision,state))return result;
  }
  throw problem(409,'Workspace changed. Try again.');
}
function auth(c){return 'Basic '+btoa(c.sid+':'+c.token);}
function restUrl(c,suffix=''){return 'https://api.twilio.com/2010-04-01/Accounts/'+c.sid+'/Calls'+suffix+'.json';}
async function providerPost(c,url,params,send){
  return send(url,{method:'POST',headers:{Authorization:auth(c),'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams(params),redirect:'error',signal:AbortSignal.timeout(10000)});
}
export async function telephonePreferences(req,env,s,store,body=null,send=fetch) {
  if(!telephoneEnabled(env,s))throw problem(403,'Phone check-ins are unavailable for this account.');
  const c=config(env),key=await grantKey(c);
  if(req.method!=='GET'&&req.method!=='POST')throw problem(405,'Use GET or POST.');
  if(req.method==='POST'&&typeof body?.enabled!=='boolean')throw problem(400,'Choose a phone preference.');
  const result=await mutate(store,s.tenantId,state=>{
    const p=state.patients.find(p=>p.id===s.patientId&&p.synthetic);
    if(!p||state.synthetic!==true||state.tenantId!==s.tenantId)throw problem(403,'A synthetic test participant is required.');
    let cancelSid;
    if(req.method==='POST'){
      if(body.enabled&&!p.consent.monitoring)throw problem(403,'Grant monitoring consent before enabling calls.');
      state.telephoneGrant=body.enabled?{key,patientId:s.patientId,grantedAt:new Date().toISOString()}:null;
      if(!body.enabled && state.telephoneRun && !finished.includes(state.telephoneRun.phase)){
        cancelSid=state.telephoneRun.sid;state.telephoneRun.phase='withdrawn';state.telephoneRun.turns=[];delete state.telephoneRun.pending;
      }
    }
    return {state:req.method==='POST'?state:null,result:{available:true,enabled:activeGrant(state,c,key),maskedNumber:'•••• '+c.to.slice(-4),cancelSid}};
  });
  if(result.cancelSid)try{await providerPost(c,restUrl(c,'/'+result.cancelSid),{Status:'completed'},send);}catch{/* Subsequent signed callbacks stop independently. */}
  delete result.cancelSid;
  return json(result);
}
const hook=(c,run,step)=>c.origin+'/api/calls/hook?attempt='+encodeURIComponent(run.id)+'&step='+encodeURIComponent(step);

function duePlan(state,c,time){
  const view=project(state,c.identity,time);
  return view.protocols.find(p=>p.status==='active'&&p.language==='en'&&p.checkInStatus==='due'&&p.questions.length>0&&p.questions.length<=12
    && time-Date.parse(p.nextCheckInAt)>=0&&time-Date.parse(p.nextCheckInAt)<15*60000);
}
async function dispatch(req,c,store,send,time){
  if(req.headers.get('Authorization')!=='Bearer '+c.secret) throw problem(403,'Scheduler authorization required.');
  const key=await grantKey(c),day=new Date(time+330*60000).toISOString().slice(0,10);
  const started=await mutate(store,c.identity.tenantId,state=>{
    if(!activeGrant(state,c,key)||state.telephoneRun?.day===day)return {result:null};
    const plan=duePlan(state,c,time);
    if(!plan) return {result:null};
    const run={id:crypto.randomUUID(),day,planId:plan.id,version:plan.version,grantKey:key,phase:'consent',index:0,attempts:0,
      turns:[],sid:null,startedAt:time,generation:0};
    state.telephoneRun=run;
    return {state,result:run};
  });
  if(!started)return json({dispatched:false});
  const latest=await store.read(c.identity.tenantId);
  if(!activeGrant(latest.state,c,key)||latest.state.telephoneRun?.phase!=='consent')return json({dispatched:false});
  let sid=null;
  try{
    const response=await providerPost(c,restUrl(c),{To:c.to,From:c.from,Url:hook(c,started,'start'),Method:'POST',
      StatusCallback:hook(c,started,'status'),StatusCallbackMethod:'POST',Timeout:'24',TimeLimit:'600',Record:'false'},send);
    if(response.ok){ const reply=await response.json(); if(callSid.test(reply.sid))sid=reply.sid;}
  }catch{/* A timed-out provider request may already have rung; do not redial this slot. */}
  await mutate(store,c.identity.tenantId,state=>{
    const r=state.telephoneRun;
    if(r?.id!==started.id)return {result:null};
    if(sid&&!r.sid)r.sid=sid;
    if(!sid&&!r.sid)r.phase='failed';
    return {state,result:null};
  });
  return sid?json({dispatched:true},202):json({dispatched:false,error:'Provider acceptance could not be verified. This slot will not be retried.'},502);
}
async function signedParams(req,c){
  if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/x-www-form-urlencoded'))throw problem(415,'Form content required.');
  const reader=req.body?.getReader(),chunks=[];let size=0;
  if(!reader)throw problem(400,'Missing call payload.');
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>16000){await reader.cancel();throw problem(413,'Call payload too large.');}chunks.push(value);}
  const p=new URLSearchParams(await new Blob(chunks).text()),u=new URL(req.url);
  if([...p.keys()].length!==new Set(p.keys()).size)throw problem(400,'Duplicate call field.');
  const material=c.origin+u.pathname+u.search+[...p.keys()].sort().map(k=>k+p.get(k)).join('');
  const hmac=await crypto.subtle.importKey('raw',textEncoder.encode(c.token),{name:'HMAC',hash:'SHA-1'},false,['verify']);
  let signature;
  try{signature=Uint8Array.from(atob(req.headers.get('X-Twilio-Signature')||''),c=>c.charCodeAt(0));}catch{throw problem(403,'Invalid call signature.');}
  if(!await crypto.subtle.verify('HMAC',hmac,signature,textEncoder.encode(material)))throw problem(403,'Invalid call signature.');
  if(p.get('AccountSid')!==c.sid||!callSid.test(p.get('CallSid')) || p.get('To')!==c.to || p.get('From')!==c.from)throw problem(403,'Unexpected call participant.');
  return p;
}
function render(c,r,plan){
  if(finished.includes(r.phase))return twiml((r.phase==='committed'?say('Your confirmed synthetic check-in was saved. Goodbye.'): '')+'<Hangup/>');
  const action=esc(hook(c,r,String(r.generation))),q=plan.questions[r.index];
  let prompt,attributes;
  if(r.phase==='consent'){
    prompt='Ayuvox automated test check-in. Use fictional answers only. Press one to consent to speech transcription and begin. Press two to decline.';
    attributes='input="dtmf" numDigits="1" timeout="7"';
  }else if(r.phase==='question'){
    prompt=q.text+' Speak your fictional answer after the question.';
    attributes='input="speech" language="en-US" timeout="7" speechTimeout="auto"';
  }else{
    prompt='I heard: '+r.pending+'. Press one to confirm, two to say it again, or three to end without submitting.';
    attributes='input="dtmf" numDigits="1" timeout="7"';
  }
  return twiml('<Gather '+attributes+' actionOnEmptyResult="true" method="POST" action="'+action+'">'+say(prompt)+'</Gather><Hangup/>');
}
async function incoming(req,c,store,time){
  const fields=await signedParams(req,c),u=new URL(req.url),id=u.searchParams.get('attempt'),step=u.searchParams.get('step');
  const key=await grantKey(c);
  return mutate(store,c.identity.tenantId,state=>{
    const r=state.telephoneRun;
    if(!r||r.id!==id || (r.sid&&r.sid!==fields.get('CallSid')))return {result:bye()};
    r.sid=fields.get('CallSid');
    const plan=state.protocols.find(p=>p.id===r.planId&&p.version===r.version);
    if (finished.includes(r.phase))return {result:render(c,r,plan)};
    if(!activeGrant(state,c,key)||r.grantKey!==key||plan?.status!=='active'||Date.parse(plan.endsAt)<=time||time-r.startedAt>12*60000){
      r.phase='expired';r.turns=[];delete r.pending;return {state,result:bye()};
    }
    if(step==='status'){
      if(['completed','canceled','failed','busy','no-answer'].includes(fields.get('CallStatus'))){r.phase='disconnected';r.turns=[];delete r.pending;}
      return {state,result:bye()};
    }
    if(step==='start' || step!==String(r.generation))return {state,result:render(c,r,plan)};
    if(r.phase==='consent'){
      r.phase=fields.get('Digits')==='1'?'question':'declined';
    }else if(r.phase==='question'){
      const answer=fields.get('SpeechResult')?.trim();
      if(answer && answer.length<=1600){r.pending=answer;r.phase='confirm';r.attempts=0;}
      else if(++r.attempts>=2)r.phase='disconnected';
    }else if(r.phase==='confirm'){
      const digits=fields.get('Digits');
      if(digits==='1'){
        r.turns.push({question:plan.questions[r.index].text,answer:r.pending});
        r.index++;
        if(r.index===plan.questions.length){
          state=execute(state,c.identity,{type:'conversation',patientId:c.identity.patientId,protocolId:plan.id,language:'en',turns:r.turns});
          const saved=state.telephoneRun;
          saved.phase='committed';saved.conversationId=state.conversations[0].id;
          state.conversations[0].channel='telephone';
          delete saved.pending;saved.turns=[];
          return {state,result:render(c,saved,plan)};
        }
        r.phase='question';
      }else r.phase=digits==='2'?'question':'declined';
      delete r.pending;
    }
    r.generation++;
    if(finished.includes(r.phase)){r.turns=[];delete r.pending;}
    return {state,result:render(c,r,plan)};
  });
}
export async function telephoneGateway(req,env,store,send=fetch,time=Date.now()){
  const c=config(env);
  if(!c)throw problem(503,'Telephone check-ins are not configured.');
  if(req.method!=='POST')throw problem(405,'POST required.');
  const path=new URL(req.url).pathname;
  if(path==='/api/calls/dispatch')return dispatch(req,c,store,send,time);
  if(path==='/api/calls/hook')return incoming(req,c,store,time);
  throw problem(404,'Unknown telephone route.');
}
