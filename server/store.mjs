// Uses the same prepared-statement interface on local SQLite and hosted D1.
import {addSunitaDemo} from '../core/sunita-demo.mjs';
import {seed} from '../core/engine.mjs';

export function demoStore(db) {
  function statement(sql, ...args) { return db.prepare(sql).bind(...args); }
  return {
    async newWorkspace() {
      const id = crypto.randomUUID();
      const state={...seed(),tenantId:id};
      addSunitaDemo(state);
      await statement('INSERT INTO demo_workspaces VALUES (?,0,?)', id, JSON.stringify(state)).run();
      return id;
    },
    async session(digest) {
      return statement('SELECT workspace,role FROM demo_sessions WHERE digest=? AND expires>?',digest,Date.now()).first();
    },
    async saveSession(digest,workspace,role) {
      await statement('INSERT INTO demo_sessions VALUES (?,?,?,?)',digest,workspace,role,Date.now()+7*86400000).run();
    },
    async logout(digest) { await statement('DELETE FROM demo_sessions WHERE digest=?',digest).run(); },
    async read(id) {
      for(let i=0;i<5;i++){
        const row=await statement('SELECT revision,state FROM demo_workspaces WHERE id=?',id).first();
        if(!row)return null;
        const state=JSON.parse(row.state);
        if(!addSunitaDemo(state))return {revision:row.revision,state};
        const changed=await statement('UPDATE demo_workspaces SET revision=revision+1,state=? WHERE id=? AND revision=?',JSON.stringify(state),id,row.revision).run();
        if(changed.meta.changes===1)return {revision:row.revision+1,state};
      }
      throw Object.assign(new Error('The demo workspace changed. Try again.'),{status:409});
    },
    async save(id,revision,state) {
      const r=await statement('UPDATE demo_workspaces SET revision=revision+1,state=? WHERE id=? AND revision=?',JSON.stringify(state),id,revision).run();
      return r.meta.changes===1;
    },
    async voiceQuota(subject,limit=10,windowMs=60000) {
      const bucket=Math.floor(Date.now()/windowMs);
      const row=await statement('INSERT INTO voice_limits VALUES (?,?,1) ON CONFLICT(subject) DO UPDATE SET count=CASE WHEN bucket=excluded.bucket THEN count+1 ELSE 1 END,bucket=excluded.bucket RETURNING count',subject,bucket).first();
      return row.count<=limit;
    }
  };
}
