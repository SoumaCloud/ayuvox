import test from 'node:test';
import assert from 'node:assert/strict';
import {seed,execute,project} from '../core/engine.mjs';
const fixture=()=>({...seed(),tenantId:'clinic-one'});
const doctor={role:'doctor',userId:'dr-a',tenantId:'clinic-one',patientIds:['p1']};
const patient={role:'patient',userId:'person-a',tenantId:'clinic-one',patientId:'p1'};
const pharma={role:'pharma',userId:'programme-a',tenantId:'clinic-one'};
const save={type:'saveClinicianNote',patientId:'p1',sourceText:'  Dictation: প্রথম line.\nLab value is uncertain.  ',text:'Reviewed wording.\nবার্তা।',reviewed:true};
test('reviewed note preserves the source verbatim, keeps the author and evidence, and exposes only approved wording to the patient',()=>{
  const state=fixture();
  assert.deepEqual(project(state,doctor).clinicianNotes,[]);
  const observation=state.observations.find(o=>o.patientId==='p1');
  const saved=execute(state,doctor,{...save,authorId:'impersonator',observationIds:[observation.id,observation.id]});
  const [note]=project(saved,doctor).clinicianNotes;
  assert.equal(note.authorId,doctor.userId);assert.equal(note.sourceText,save.sourceText);
  assert.equal(note.text,save.text);assert.equal(note.status,'reviewed');
  assert.deepEqual(note.observationIds,[observation.id]);assert.ok(note.id&&Number.isFinite(Date.parse(note.at)));
  const [shared]=project(saved,patient).clinicianNotes;
  assert.equal(shared.text,save.text);assert.equal(shared.id,note.id);
  assert.ok(!('sourceText' in shared)&&!('authorId' in shared));
  assert.equal(JSON.stringify(project(saved,patient)).includes('Lab value is uncertain'),false);
  assert.deepEqual(saved.observations,state.observations);assert.deepEqual(saved.measurements,state.measurements);
});
test('note creation requires explicit review and assigned doctor; programme access and another patient are excluded',()=>{
  const state=fixture(),saved=execute(state,doctor,save);
  for(const actor of [patient,pharma,{...doctor,patientIds:['p2']},{...doctor,tenantId:'another'}])
    assert.throws(()=>execute(state,actor,save),e=>e.status===403);
  for(const actor of [pharma,{...doctor,patientIds:['p2']},{...patient,patientId:'p2'}])
    assert.deepEqual(project(saved,actor).clinicianNotes,[]);
  for(const change of [{reviewed:false},{reviewed:'true'},{text:'   '},{sourceText:null},{sourceText:'x'.repeat(4001)},{observationIds:null}])
    assert.throws(()=>execute(state,doctor,{...save,...change}),e=>e.status===400);
  const cross=state.observations.find(o=>o.patientId==='p2').id;
  assert.throws(()=>execute(state,doctor,{...save,observationIds:[cross]}),e=>e.status===400);
  assert.equal(state.clinicianNotes,undefined);
  const unreviewed={...saved,clinicianNotes:[{...saved.clinicianNotes[0],status:'draft'}]};
  assert.deepEqual(project(unreviewed,patient).clinicianNotes,[]);
});
