import {assistantProvider,interpretCareTask,taskPlannerConfigured} from './task-planner.mjs';
import {voiceProvider} from './gemini.mjs';
import {context as assistantContext,understand,respond,geminiModel} from './assistant.mjs';
import {speechConfigured,renderSpeech} from './speech.mjs';
import {hostedDictationConfigured,transcribeRecording} from './transcription.mjs';
import {telephoneEnabled,telephoneGateway,telephonePreferences} from './telephone.mjs';
import {compile} from '../core/protocol.mjs';
import {project,execute} from '../core/engine.mjs';
import {demoStore} from './store.mjs';
import {configured,supabase,problem} from './supabase.mjs';
import {createTranscriptionSession} from '../voice/provider.mjs';

const ROLES=['doctor','patient','pharma'];
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const json=(value,status=200,more={})=>Response.json(value,{status,headers:{...headers,...more}});
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),n=>n.toString(16).padStart(2,'0')).join('');
function cookie(req,name) {
  const entry=(req.headers.get('cookie') || '').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='));
  return entry?.slice(name.length+1) || null;
}
function issue(req,name,value,lifetime) {
  return name+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+lifetime+(new URL(req.url).protocol==='https:'?'; Secure':'');
}
async function readBody(req) {
  if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw problem(415,'Send a JSON request.');
  const reader=req.body?.getReader();
  if(!reader) throw problem(400,'A JSON request body is required.');
  const parts=[]; let total=0;
  while(true) {
    const {done,value}=await reader.read(); if(done) break;
    total+=value.byteLength;
    if(total>32768){await reader.cancel();throw problem(413,'Request is too large.');}
    parts.push(value);
  }
  try {const body=JSON.parse(await new Blob(parts).text()); if(!body || typeof body!=='object'||Array.isArray(body))throw Error();return body;}
  catch {throw problem(400,'A JSON object is required.');}
}

