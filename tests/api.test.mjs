import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {api} from '../server/api.mjs';
const origin='https://ayuvox.example';
const req=(path,method='GET',body,headers={})=>new Request(origin+'/api/'+path,{method,headers:{'Content-Type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)});

test('demo actions use same-origin JSON and stored idempotency keys; retries do not duplicate records',async()=>{
  const d=new DatabaseSync(':memory:');
  try{
    d.exec(await readFile(new URL('../drizzle/0000_demo.sql',import.meta.url),'utf8'));
    const env={DB:{prepare(sql){const statement=d.prepare(sql);return {bind(...values){return {
      first:()=>statement.get(...values),run:()=>({meta:statement.run(...values)})
    }}};}}};
    const post=(path,body,headers={})=>api(req(path,'POST',body,headers),env);
    assert.equal((await post('login',{role:'doctor'},{Origin:'https://other.example'})).status,403);
    assert.equal((await post('login',{role:'doctor'},{'Content-Type':'text/plain'})).status,415);
    const login=await post('login',{role:'doctor'},{Origin:origin});
    assert.equal(login.status,200);
    const session=login.headers.get('set-cookie');
    for(const flag of ['HttpOnly','SameSite=Strict','Secure'])assert.ok(session.includes(flag));
    const cookie={Cookie:session.split(';')[0]};
    const command={type:'compile',instruction:'Monitor sleep.',patientId:'p1'};
    const keyed={...cookie,'Idempotency-Key':'qa-contract-001'};
    const first=await post('action',command,keyed);
    assert.equal(first.status,200);
    const original=await first.json();
    const retry=await post('action',command,keyed);
    assert.equal(retry.status,200);
    assert.deepEqual((await retry.json()).protocols,original.protocols);
    assert.equal((await post('action',{...command,instruction:'Monitor mobility.'},keyed)).status,409);
    assert.equal((await post('action',{...command,instruction:'x'.repeat(40000)},cookie)).status,413);
    assert.equal((await post('voice/session',{language:'en'},cookie)).status,503);
    const switchRole=await post('login',{role:'pharma'},cookie);
    assert.equal(switchRole.status,200);
    assert.equal((await api(req('workspace','GET',undefined,cookie),env)).status,401);
  }finally{d.close()}
});
test('partial production configuration fails closed and a demo role cannot sign into configured Supabase',async()=>{
  assert.equal((await api(req('session'),{SUPABASE_URL:'https://db.example'})).status,503);
  const env={SUPABASE_URL:'https://db.example',SUPABASE_ANON_KEY:'public-synthetic-key',SUPABASE_SERVICE_ROLE_KEY:'private-synthetic-key'};
  const session=await api(req('session'),env),body=await session.json();
  assert.equal(body.mode,'supabase');assert.equal(body.role,null);
  const login=await api(req('login','POST',{role:'doctor'}),env);
  assert.equal(login.status,400);
  assert.equal((await api(req('workspace'),env)).status,401);
});

test('Supabase integration adapter derives role and tenant from membership on every request',async t=>{
  const clinic='30000000-0000-4000-8000-000000000001',userId='40000000-0000-4000-8000-000000000001';
  const {seed}=await import('../core/engine.mjs');
  const env={SUPABASE_URL:'https://synthetic-project.example',SUPABASE_ANON_KEY:'sb_publishable_example',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_example'};
  const state={...seed(),tenantId:clinic};
  const seen=[],membership={tenant_id:clinic,patient_id:'p1',patient_ids:[],role:'patient'};
  t.mock.method(globalThis,'fetch',async (input,init)=>{
    const u=new URL(input);seen.push(u.pathname);
    assert.equal(u.origin,env.SUPABASE_URL);
    const h=new Headers(init.headers);
    if(u.pathname.startsWith('/auth/')||u.pathname.endsWith('ayuvox_members')){
      assert.equal(h.get('apikey'),env.SUPABASE_ANON_KEY);
      if(!u.pathname.endsWith('token'))assert.equal(h.get('Authorization'),'Bearer synthetic-access');
    }else{assert.equal(h.get('apikey'),env.SUPABASE_SERVICE_ROLE_KEY);}
    if(u.pathname.endsWith('/token'))return Response.json({access_token:'synthetic-access',expires_in:3600});
    if(u.pathname.endsWith('/user'))return Response.json({id:userId,user_metadata:{role:'doctor',tenant_id:'other-clinic'}});
    if(u.pathname.endsWith('ayuvox_members')){assert.equal(u.searchParams.get('user_id'),'eq.'+userId);return Response.json([membership]);}
    if(u.pathname.endsWith('ayuvox_states')){assert.equal(u.searchParams.get('tenant_id'),'eq.'+clinic);return Response.json([{revision:0,state}]);}
    throw new Error('Unexpected integration request '+u.pathname);
  });
  const login=await api(req('login','POST',{email:'example@example.invalid',password:'fixture',role:'doctor'}),env);
  assert.equal(login.status,200);
  assert.equal((await login.json()).role,'patient');
  const cookie={Cookie:login.headers.get('set-cookie').split(';')[0]};
  const read=async()=>(await api(req('workspace','GET',undefined,cookie),env)).json();
  assert.deepEqual((await read()).patients.map(p=>p.id),['p1']);
  membership.role='pharma';membership.patient_id=null;
  const after=await read();
  assert.deepEqual(after.patients,[]);
  assert.deepEqual(after.observations,[]);
  assert.ok(seen.filter(p=>p.endsWith('ayuvox_members')).length>=3);
  assert.ok(!JSON.stringify(after).includes(env.SUPABASE_SERVICE_ROLE_KEY));
});
