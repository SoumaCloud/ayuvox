import test from 'node:test';
import assert from 'node:assert/strict';
import {seed,project,execute} from '../core/engine.mjs';
import {glucoseReading} from '../core/clinical-records.mjs';

const clinic='clinic-a';
const doctor={tenantId:clinic,role:'doctor',userId:'dr-a',patientIds:[]};
const outsider={...doctor,userId:'dr-b'};
const pharma={tenantId:clinic,userId:'case-a',role:'pharma'};
const actorFor=id=>({tenantId:clinic,userId:'person-a',role:'patient',patientId:id});
const enrollment={type:'enroll',name:'Synthetic Demo',age:51,language:'en',condition:'Doctor-stated example',medications:['Sample therapy A'],
  instruction:'Ask about blood sugar and sleep daily at six PM for thirty days in English. Flag concerns for clinician review.'};
const lab=(id,overrides={})=>({type:'lab',patientId:id,name:'HbA1c',value:6.2,unit:'%',source:'Synthetic lab S-4',measuredAt:'2026-03-04T10:00:00Z',...overrides});
function setup(){
  const state=execute({...seed(),tenantId:clinic},doctor,enrollment);
  const id=state.patients[0].id;
  return {state,id,patient:actorFor(id),plan:state.protocols[0]};
}

test('enroll and stage monitoring atomically under doctor ownership, consent stays with patient',()=>{
  const {state,id,plan,patient}=setup();
  assert.equal(id,plan.patientId);
  assert.deepEqual(plan.missing,[]);
  assert.ok(plan.questions.some(q=>q.topic==='glucose'));
  assert.equal(state.patients[0].condition,enrollment.condition);
  assert.deepEqual(project(state,doctor).patients.map(p=>p.id),[id]);
  assert.deepEqual(project(state,outsider).patients,[]);
  assert.deepEqual(project(state,patient).protocols,[]);
  assert.throws(()=>execute(state,doctor,{type:'approve',protocolId:plan.id}));
  assert.throws(()=>execute(state,patient,{...enrollment,name:'Another'}));
  assert.throws(()=>project(state,{...doctor,tenantId:'clinic-b'}));
  assert.throws(()=>execute(state,doctor,{...enrollment,instruction:('x').repeat(3001)}));
  assert.equal(state.patients.length,4);
  const edited=execute(state,doctor,{...enrollment,type:'editPatient',patientId:id,name:'Synthetic New Name',condition:'Updated clinical record'});
  assert.equal(edited.patients[0].id,id);
  assert.equal(edited.patients[0].profileHistory[0].previous.name,enrollment.name);
  assert.equal(edited.patients[0].consent.monitoring,false);
  assert.throws(()=>execute(state,outsider,{...enrollment,type:'editPatient',patientId:id}));
});

test('approved glucose check-in preserves source, ambiguous readings are retained solely in transcript',()=>{
  let {state,id,plan,patient}=setup();
  state=execute(state,patient,{type:'consent',patientId:id,monitoring:true,sharing:false});
  state=execute(state,doctor,{type:'approve',protocolId:plan.id});
  for(const answer of ['Not sure, maybe 180 mg/dL','My blood glucose was 112 mg/dL.']){
    state=execute(state,patient,{type:'conversation',patientId:id,protocolId:plan.id,language:'en',
      turns:[{question:plan.questions.find(q=>q.topic==='glucose').text,answer}]});
  }
  const view=project(state,doctor),[m]=view.measurements;
  assert.equal(view.measurements.length,1);
  assert.equal(view.conversations.length,2);
  assert.equal(m.value,112);
  assert.ok(view.observations.some(o=>o.id===m.observationId && o.quote===m.source));
  assert.ok(view.reports[0].measurementIds.includes(m.id));
  assert.match(view.reports[0].text,/112 mg\/dL/);
  for(const sample of ['My goal is 100 mg/dL','My reading was 90 to 130 mg/dL','-12 mg/dL','I did not take a reading','130','100 g/dL','My father had 130 mg/dL'])assert.equal(glucoseReading(sample),null,sample);
  assert.deepEqual(glucoseReading('৫.৬ mmol/L'),{value:5.6,unit:'mmol/L'});
  assert.deepEqual(glucoseReading('१२० mg/dL'),{value:120,unit:'mg/dL'});
  const correction={type:'correctMeasurement',measurementId:m.id,value:113,unit:m.unit,source:'I checked the displayed result.',measuredAt:m.measuredAt,reason:'Misread last digit'};
  assert.throws(()=>execute(state,doctor,correction));
  state=execute(state,patient,correction);
  const corrected=project(state,patient).measurements[0];
  assert.equal(corrected.revisions[0].source,m.source);
  assert.equal(corrected.value,113);
  assert.equal(corrected.canCorrect,true);
  assert.equal(project(state,doctor).measurements[0].canCorrect,false);
  assert.equal(project(state,doctor).observations.find(o=>o.id===m.observationId).quote,m.source);
  assert.equal(project(state,doctor).reports[0].measurementIds[0],m.id);
  assert.match(project(state,doctor).reports[0].text,/113 mg\/dL/);
  assert.deepEqual(project(state,pharma).measurements,[]);
});

