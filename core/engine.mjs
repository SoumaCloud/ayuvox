import {saveClinicianNote,visibleNotes} from './notes.mjs';
import {scopedRequests,addRequest,replyToRequest,withdrawRequests} from './support-requests.mjs';
import {enrollPatient,editPatient,reviewedLab,recordReading,correctMeasurement,canCorrect,captureGlucose,updateStock} from './clinical-records.mjs';
import {compile,compileSchedule} from './protocol.mjs';
import {concernLabel,reviewReasons} from './observations.mjs';
import {DAY} from './seed.mjs';
export {seed} from './seed.mjs';

const roles=['doctor','patient','pharma'];
const locales=['en','hi','bn'];
const transitions={assigned:'acknowledged',acknowledged:'in_review',in_review:'verification_pending'};
const now=()=>new Date().toISOString();
function fail(message,status=400){const e=new Error(message);e.status=status;e.statusCode=status;throw e;}
function check(session,state){
  if(!session?.userId || !session.tenantId || !roles.includes(session.role) || (state.tenantId && state.tenantId!==session.tenantId)) fail('Workspace access denied.',403);
}
function requireRole(s,role){if(s.role!==role)fail('This action needs a different workspace role.',403);}
function patientAccess(state,s,id){
  return s.role==='patient' ? s.patientId===id : s.role==='doctor' && ((s.patientIds??[s.patientId]).includes(id) || state.patients.some(p=>p.id===id && p.ownerId===s.userId));
}
function getPatient(state,s,id) {
  if(!patientAccess(state,s,id)) fail('Patient is outside this workspace.',403);
  const patient=state.patients.find(p=>p.id===id);
  if(!patient)fail('Patient unavailable.',404);
  return patient;
}
function object(a){if(!a||typeof a!=='object'||Array.isArray(a))fail('Expected an action object.');return a;}
function text(value,max,label){
  if(typeof value!=='string'||!value.trim()||value.length>max)fail('Enter a valid '+label+'.');
  return value.trim();
}
function getRow(rows,id) {
  const r=rows.find(r=>r.id===id);if(!r)fail('Record unavailable.',404);return r;
}
function shared(state,c){
  return c.kind!=='clinical' && ['assigned','acknowledged','in_review','verification_pending','resolved'].includes(c.status) && state.patients.some(p=>p.id===c.patientId && p.consent.sharing);
}
function weekly(patient,conversations,observations,concerns,measurements,asOf){
  const cutoff=asOf-7*DAY,previous=cutoff-7*DAY;
  const visits=conversations.filter(c=>c.patientId===patient.id);
  const recent=visits.filter(c=>Date.parse(c.at)>=cutoff);
  const prior=visits.filter(c=>Date.parse(c.at)>=previous&&Date.parse(c.at)<cutoff);
  const ids=new Set(recent.map(c=>c.id));
  const evidence=observations.filter(o=>ids.has(o.conversationId));
  const open=concerns.filter(c=>c.patientId===patient.id && c.status!=='resolved');
  const amended=new Set(measurements.filter(m=>m.revisions?.length).map(m=>m.observationId));
  const example=open.find(c=>!amended.has(c.observationId))?.evidence || evidence.find(o=>!amended.has(o.id))?.quote;
  const missedQuestions=recent.reduce((n,c)=>n+(c.unanswered?.length||0),0);
  const topics=[...new Set(evidence.map(o=>o.topic))].join(', ');
  const measured=measurements.filter(m=>m.patientId===patient.id && Date.parse(m.measuredAt)>=cutoff && Date.parse(m.measuredAt)<=asOf);
  const latestByType=new Map();
  for(const m of measured){const key=m.name.toLowerCase()+'|'+m.unit;if(!latestByType.has(key)) latestByType.set(key,m);}
  const readings=[...latestByType.values()].slice(0,4);
  const measurementText=readings.map(m=>' Latest '+m.name+' in this period: '+m.value+' '+m.unit+' ('+m.verification+').').join('');
  const report=patient.name+' completed '+recent.length+' check-ins in the last seven days, compared with '+prior.length+' in the preceding week. '+open.length+' concerns await follow-up.'+(topics?' Reported topics included '+topics+'.':'')+(missedQuestions?' '+missedQuestions+' approved questions were unanswered.':'')+(example?' The patient reported, “'+example+'”':'');
  return {patientId:patient.id,text:report+measurementText,measurementIds:readings.map(m=>m.id),evidenceIds:[...new Set([...(open[0]?[open[0].observationId]:[]),...evidence.map(o=>o.id)])],since:new Date(cutoff).toISOString(),completed:recent.length,previousCompleted:prior.length,openConcerns:open.length};
}
// India observes one offset all year; compute wall-clock slots independent of host TZ.
function scheduled(protocol,asOf,visits){
  const inactive={...protocol,nextCheckInAt:null,checkInStatus:'inactive'};
  if(protocol.status!=='active') return inactive;
  const timestamp=+new Date(asOf),end=Date.parse(protocol.endsAt),start=Date.parse(protocol.startsAt);
  if(end<=timestamp) return {...inactive,status:'ended'};
  const [hour,minute]=protocol.time.split(':').map(Number);
  const offset=330*60000,dayStart=Math.floor((timestamp+offset)/DAY)*DAY-offset;
  const today=dayStart+(hour*60+minute)*60000;
  const completed=visits.some(c=>c.protocolId===protocol.id && Date.parse(c.at)>=dayStart && Date.parse(c.at)<=timestamp);
  let due=today;
  if(completed || due<start) due+=DAY;
  const status=completed?'completed':timestamp<due?'upcoming':timestamp-due>=3600000?'overdue':'due';
  return {...protocol,nextCheckInAt:due<end?new Date(due).toISOString():null,checkInStatus:status};
}
function caseDetails(c){
  if(c.kind!=='safety')return c;
  return {...c,safetyDraft:{reporter:'Patient',patientReference:c.patientId,suspectedMedication:c.medication||'Unconfirmed',
    reportedExperience:c.evidence,recordedAt:c.at,sourceObservation:c.observationId,causality:'Unassessed',
    missing:['Event onset','Dose and timing','Clinician assessment',...(c.medication==='Unconfirmed'?['Suspected medication identity']:[])]}};
}
function latest(rows){return [...rows].sort((a,b)=>b.at.localeCompare(a.at));}
export function project(state,session,asOf=Date.now()){
  check(session,state);
  const pharma=session.role==='pharma';
  const concerns=latest(state.concerns.filter(c=>pharma?shared(state,c):patientAccess(state,session,c.patientId))).map(caseDetails);
  const patients=pharma?[]:state.patients.filter(p=>patientAccess(state,session,p.id));
  const select=rows=>pharma?[]:latest(rows.filter(r=>patientAccess(state,session,r.patientId)));
  const conversations=select(state.conversations),observations=select(state.observations);
  const protocols=select(state.protocols).filter(p=>session.role!=='patient'||p.status!=='draft').map(p=>scheduled(p,asOf,conversations));
  const measurements=(state.measurements||[]).filter(m=>patientAccess(state,session,m.patientId)).sort((a,b)=>b.measuredAt.localeCompare(a.measuredAt)||b.recordedAt.localeCompare(a.recordedAt)).map(m=>({...m,canCorrect:canCorrect(m,session),revision:m.revision||1,revisions:m.revisions||[]}));
  const clinicianNotes=visibleNotes(select(state.clinicianNotes||[]),session.role);
  const supportRequests=latest(scopedRequests(state,session,patientAccess,shared));
  const inventory=pharma?(state.inventory||[]):[];
  const reports=patients.map(p=>weekly(p,conversations,observations,concerns,measurements,+new Date(asOf)));
  const open=concerns.filter(c=>c.status!=='resolved');
  const briefing=pharma?{text:open.length+' shared support cases await follow-up.',evidenceIds:[]}:
    {text:'Across '+patients.length+' assigned patients, '+reports.reduce((n,r)=>n+r.completed,0)+' check-ins were recorded in the past seven days. '+open.length+' concerns remain open, including '+open.filter(c=>c.kind==='affordability').length+' medication access concerns.',evidenceIds:[...new Set(reports.flatMap(r=>r.evidenceIds))]};
  return structuredClone({role:session.role,patients,protocols,conversations,observations,concerns,measurements,inventory,supportRequests,clinicianNotes,reports,briefing,synthetic:true});
}
function compileDraft(state,s,a,at) {
  requireRole(s,'doctor');const patient=getPatient(state,s,a.patientId);
  const instruction=text(a.instruction,3000,'monitoring instruction');
  const draft=compile(instruction);
  const version=1+Math.max(0,...state.protocols.filter(p=>p.patientId===patient.id).map(p=>p.version));
  const plan={...draft,id:globalThis.crypto.randomUUID(),at,patientId:patient.id,instruction,version,status:'draft',createdBy:s.userId};
  state.protocols.unshift(plan);
  return plan;
}
function reschedule(state,s,a,at) {
  requireRole(s,'doctor');
  const plan=getRow(state.protocols,a.protocolId);
  getPatient(state,s,plan.patientId);
  if(!['active','paused'].includes(plan.status)||Date.parse(plan.endsAt)<=Date.parse(at))fail('Choose a current approved protocol.',409);
  const command=text(a.instruction,3000,'schedule instruction');
  const {time,missing}=compileSchedule(command);
  const version=1+Math.max(...state.protocols.filter(p=>p.patientId===plan.patientId).map(p=>p.version));
  const draft={...plan,id:globalThis.crypto.randomUUID(),version,time,missing,status:'draft',at,createdBy:s.userId,scheduleRevisionOf:plan.id,scheduleInstruction:command};
  delete draft.approvedBy;delete draft.approvedAt;
  state.protocols.unshift(draft);
}
function approve(state,s,a,at){
  requireRole(s,'doctor');const p=getRow(state.protocols,a.protocolId);
  const patient=getPatient(state,s,p.patientId);
  if(p.status!=='draft'||p.missing.length) fail('Only a complete draft can be approved.',409);
  const others=state.protocols.filter(x=>x.patientId===p.patientId&&x.id!==p.id);
  if(others.some(x=>x.version>p.version&&x.approvedAt))fail('A newer protocol has already been approved.',409);
  // A clinician may approve before the patient consents; the plan then activates only when monitoring consent is granted.
  if(!patient.consent.monitoring){
    if(a.pendingConsent!==true||p.scheduleRevisionOf)fail('Monitoring consent is required.',403);
    p.clinicianApproval={by:s.userId,at};return;
  }
  activate(state,p,s.userId,at);
}
function activate(state,p,by,at){
  const others=state.protocols.filter(x=>x.patientId===p.patientId&&x.id!==p.id);
  const source=p.scheduleRevisionOf?getRow(others,p.scheduleRevisionOf):null;
  if(source && (!['active','paused'].includes(source.status)||Date.parse(source.endsAt)<=Date.parse(at)))fail('The original protocol has changed or expired.',409);
  const inheritedStatus=source?.status;
  for(const x of others)if(['active','paused'].includes(x.status))x.status='superseded';
  delete p.clinicianApproval;
  Object.assign(p,{status:inheritedStatus||'active',approvedBy:by,approvedAt:at,startsAt:source?.startsAt||at,endsAt:source?.endsAt||new Date(Date.parse(at)+p.duration*DAY).toISOString()});
}
function control(state,s,a) {
  requireRole(s,'doctor');const p=getRow(state.protocols,a.protocolId),patient=getPatient(state,s,p.patientId);
  if(!['active','paused'].includes(p.status)||!['ended','paused','active'].includes(a.status)||p.status===a.status)fail('Invalid protocol change.',409);
  if(a.status==='active' && (!patient.consent.monitoring || Date.parse(p.endsAt)<=Date.now()))fail('An active, consented monitoring period is required.',409);
  p.status=a.status;
}
function record(state,s,a,at){
  requireRole(s,'patient');const patient=getPatient(state,s,a.patientId),p=getRow(state.protocols,a.protocolId);
  if(!patient.consent.monitoring || p.patientId!==patient.id || p.status!=='active' || Date.parse(p.endsAt)<=Date.parse(at))fail('An active approved protocol and monitoring consent are required.',403);
  if(!locales.includes(a.language))fail('Choose a supported language.');
  if(!Array.isArray(a.turns)||!a.turns.length||a.turns.length>p.questions.length)fail('Provide responses to the approved questions.');
  const answered=new Set();
  const turns=a.turns.map(t=>{
    object(t);const q=p.questions.find(q=>q.text===t.question);
    if(!q||answered.has(q.text))fail('Use each approved question once.');
    answered.add(q.text);return {question:q.text,answer:text(t.answer,1600,'patient answer'),topic:q.topic};
  });
  const conversation={id:globalThis.crypto.randomUUID(),patientId:patient.id,at,protocolId:p.id,protocolVersion:p.version,language:a.language,turns,unanswered:p.questions.filter(q=>!answered.has(q.text)).map(q=>q.text),synthetic:true};
  state.conversations.unshift(conversation);
  for(const turn of turns){
    const obs={id:globalThis.crypto.randomUUID(),patientId:patient.id,at,recordedAt:at,topic:turn.topic,quote:turn.answer,conversationId:conversation.id,protocolId:p.id,protocolVersion:p.version,verification:'patient-reported',synthetic:true};
    state.observations.unshift(obs);
    captureGlucose(state,obs,s);
    for(const kind of reviewReasons(turn.answer,turn.topic,p)){
      const existing=state.concerns.find(c=>c.patientId===patient.id&&c.kind===kind&&c.status!=='resolved' && c.evidence===turn.answer);
      if(existing){(existing.relatedObservationIds??=[]).push(obs.id);continue;}
      state.concerns.unshift({id:globalThis.crypto.randomUUID(),at,patientId:patient.id,kind,status:'reported',summary:concernLabel[kind],observationId:obs.id,evidence:obs.quote,
        // Patient may be discussing a different medication from the one in the care plan.
        medication:'Unconfirmed',assignee:'Clinician',priority:'clinician review',synthetic:true,
        history:[{at,status:'reported',note:'Patient statement queued for clinician review.',actor:'patient'}]});
    }
  }
}
function consent(state,s,a,at){
  requireRole(s,'patient');const p=getPatient(state,s,a.patientId);
  if(typeof a.monitoring!=='boolean'||typeof a.sharing!=='boolean')fail('Select both consent preferences.');
  if(!a.monitoring && state.telephoneGrant?.patientId===p.id){
    state.telephoneGrant=null;
    const run=state.telephoneRun;
    if(run && !['committed','declined','expired','failed','withdrawn','disconnected'].includes(run.phase)){
      run.phase='withdrawn';run.turns=[];delete run.pending;
    }
  }
  p.consent={monitoring:a.monitoring,sharing:a.sharing,updatedAt:at};
  if(!a.monitoring)for(const plan of state.protocols)if(plan.patientId===p.id&&plan.status==='active')plan.status='paused';
  // Newest clinician-approved draft starts once the patient grants monitoring consent.
  const approved=a.monitoring&&state.protocols.find(x=>x.patientId===p.id&&x.status==='draft'&&x.clinicianApproval&&!x.missing.length);
  if(approved&&!state.protocols.some(x=>x.patientId===p.id&&x.version>approved.version&&x.approvedAt))activate(state,approved,approved.clinicianApproval.by,at);
  if(!a.sharing)withdrawRequests(state,p.id,at);
  if(!a.sharing)for(const c of state.concerns)if(c.patientId===p.id&&['assigned','acknowledged','in_review','verification_pending'].includes(c.status)){
    c.status='reported';c.assignee='Clinician';c.history.push({at,status:'reported',note:'Sharing consent withdrawn.',actor:'patient'});
  }
}
function caseAction(state,s,a,at){
  const c=getRow(state.concerns,a.concernId);
  let next,note;
  if(a.type==='assign'){
    requireRole(s,'doctor');const p=getPatient(state,s,c.patientId);
    if(!p.consent.sharing||c.kind==='clinical')fail('Sharing is not authorized for this concern.',403);
    if(c.status!=='reported')fail('Only a reported concern can be assigned.',409);
    next='assigned';note='Clinician authorized the support programme to review this statement.';c.assignee='Support programme';
  } else {
    note=text(a.note,600,'review or verification note');next=a.status;
    if(s.role==='pharma'){
      if(!shared(state,c))fail('Case unavailable in this programme.',403);
      if(!transitions[c.status]||transitions[c.status]!==next)fail('Complete the next review step in order.',409);
    }else if(s.role==='patient'){
      getPatient(state,s,c.patientId);
      if(c.status!=='verification_pending'||!['resolved','reported'].includes(next))fail('Only a pending outcome can be verified or reopened.',409);
      c.assignee=next==='reported'?'Clinician':'Verified';
    }else{
      getPatient(state,s,c.patientId);
      if(c.kind!=='clinical'||c.status!=='reported'||next!=='verification_pending')fail('This case requires programme review or patient verification.',409);
      c.assignee='Patient';
    }
  }
  c.status=next;c.history.push({at,status:next,note,actor:s.role});
}
export function execute(current,session,action){
  check(session,current);object(action);
  const state=structuredClone(current),at=now();
  switch(action.type){
    case 'saveClinicianNote':{
      requireRole(session,'doctor');
      const patient=getPatient(state,session,action.patientId);
      saveClinicianNote(state,session,patient,action,at);break;
    }
    case 'enroll':{
      requireRole(session,'doctor');
      const patientId=enrollPatient(state,session,action,at);
      if(action.instruction!=null && action.instruction!==''){
        const plan=compileDraft(state,session,{patientId,instruction:action.instruction},at);
        if(action.approvePlan===true)approve(state,session,{protocolId:plan.id,pendingConsent:true},at);
      }
      break;
    }
    case 'editPatient':{
      requireRole(session,'doctor');const p=getPatient(state,session,action.patientId);
      editPatient(p,session,action,at);break;
    }
    case 'reading':{
      requireRole(session,'patient');const p=getPatient(state,session,action.patientId);
      if(!p.consent.monitoring)fail('Monitoring consent is required.',403);
      recordReading(state,session,action,at);break;
    }
    case 'correctMeasurement':{
      const m=getRow(state.measurements||[],action.measurementId);
      getPatient(state,session,m.patientId);correctMeasurement(m,session,action,at);break;
    }
    case 'lab':
      requireRole(session,'doctor');getPatient(state,session,action.patientId);
      reviewedLab(state,session,action,at);break;
    case 'stockEnquiry':case 'discussionRequest':{
      const request={...action,report:undefined};
      if(action.includeReport===true){
        requireRole(session,'patient');
        if(action.type!=='discussionRequest')fail('Reports can be attached only to a message for your clinician.',400);
        const patient=getPatient(state,session,action.patientId);
        request.report={...weekly(patient,state.conversations,state.observations,state.concerns,state.measurements||[],Date.parse(at)),generatedAt:at};
      }
      addRequest(state,session,request,at,getPatient,shared);break;
    }
    case 'supportReply':
      replyToRequest(state,session,action,at,getPatient,shared);break;
    case 'stockItem':case 'stockMove':case 'stockReorder':
      requireRole(session,'pharma');updateStock(state,session,action,at);break;
    case 'compile':compileDraft(state,session,action,at);break;
    case 'reschedule':reschedule(state,session,action,at);break;
    case 'approve':approve(state,session,action,at);break;
    case 'control':control(state,session,action);break;
    case 'conversation':record(state,session,action,at);break;
    case 'consent':consent(state,session,action,at);break;
    case 'assign':case 'transition':caseAction(state,session,action,at);break;
    default:fail('Unknown workspace action.');
  }
  return state;
}
