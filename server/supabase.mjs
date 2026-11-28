import {seed} from '../core/engine.mjs';

export function problem(status,message) { return Object.assign(new Error(message),{status}); }

export function configured(env) {
  const keys=[env.SUPABASE_URL,env.SUPABASE_ANON_KEY,env.SUPABASE_SERVICE_ROLE_KEY];
  if(keys.some(Boolean) && !keys.every(Boolean)) throw problem(503,'Supabase configuration is incomplete.');
  return keys.every(Boolean);
}

export function supabase(env) {
  const origin = env.SUPABASE_URL.replace(/\/$/,'');
  if(!origin.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) throw problem(503,'Supabase requires a secure endpoint.');
  async function call(path, {method='GET',body,service=false,token,headers={}}={}) {
    const key=service ? env.SUPABASE_SERVICE_ROLE_KEY : env.SUPABASE_ANON_KEY;
    const h={apikey:key,'Content-Type':'application/json',...headers};
    if(token || key.startsWith('eyJ')) h.Authorization='Bearer '+(token || key);
    let res;
    try { res=await fetch(origin+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000),redirect:'error'}); }
    catch { throw problem(503,'The Supabase connection is unavailable.'); }
    if(!res.ok) {
      if(path.startsWith('/auth/v1/') && [400,401,403].includes(res.status)) throw problem(401,'Sign in with your workspace account.');
      if(res.status===429) throw problem(429,'Please wait before trying again.');
      throw problem(503,'The Supabase workspace could not complete this request.');
    }
    const txt=await res.text();
    return txt?JSON.parse(txt):null;
  }
  return {
    login(email,password) { return call('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}}); },
    logout(token) { return call('/auth/v1/logout?scope=local',{method:'POST',token}); },
    async identify(token) {
      const user=await call('/auth/v1/user',{token});
      const rows=await call('/rest/v1/ayuvox_members?select=tenant_id,role,patient_id,patient_ids&user_id=eq.'+encodeURIComponent(user.id),{token});
      if(!rows.length)return {userId:user.id,role:null,needsEnrollment:true};
      if(rows.length!==1) throw problem(403,'Your account needs an assigned Ayuvox membership.');
      const m=rows[0];
      return {userId:user.id,tenantId:m.tenant_id,role:m.role,patientId:m.patient_id,patientIds:m.patient_ids};
    },
    async enrollmentRpc(name,token,body) {
      try{return await call('/rest/v1/rpc/ayuvox_'+name,{method:'POST',token,body});}
      catch(e){if(e.status===503)throw problem(409,'Check the activation code, patient assignment and database setup.');throw e;}
    },
    async read(id) {
      const path='/rest/v1/ayuvox_states?select=revision,state&tenant_id=eq.'+encodeURIComponent(id);
      const rows=await call(path,{service:true});
      if(rows.length) return rows[0];
      // Concurrent first requests keep the first committed synthetic tenant.
      await call('/rest/v1/ayuvox_states?on_conflict=tenant_id',{method:'POST',body:{tenant_id:id,state:{...seed(),tenantId:id},revision:0},service:true,headers:{Prefer:'resolution=ignore-duplicates,return=minimal'}});
      return (await call(path,{service:true}))[0];
    },
    async save(id,revision,state) {
      const rows=await call('/rest/v1/ayuvox_states?tenant_id=eq.'+encodeURIComponent(id)+'&revision=eq.'+revision+'&select=revision',{method:'PATCH',body:{state,revision:revision+1},service:true,headers:{Prefer:'return=representation'}});
      return rows.length===1;
    }
  };
}
