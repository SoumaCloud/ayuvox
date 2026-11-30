// Source dictation is never normalized or reused as clinical observations.
function invalid(message) {
  throw Object.assign(new Error(message), {status:400});
}

function verbatim(value, label) {
  if (typeof value!=='string' || !value.trim() || value.length>4000)
    invalid('Provide '+label+' in 1 to 4,000 characters.');
  return value;
}

// The orchestrator verifies the doctor and their patient assignment before calling this.
export function saveClinicianNote(state, actor, patient, action, at) {
  if (action.reviewed!==true) invalid('Review the report before saving it.');
  const sourceText=verbatim(action.sourceText,'the original dictation');
  const text=verbatim(action.text,'the reviewed report');
  const ids=action.observationIds===undefined ? [] : action.observationIds;
  if (!Array.isArray(ids) || ids.length>32 || ids.some(id=>typeof id!=='string' || !id || id.length>128))
    invalid('Choose up to 32 source observations from this patient.');
  const observationIds=[...new Set(ids)];
  const valid=new Set(state.observations.filter(o=>o.patientId===patient.id).map(o=>o.id));
  if (!observationIds.every(id=>valid.has(id)))
    invalid('A source observation is unavailable for this patient.');
  (state.clinicianNotes??=[]).unshift({
    id:crypto.randomUUID(),patientId:patient.id,at,authorId:actor.userId,
    status:'reviewed',sourceText,text,observationIds
  });
}

// Whitelist fields returned to the patient, including only the clinician-approved wording.
export function visibleNotes(scoped, role) {
  return scoped.filter(note=>note.status==='reviewed').map(note=>{
    const {id,patientId,at,status,text,observationIds}=note;
    const reviewed={id,patientId,at,status,text,observationIds};
    return role==='doctor' ? {...reviewed,sourceText:note.sourceText,authorId:note.authorId} : reviewed;
  });
}
