import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {seed} from '../core/engine.mjs';
const {PGlite}=await import(process.env.AYUVOX_PGLITE||'@electric-sql/pglite');
const db=new PGlite();
try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated;`);
  for(const file of ['001_ayuvox.sql','002_clinical_inventory.sql','003_activation.sql'])await db.exec(await readFile(new URL('migrations/'+file,import.meta.url),'utf8'));
  const [clinic,doctor,user,other]=Array.from({length:4},()=>crypto.randomUUID());
  await db.query('insert into auth.users select unnest($1::uuid[])',[ [doctor,user,other] ]);
  await db.query("insert into ayuvox_members(user_id,tenant_id,role,patient_ids) values($1,$2,'doctor',array['p1'])",[doctor,clinic]);
  await db.query('insert into ayuvox_states(tenant_id,state) values($1,$2)',[clinic,JSON.stringify(seed())]);
  const assume=async id=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);};
  const code='a'.repeat(64), replacement='b'.repeat(64);
  await assume(doctor);
  await assert.rejects(db.query('select ayuvox_issue($1,$2)',['p2',code]));
  await db.query('select ayuvox_issue($1,$2)',['p1',code]);
  await db.query('select ayuvox_issue($1,$2)',['p1',replacement]);
  await assume(user);
  await assert.rejects(db.query('select ayuvox_redeem($1)',[code]));
  await db.query('select ayuvox_redeem($1)',[replacement]);
  assert.equal((await db.query('select patient_id from ayuvox_members')).rows[0].patient_id,'p1');
  await assume(other);await assert.rejects(db.query('select ayuvox_redeem($1)',[replacement]));
  assert.equal((await db.query('select * from ayuvox_members')).rows.length,0);
  console.log('Passed: authorized activation, replacement, single use, ownership and scoped patient membership.');
} finally {await db.close();}
