// Identity, role and patient access are checked by the orchestrator before these writes.
function invalid(message) {
  const error = new Error(message);
  error.status = error.statusCode = 400;
  throw error;
}
function field(value, max, label) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) invalid('Enter a valid ' + label + '.');
  return value.trim();
}
function optionalField(value, max, label) {
  return value == null || value === '' ? '' : field(value, max, label);
}
function patientFields(action) {
  const name = field(action.name, 100, 'synthetic patient name');
  if (!Number.isInteger(action.age) || action.age < 0 || action.age > 125) invalid('Enter an age between 0 and 125.');
  if (!['en','hi','bn'].includes(action.language)) invalid('Choose a supported language.');
  const medicines = action.medications ?? [];
  if (!Array.isArray(medicines) || medicines.length > 40) invalid('Enter a list of up to 40 medications.');
  return {
    name, initials: name.split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]).join('').toLocaleUpperCase(),
    age:action.age, language:action.language, condition:optionalField(action.condition,480,'clinician-stated condition'),
    medications:[...new Set(medicines.map(m=>field(m,200,'medication description')))]
  };
}
export function editPatient(patient,actor,action,at) {
  const fields=patientFields(action);
  const previous=Object.fromEntries(Object.keys(fields).map(k=>[k,structuredClone(patient[k]??'')]));
  (patient.profileHistory??=[]).push({at,actorId:actor.userId,previous});
  Object.assign(patient, fields);
}
export function enrollPatient(state, actor, action, at) {
  const patient={...patientFields(action),id:crypto.randomUUID(),synthetic:true,consent:{monitoring:false,sharing:false},ownerId:actor.userId,enrolledAt:at};
  state.patients.unshift(patient);
  return patient.id;
}
function glucoseUnit(unit) {
  const compact=unit.toLowerCase().replace(/\s/g,'');
  if (['mg/dl','mgperdl','milligramsperdeciliter','milligramsperdecilitre'].includes(compact)) return 'mg/dL';
  if (['mmol/l','mmolperl','millimolesperliter','millimolesperlitre'].includes(compact)) return 'mmol/L';
  return null;
}
function measurementFields(action,at) {
  let name=field(action.name,100,'measurement name'), unit=field(action.unit,40,'measurement unit');
  const source=field(action.source,280,'source reference');
  if (!Number.isFinite(action.value) || Math.abs(action.value)>Number.MAX_SAFE_INTEGER) invalid('Enter a finite numeric result.');
  if (/^(?:(?:fasting|random|postprandial|capillary|serum|plasma) )?(?:blood )?(?:glucose|sugar)$/i.test(name)) {
    if (/^(?:blood )?(?:glucose|sugar)$/i.test(name)) name='Blood glucose';
    unit=glucoseUnit(unit);
    if (!unit || action.value < 0) invalid('Use a nonnegative glucose result with mg/dL or mmol/L.');
  }
  if (/^(?:hba1c|hemoglobin a1c|a1c)$/i.test(name)) {
    name='HbA1c';
    if (!['%','mmol/mol'].includes(unit) || action.value<0) invalid('Use a nonnegative HbA1c result with % or mmol/mol.');
  }
  if (typeof action.measuredAt!=='string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/i.test(action.measuredAt)) invalid('Give the measurement time with its timezone.');
  const time=Date.parse(action.measuredAt);
  if (!Number.isFinite(time) || time>Date.parse(at)) invalid('Choose a measurement time in the past or present.');
  return {name,value:action.value,unit,source,measuredAt:new Date(time).toISOString(),recordedAt:at};
}
export function reviewedLab(state,actor,action,at) {
  const fields=measurementFields(action,at);
  (state.measurements??=[]).unshift({id:crypto.randomUUID(),patientId:action.patientId,...fields,
    verification:'clinician-reviewed',reviewerId:actor.userId,observationId:null,synthetic:true,revisions:[]});
}
export function recordReading(state,actor,action,at) {
  const fields=measurementFields({...action,name:'Blood glucose'},at);
  (state.measurements??=[]).unshift({id:crypto.randomUUID(),patientId:actor.patientId,...fields,
    verification:'patient-reported',reportedBy:actor.userId,observationId:null,synthetic:true,revisions:[]});
}
export function canCorrect(m,actor) {
  return m.verification==='clinician-reviewed'
    ? actor.role==='doctor' && m.reviewerId===actor.userId
    : actor.role==='patient' && actor.patientId===m.patientId && (!m.reportedBy || m.reportedBy===actor.userId);
}
export function correctMeasurement(m,actor,action,at) {
  if(!canCorrect(m,actor)){const e=new Error('Only the original reviewer or reporting patient can correct this result.');e.status=e.statusCode=403;throw e;}
  if(action.expectedRevision!=null && action.expectedRevision!==(m.revision||1)){
    const error=new Error('This result has changed. Review the latest revision before correcting it.');
    error.status=error.statusCode=409;throw error;
  }
  const reason=field(action.reason,300,'correction reason');
  const fields=measurementFields({...action,name:m.name},at);
  if(m.value===fields.value && m.unit===fields.unit && m.source===fields.source && m.measuredAt===fields.measuredAt)invalid('Change a result field before submitting a correction.');
  const keys=['id','value','unit','source','measuredAt','recordedAt','reason','actorId','observationId'];
  const old=Object.fromEntries(keys.filter(k=>m[k]!=null).map(k=>[k,m[k]]));
  (m.revisions??=[]).push({...old,actorId:old.actorId || m.reviewerId || m.reportedBy || m.patientId});
  Object.assign(m,fields,{reason,actorId:actor.userId,revision:m.revisions.length+1});
}
// Match a single affirmed meter reading. Preserve all other utterances solely as evidence.
// Keeping an explicit grammar avoids mistaking a previous reading, goal, or dose for a measurement.
export function glucoseReading(answer) {
  const text=answer.trim().replace(/[০-৯]/g,d=>String(d.charCodeAt(0)-0x09e6)).replace(/[०-९]/g,d=>String(d.charCodeAt(0)-0x0966));
  const pattern=/^(?:(?:(?:today|this morning)[, ]+)?(?:my |the )?(?:(?:blood )?(?:glucose|sugar)|meter|reading)(?: (?:reading|level))?(?: (?:today|this morning))? (?:was|is|reads?|showed|shows) |(?:it (?:is|was)|i (?:got|measured)) |(?:আজ |আজকে )?(?:আমার )?(?:রক্তে |রক্তের )?(?:শর্করা|সুগার|ব্লাড সুগার|গ্লুকোজ)(?: ছিল)? |(?:आज )?(?:मेरा |मेरी )?(?:ब्लड शुगर|शुगर|ग्लूकोज)(?: रीडिंग)? )?(\d+(?:\.\d+)?)\s*(mg\s*\/\s*dl|mmol\s*\/\s*l|milligrams per decilit(?:er|re)|millimoles per lit(?:er|re)|मिलीग्राम प्रति डेसीलीटर|মিলিগ্রাম প্রতি ডেসিলিটার)(?: (?:today|this morning|था|थी|है|ছিল))?[.!।]?$/iu;
  const match=text.match(pattern);
  if(!match) return null;
  const value=Number(match[1]);
  if(!Number.isFinite(value)||value>Number.MAX_SAFE_INTEGER) return null;
  const unit=glucoseUnit(match[2])||'mg/dL';
  return {value,unit};
}
export function captureGlucose(state,obs,actor) {
  if (obs.topic!=='glucose') return;
  const reading=glucoseReading(obs.quote);
  if(!reading) return;
  (state.measurements??=[]).unshift({id:crypto.randomUUID(),patientId:obs.patientId,name:'Blood glucose',...reading,
    source:obs.quote,measuredAt:obs.at,recordedAt:obs.recordedAt,timeBasis:'reported-at-check-in',verification:'patient-reported',
    observationId:obs.id,conversationId:obs.conversationId,reportedBy:actor.userId,synthetic:true,revisions:[]});
}
function count(value,label,allowNegative=false) {
  if(!Number.isSafeInteger(value)||(!allowNegative && value<0)||Math.abs(value)>1000000000) invalid('Enter a whole '+label+' within the supported range.');
  return value;
}
export function updateStock(state,actor,action,at) {
  const items=state.inventory??=[];
  if(action.type==='stockItem'){
    const name=field(action.name,120,'inventory item name'),unit=field(action.unit,28,'stock unit');
    if(items.some(i=>i.name.toLowerCase()===name.toLowerCase() && i.unit.toLowerCase()===unit.toLowerCase())) invalid('This item and unit are already in inventory.');
    items.push({id:crypto.randomUUID(),name,unit,quantity:0,reorderPoint:count(action.reorderPoint,'reorder point'),movements:[],createdAt:at});
    return;
  }
  const item=items.find(i=>i.id===action.itemId);
  if(!item) invalid('Inventory item unavailable.');
  if(action.type==='stockReorder'){item.reorderPoint=count(action.reorderPoint,'reorder point');return;}
  const delta=count(action.delta,'stock movement',true);
  if(delta===0) invalid('Enter a nonzero stock movement.');
  const quantity=item.quantity+delta;
  if(quantity<0) invalid('Insufficient stock for this issue.');
  count(quantity,'resulting quantity');
  const note=field(action.note,280,'movement reference');
  item.quantity=quantity;
  item.movements.unshift({id:crypto.randomUUID(),at,delta,balance:quantity,note,actorId:actor.userId});
}
