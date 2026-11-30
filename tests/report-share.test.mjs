import test from 'node:test';
import assert from 'node:assert/strict';
import {seed,execute,project} from '../core/engine.mjs';
const doctor={role:'doctor',userId:'doctor-a',tenantId:'clinic-one',patientIds:['p1']};
const patient={role:'patient',userId:'patient-a',tenantId:'clinic-one',patientId:'p1'};
const pharma={role:'pharma',userId:'staff-a',tenantId:'clinic-one'};
const fixture=()=>({...seed(),tenantId:'clinic-one'});
test('patient confirms sharing an authoritative report with the assigned doctor; programme cannot read it',()=>{
 const state=execute(fixture(),patient,{type:'discussionRequest',patientId:'p1',topic:'Please review my report.',includeReport:true,report:{text:'Forged result',evidenceIds:['other-person']}});
 const request=project(state,doctor).supportRequests.find(r=>r.topic==='Please review my report.');
 assert.equal(request.report.patientId,'p1');assert.notEqual(request.report.text,'Forged result');
 assert.ok(request.report.evidenceIds.every(id=>state.observations.some(o=>o.id===id&&o.patientId==='p1')));
 assert.ok(!project(state,pharma).supportRequests.some(r=>r.id===request.id));
 assert.equal(project(state,patient).supportRequests.find(r=>r.id===request.id).report.text,request.report.text);
});
test('client-supplied report text and cross-patient attachments cannot bypass scope or confirmation',()=>{
 const state=execute(fixture(),patient,{type:'discussionRequest',patientId:'p1',topic:'A private question',report:{text:'Forged result'}});
 assert.equal(project(state,doctor).supportRequests.find(r=>r.topic==='A private question').report,undefined);
 assert.throws(()=>execute(state,patient,{type:'discussionRequest',patientId:'p2',topic:'Wrong record',includeReport:true}));
 assert.throws(()=>execute(state,doctor,{type:'discussionRequest',patientId:'p1',topic:'Share with programme',includeReport:true}));
});
