function deny(message,status=403) {
  throw Object.assign(new Error(message),{status,statusCode:status});
}
function field(value,max,label) {
  if(typeof value!=='string'||!value.trim()||value.length>max) deny('Enter a valid '+label+'.',400);
  return value.trim();
}
function allowedCase(state,request,shared) {
  return state.concerns.some(c=>c.id===request.caseId && c.patientId===request.patientId && shared(state,c));
}
function programmeVisible(state,r,shared) {
  const patient=state.patients.find(p=>p.id===r.patientId);
  if(!patient?.consent.sharing || r.status==='withdrawn')return false;
  if(r.kind==='stock')return true;
  return r.direction!=='patient_to_doctor' && allowedCase(state,r,shared);
}
export function scopedRequests(state,actor,patientAccess,shared) {
  return (state.supportRequests||[]).filter(r=>actor.role==='pharma'?programmeVisible(state,r,shared):patientAccess(state,actor,r.patientId));
}
export function withdrawRequests(state,patientId,at) {
  for(const r of state.supportRequests||[]){
    if(r.patientId!==patientId||r.direction==='patient_to_doctor'||r.status==='withdrawn')continue;
    r.status='withdrawn';
    r.history.push({at,role:'patient',status:'withdrawn',note:'Programme sharing permission withdrawn.'});
  }
}
export function addRequest(state,actor,action,at,getPatient,shared) {
  const isStock=action.type==='stockEnquiry';
  const kind=isStock?'stock':'discussion';
  if(actor.role==='pharma' && isStock) deny('Use the programme inventory to look up stock.');
  const patient=actor.role==='pharma'?state.patients.find(p=>p.id===action.patientId):getPatient(state,actor,action.patientId);
  const direction=actor.role==='patient'&&!isStock?'patient_to_doctor':actor.role==='pharma'?'pharma_to_doctor':actor.role+'_to_pharma';
  if(!patient)deny('Request is outside the current workspace.');
  if(direction!=='patient_to_doctor'&&!patient.consent.sharing)deny('Programme sharing permission is required.');
  const r={id:crypto.randomUUID(),patientId:patient.id,kind,direction,status:'requested',at,history:[],synthetic:true};
  if(isStock) {
    const label=field(action.medication,200,'listed medicine');
    r.medication=patient.medications.find(m=>m.toLowerCase()===label.toLowerCase());
    if(!r.medication)deny('Choose a medicine on the patient’s existing list.',400);
    r.topic='Check availability of '+r.medication;
  } else {
    r.topic=field(action.topic,280,'discussion topic');
    if(direction==='patient_to_doctor'&&action.report)r.report=structuredClone(action.report);
    if(direction!=='patient_to_doctor'){
      r.caseId=action.caseId;
      if(!allowedCase(state,r,shared)||!state.concerns.some(c=>c.id===r.caseId && c.status!=='resolved'))deny('A currently assigned, consented programme case is required.');
    }
  }
  const queue=state.supportRequests??=[];
  const existing=queue.find(o=>o.patientId===patient.id&&o.kind===kind&&o.direction===direction&&o.caseId===r.caseId&&o.topic===r.topic&&['requested','acknowledged'].includes(o.status));
  const stock=isStock?state.inventory?.find(i=>i.name.toLowerCase()===r.medication.toLowerCase()):null;
  if(existing&&!stock){if(r.report){existing.report=r.report;existing.history.push({at,role:actor.role,status:existing.status,note:'Patient shared the current report with the clinician.'});}return;}
  const record=existing||r;
  if(!existing){
    queue.unshift(r);
    r.history.push({at,role:actor.role,status:'requested',note:r.topic});
  }
  if(stock){
    record.stockSnapshot={at,quantity:stock.quantity,unit:stock.unit};
    record.answer=stock.quantity>0?'In stock: '+stock.quantity+' '+stock.unit+' in the synthetic programme inventory.':'Out of stock in the synthetic programme inventory.';
    record.status='answered';
    record.history.push({at,role:'inventory',status:'answered',note:record.answer});
  }
}
export function replyToRequest(state,actor,action,at,getPatient,shared) {
  const r=(state.supportRequests||[]).find(r=>r.id===action.requestId);
  if(!r)deny('Request unavailable.',404);
  if(['pharma_to_doctor','patient_to_doctor'].includes(r.direction)){
    if(actor.role!=='doctor')deny('The assigned clinician must respond.');
    getPatient(state,actor,r.patientId);
  }else if(actor.role!=='pharma'||!programmeVisible(state,r,shared))deny('An authorized programme reviewer must respond.');
  if(!['requested','acknowledged'].includes(r.status))deny('The request is already closed.',409);
  const status=action.status;
  if(!['acknowledged','answered'].includes(status)||status===r.status)deny('Choose an available response.',409);
  const note=field(action.note,600,'reviewer response');
  r.status=status;
  if(status==='answered')r.answer=note;
  r.history.push({at,role:actor.role,status,note});
}