test('reviewed labs and patient-entered readings preserve attribution and historical corrections',()=>{
  let {state,id,patient}=setup();
  state=execute(state,doctor,lab(id));
  const m=project(state,doctor).measurements[0];
  assert.equal(m.verification,'clinician-reviewed');
  assert.throws(()=>execute(state,patient,lab(id)));
  assert.throws(()=>execute(state,outsider,lab(id)));
  assert.throws(()=>execute(state,doctor,lab(id,{unit:'mmHg'})));
  assert.throws(()=>execute(state,doctor,lab(id,{measuredAt:'2999-01-01T00:00:00Z'})));
  const correction={type:'correctMeasurement',measurementId:m.id,value:6.3,unit:'%',measuredAt:m.measuredAt,source:'Synthetic lab corrected',reason:'Reviewed corrected report'};
  assert.throws(()=>execute(state,patient,correction));
  assert.throws(()=>execute(state,{...outsider,patientIds:[id]},correction));
  state=execute(state,doctor,correction);
  assert.throws(()=>execute(state,doctor,{...correction,value:6.5,expectedRevision:1}),/latest revision/);
  state=execute(state,doctor,{...correction,value:6.4,reason:'Final report supersedes preliminary result'});
  assert.deepEqual(project(state,patient).measurements[0].revisions.map(r=>r.value),[6.2,6.3]);
  const reading={...lab(id),type:'reading',value:106,unit:'mg/dL',source:'Synthetic home meter'};
  assert.throws(()=>execute(state,patient,reading));
  state=execute(state,patient,{type:'consent',patientId:id,sharing:false,monitoring:true});
  state=execute(state,patient,reading);
  const manual=project(state,patient).measurements.find(r=>r.verification==='patient-reported');
  assert.equal(manual.name,'Blood glucose');
  assert.ok(manual.canCorrect);
  assert.equal(manual.source,reading.source);
});

test('inventory permissions, movement ledger, low-stock threshold, old snapshots',()=>{
  let state={...seed(),tenantId:clinic};delete state.inventory;delete state.measurements;
  assert.deepEqual(project(state,doctor).measurements,[]);
  const item={type:'stockItem',name:'Synthetic masks',unit:'packs',reorderPoint:2};
  assert.throws(()=>execute(state,doctor,item));
  state=execute(state,pharma,item);
  const id=project(state,pharma).inventory[0].id;
  const move={type:'stockMove',itemId:id,delta:4,note:'Synthetic delivery'};
  state=execute(state,pharma,move); state=execute(state,pharma,{...move,delta:-2,note:'Programme issue'});
  assert.throws(()=>execute(state,pharma,{...move,delta:-3}));
  assert.throws(()=>execute(state,pharma,{...move,delta:1.2}));
  assert.throws(()=>execute(state,{...pharma,tenantId:'other'},move));
  state=execute(state,pharma,{type:'stockReorder',itemId:id,reorderPoint:3});
  const inventory=project(state,pharma).inventory[0];
  assert.equal(inventory.quantity,2);assert.equal(inventory.reorderPoint,3);
  assert.deepEqual(inventory.movements.map(m=>m.balance),[2,4]);
  assert.deepEqual(project(state,doctor).inventory,[]);
});