export async function api(req,env) {
  try{
    const url=new URL(req.url), path=url.pathname, post=req.method==='POST';
    if(req.method!=='GET'&&!post) throw problem(405,'Method unavailable.');
    if(post && ((req.headers.get('origin') && req.headers.get('origin')!==url.origin) || req.headers.get('sec-fetch-site')==='cross-site')) throw problem(403,'Request origin is not permitted.');
    const live=configured(env),mode=live?'supabase':'demo';
    if(path==='/api/health' && !post) return json({ok:true,mode,synthetic:true});
    const name=live?'ayuvox_auth':'ayuvox_demo';
    const token=cookie(req,name),demo=demoStore(env.DB),store=live?supabase(env):demo;
    const digest=!live&&token?await hash(token):null;
    const row=digest?await demo.session(digest):null;
    const voiceRealtime=live && Boolean(env.OPENAI_API_KEY);
    const voiceOutput=speechConfigured(env,live);
    const planner=taskPlannerConfigured(env,live);
    if(path==='/api/calls/dispatch'||path==='/api/calls/hook')return await telephoneGateway(req,env,store);
    const transcribing=path==='/api/voice/transcribe';
    const hosted=hostedDictationConfigured(env,live);
    const body=post&&!transcribing?await readBody(req):null;
    function demoIdentity(r){
      const [role,id='p1']=r.role.split(':');
      return {userId:role==='patient'?'demo-patient-'+id:'demo-'+role,role,tenantId:r.workspace,patientId:id,patientIds:role==='doctor'?['p1','p2','p3','p4']:[id]};
    }
    if(path==='/api/login' && post){
      let value,seconds,identity;
      if(live){
        if(typeof body.email!=='string'||typeof body.password!=='string')throw problem(400,'Enter an email and password.');
        const signed=await store.login(body.email,body.password);
        value=signed.access_token; seconds=Math.max(1,Math.floor(signed.expires_in));
        identity=await store.identify(value);
      }else{
        if(!ROLES.includes(body.role))throw problem(400,'Choose a demo role.');
        const workspace=row?.workspace || await demo.newWorkspace();
        value=crypto.randomUUID()+crypto.randomUUID();
        let target=row?demoIdentity(row).patientId:'p1';
        if(body.demoPersona==='sunita'&&body.role==='patient'){
          const demoClinic=await demo.read(workspace);
          if(!demoClinic?.state.demoScenarios?.includes('sunita-v1'))throw problem(404,'This demo persona is unavailable.');
          target='p4';
        }
        if(body.patientId!==undefined){
          if(!row||demoIdentity(row).role!=='doctor'||body.role!=='patient')throw problem(403,'Choose a patient from the doctor dashboard.');
          const view=project((await demo.read(workspace)).state,demoIdentity(row));
          if(!view.patients.some(p=>p.id===body.patientId))throw problem(403,'Patient unavailable.');
          target=body.patientId;
        }
        const selected=body.role+':'+target;
        await demo.saveSession(await hash(value),workspace,selected);
        if(digest)await demo.logout(digest);
        seconds=7*86400;identity=demoIdentity({role:selected,workspace});
      }
      return json({mode,role:identity.role,needsEnrollment:!!identity.needsEnrollment,assistantProvider:assistantProvider(env),taskPlanner:planner&&ROLES.includes(identity.role),voiceOutput,voiceProvider:voiceProvider(env),voiceHosted:hosted&&ROLES.includes(identity.role),voiceRealtime},200,{'Set-Cookie':issue(req,name,value,seconds)});
    }
    if(path==='/api/logout' && post){
      if(live && token){try{await store.logout(token);}catch(e){if(e.status!==401)throw e;}}
      if(!live && digest)await demo.logout(digest);
      return json({mode,role:null},200,{'Set-Cookie':issue(req,name,'',0)});
    }
    let session=null;
    if(live && token) {
      try{session=await store.identify(token);}catch(e){if(e.status!==401 || path!=='/api/session')throw e;}
    }else if(row)session=demoIdentity(row);
    if(path==='/api/session' && !post)return json({mode,role:session?.role||null,assistantProvider:assistantProvider(env),taskPlanner:planner&&ROLES.includes(session?.role),voiceProvider:voiceProvider(env),voiceOutput:voiceOutput&&ROLES.includes(session?.role),voiceHosted:hosted&&ROLES.includes(session?.role),telephoneEligible:Boolean(live&&session&&telephoneEnabled(env,session)),needsEnrollment:!!session?.needsEnrollment,scope:session?await hash(session.tenantId+':'+session.userId):null,voiceRealtime});
    if(!session) throw problem(401,'Please enter your workspace.');
    if(path==='/api/redeem'&&post&&live){
      if(!session.needsEnrollment||typeof body.code!=='string'||!(/^[A-Fa-f0-9]{32}$/).test(body.code))throw problem(400,'Enter your unused activation code.');
      await store.enrollmentRpc('redeem',token,{code_hash:await hash(body.code.toLowerCase())});
      return json({linked:true});
    }
    if(!session.role)throw problem(403,'Link your account to your patient dashboard first.');
    if(path==='/api/preview'&&post){
      if(session.role!=='doctor')throw problem(403,'Doctor access required.');
      if(typeof body.instruction!=='string'||body.instruction.length>3000)throw problem(400,'Enter up to 3,000 characters.');
      return json(compile(body.instruction));
    }
    if(path==='/api/calls/preferences')return await telephonePreferences(req,env,session,store,body);
    const snapshot=await store.read(session.tenantId);
    if(path==='/api/enrollment'&&post&&live){
      if(session.role!=='doctor'||!project(snapshot.state,session).patients.some(p=>p.id===body.patientId))throw problem(403,'Patient unavailable.');
      const code=crypto.randomUUID().replaceAll('-','');
      const expiresAt=await store.enrollmentRpc('issue',token,{target_patient:body.patientId,code_hash:await hash(code)});
      return json({code,expiresAt});
    }
    if(!snapshot)throw problem(404,'Workspace unavailable.');
    if(path==='/api/workspace' && !post)return json(project(snapshot.state,session));
    if(path==='/api/assistant'&&post){
      if(!ROLES.includes(session.role)||snapshot.state.synthetic!==true)throw problem(403,'Synthetic role workspace required.');
      if(typeof body.text!=='string'||!body.text.trim()||body.text.length>3000)throw problem(400,'Say or type up to 3,000 characters.');
      if(!['en','hi','bn'].includes(body.language))throw problem(400,'Choose English, Hindi or Bengali.');
      if(typeof body.requestId!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(body.requestId))throw problem(400,'A request ID is required.');
      const receipt=s=>s.assistant?.[session.userId]?.receipts?.find(r=>r.id===body.requestId);
      // A retried utterance returns the original outcome instead of executing again.
      const prior=receipt(snapshot.state);
      if(prior)return json({...prior.response,replayed:true,view:project(snapshot.state,session)});
      if(!await demo.voiceQuota('assistant:'+session.tenantId+':'+session.userId,30))throw problem(429,'Too many requests. Try again shortly.');
      const ctx=assistantContext(snapshot.state,session,body.patientId);
      // Quota is charged only when the rules could not place the utterance and the model is actually called.
      // Same consent rule as transcription: a patient's words reach the provider only with monitoring consent.
      const consented=session.role!=='patient'||snapshot.state.patients.some(p=>p.id===session.patientId&&p.consent.monitoring);
      const model=planner&&consented&&assistantProvider(env)==='gemini'?async(...args)=>{
        if(!await demo.voiceQuota('interpret:'+session.tenantId+':'+session.userId,20)||(!live&&!await demo.voiceQuota('demo-interpret-global',120,3600000)))throw problem(429,'The language model limit was reached; try a simpler phrase.');
        return geminiModel(...args);
      }:null;
      const heard=await understand(body.text,ctx,{env,signal:req.signal,model});
      let current=snapshot;
      for(let i=0;i<4;i++){
        const again=receipt(current.state);
        if(again)return json({...again.response,replayed:true,view:project(current.state,session)});
        const {state:next,response}=respond(current.state,session,heard,{language:body.language,selectedPatientId:body.patientId,env,live});
        const memory=next.assistant[session.userId];
        memory.receipts=[...(memory.receipts||[]).slice(-19),{id:body.requestId,response}];
        if(await store.save(session.tenantId,current.revision,next))return json({...response,view:project(next,session)});
        current=await store.read(session.tenantId);
      }
      throw problem(409,'The workspace changed. Please say that again.');
    }
    if(path==='/api/voice/interpret'&&post){
      if(!planner)throw problem(503,'Task interpretation is not configured.');
      if(!ROLES.includes(session.role)||snapshot.state.synthetic!==true)throw problem(403,'Synthetic role workspace required.');
      if(!await demo.voiceQuota('interpret:'+session.tenantId+':'+session.userId,20))throw problem(429,'Too many care commands. Try again shortly.');
      if(!live&&!await demo.voiceQuota('demo-interpret-global',120,3600000))throw problem(429,'The demo has reached its hourly interpretation limit.');
      return json(await interpretCareTask(body,project(snapshot.state,session),env,req.signal));
    }
    if(path==='/api/voice/speak'&&post){
      if(!voiceOutput)throw problem(503,'Spoken replies require server configuration.');
      if(!ROLES.includes(session.role)||snapshot.state.synthetic!==true)throw problem(403,'Synthetic workspace required.');
      if(body.consent!==true)throw problem(403,'Allow OpenAI to generate the spoken reply.');
      if(!await demo.voiceQuota('speech:'+session.tenantId+':'+session.userId,20))throw problem(429,'Too many spoken replies. Try again shortly.');
      if(!live&&!await demo.voiceQuota('demo-speech-global',100,3600000))throw problem(429,'The spoken demo has reached its hourly limit.');
      return await renderSpeech(body,env,req.signal);
    }
    if(transcribing){
      if(!post)throw problem(405,'POST a recording to transcribe.');
      if(!hosted)throw problem(503,'Hosted dictation is unavailable.');
      if(!ROLES.includes(session.role)||snapshot.state.synthetic!==true)throw problem(403,'Synthetic role workspace required.');
      if(session.role==='patient'&&!snapshot.state.patients.some(p=>p.id===session.patientId&&p.consent.monitoring))throw problem(403,'Grant monitoring consent before sending patient speech.');
      return json(await transcribeRecording(req,env,async()=>{
        if(session.role==='patient'){
          const latest=await store.read(session.tenantId);
          if(!latest?.state.patients.some(p=>p.id===session.patientId&&p.consent.monitoring))throw problem(403,'Monitoring consent is required.');
        }
        if(!await demo.voiceQuota('dictation:'+session.tenantId+':'+session.userId))throw problem(429,'Too many recordings. Try again in a minute.');
        if(!live&&!await demo.voiceQuota('demo-dictation-global',40,3600000))throw problem(429,'Hosted demo transcription has reached its hourly limit.');
      }));
    }
    if(path==='/api/voice/session' && post){
      if(!voiceRealtime)throw problem(503,'Hosted voice is unavailable. Choose browser dictation.');
      const view=project(snapshot.state,session);
      if(session.role!=='patient'||!view.patients[0]?.consent.monitoring || !view.protocols.some(p=>p.status==='active' && Date.parse(p.endsAt)>Date.now()))throw problem(403,'Active, consented patient monitoring is required.');
      if(!['en','hi','bn'].includes(body.language))throw problem(400,'Unsupported language.');
      if(!await demo.voiceQuota(session.userId)) throw problem(429,'Too many voice requests. Try again in a minute.');
      try{return json(await createTranscriptionSession(body.language,env));}catch{throw problem(503,'Hosted transcription is currently unavailable.');}
    }
    if(path==='/api/action' && post){
      const key=req.headers.get('idempotency-key');
      if(key && !/^[a-zA-Z0-9_-]{8,100}$/.test(key))throw problem(400,'Invalid request key.');
      const signature=key?await hash(JSON.stringify(body)):null;
      let current=snapshot;
      for(let i=0;i<4;i++) {
        const prior=key&&current.state.requests?.find(r=>r.key===key&&r.user===session.userId);
        if(prior){
          if(prior.signature!==signature)throw problem(409,'That request key has already been used.');
          return json(project(current.state,session));
        }
        const next=execute(current.state,session,body);
        if(key)next.requests=[...(next.requests||[]).slice(-127),{key,user:session.userId,signature}];
        if(await store.save(session.tenantId,current.revision,next))return json(project(next,session));
        current=await store.read(session.tenantId);
      }
      throw problem(409,'The workspace changed. Refresh and try again.');
    }
    throw problem(404,'Endpoint unavailable.');
  }catch(e){return json({error:e.status?e.message:'The workspace could not complete this request.'},e.status||500);}
}
