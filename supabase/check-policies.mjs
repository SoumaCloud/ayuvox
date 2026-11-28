// Run with AYUVOX_PGLITE pointing at a locally installed @electric-sql/pglite/dist/index.js.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {seed,execute} from '../core/engine.mjs';

const {PGlite}=await import(process.env.AYUVOX_PGLITE || '@electric-sql/pglite');
const db=new PGlite();
const ids=['1','2','3','4','5','6'].map(n=>'00000000-0000-4000-8000-00000000000'+n);
const [t1,t2,doctor,patient,pharma,other]=ids;
try {
  // Minimal Supabase auth context for an isolated PostgreSQL instance.
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;`);
  for(const file of ['001_ayuvox.sql','002_clinical_inventory.sql']) await db.exec(await readFile(new URL('migrations/'+file,import.meta.url),'utf8'));
  await db.query('insert into auth.users select unnest($1::uuid[]) id',[ids.slice(2)]);
  for (const [id,t,role,p,ps] of [[doctor,t1,'doctor',null,['p1']],[patient,t1,'patient','p1',[]],[pharma,t1,'pharma',null,[]],[other,t2,'doctor',null,['p1','p2']]]){
    await db.query('insert into ayuvox_members values($1,$2,$3,$4,$5)',[id,t,role,p,ps]);
  }
  let data=seed();let revision=0;
  await db.exec('set role service_role');
  for(const t of [t1,t2])await db.query('insert into ayuvox_states(tenant_id,state,revision) values($1,$2::jsonb,0)',[t,JSON.stringify(data)]);
  const user=async id=>{await db.exec('reset role; set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);};
  const rows=async sql=>(await db.query(sql)).rows;
  const count=async t=>Number((await rows('select count(*) n from '+t))[0].n);
  const save=async()=>{await db.exec('reset role; set role service_role');await db.query('update ayuvox_states set state=$1::jsonb,revision=revision+1 where tenant_id=$2 and revision=$3',[JSON.stringify(data),t1,revision++]);};
  await user(doctor);
  assert.deepEqual(await rows('select id,tenant_id from ayuvox_patients'),[{id:'p1',tenant_id:t1}]);assert.ok(await count('ayuvox_edges')>0);
  assert.equal(await count('ayuvox_members'),1);
  for(const sql of ['select * from ayuvox_states',"update ayuvox_members set role='doctor'","delete from ayuvox_observations","insert into ayuvox_states default values"])await assert.rejects(db.query(sql),/permission denied/);
  const ds={userId:doctor,tenantId:t1,patientIds:['p1'],role:'doctor'},ps={userId:patient,tenantId:t1,patientId:'p1',role:'patient'};
  data=execute(data,ds,{type:'compile',patientId:'p1',instruction:'Monitor sleep.'});await save();
  await user(patient);assert.equal(await count('ayuvox_protocols'),1);assert.equal(await count('ayuvox_patients'),1);
  await user(pharma);
  for(const t of ['ayuvox_patients','ayuvox_protocols','ayuvox_medications','ayuvox_conversations','ayuvox_observations'])assert.equal(await count(t),0);
  const before=await rows("select id from ayuvox_concerns where patient_id='p1'");assert.equal(before.length,1);
  const c=data.concerns.find(c=>c.patientId==='p1'&&c.status==='reported');
  data=execute(data,ds,{type:'assign',concernId:c.id});await save();
  await user(pharma);assert.equal((await rows("select id from ayuvox_concerns where patient_id='p1'")).length,2);
  data=execute(data,ps,{type:'consent',patientId:'p1',monitoring:true,sharing:false});await save();
  await user(pharma);assert.equal((await rows("select id from ayuvox_concerns where patient_id='p1'")).length,0);
  data=execute(data,ds,{type:'enroll',name:'Synthetic New Patient',age:40,language:'en',condition:'Clinician example'});
  const enrolled=data.patients[0].id;
  data=execute(data,ds,{type:'lab',patientId:enrolled,name:'Blood glucose',value:105,unit:'mg/dL',source:'Fictional report',measuredAt:new Date().toISOString()});
  await save();await user(doctor);
  assert.ok((await rows('select id from ayuvox_patients')).some(r=>r.id===enrolled));
  assert.equal((await rows('select patient_id from ayuvox_measurements')).length,1);
  assert.equal(await count('ayuvox_inventory'),0);
  await user(patient);assert.equal(await count('ayuvox_measurements'),0);
  await user(pharma);assert.equal(await count('ayuvox_measurements'),0);assert.equal(await count('ayuvox_enrollments'),0);
  assert.equal(await count('ayuvox_inventory'),1);
  await assert.rejects(db.query('update ayuvox_inventory set quantity=0'),/permission denied/);
  await user(other);assert.deepEqual(await rows('select distinct tenant_id from ayuvox_conversations'),[{tenant_id:t2}]);
  await db.exec('reset role; set role anon');await assert.rejects(db.query('select * from ayuvox_patients'),/permission denied/);
  console.log('PostgreSQL migration, graph, role grants, tenant and patient isolation, case assignment, and consent revocation passed.');
} finally {await db.close();}
