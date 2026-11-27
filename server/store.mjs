// Uses the same prepared-statement interface on local SQLite and hosted D1.
import {seed} from '../core/engine.mjs';

export function demoStore(db) {
  function statement(sql, ...args) { return db.prepare(sql).bind(...args); }
  return {
    async newWorkspace() {
      const id = crypto.randomUUID();
      await statement('INSERT INTO demo_workspaces VALUES (?,0,?)', id, JSON.stringify({...seed(),tenantId:id})).run();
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
      const row=await statement('SELECT revision,state FROM demo_workspaces WHERE id=?',id).first();
      return row && {...row,state:JSON.parse(row.state)};
    },
    async save(id,revision,state) {
      const r=await statement('UPDATE demo_workspaces SET revision=revision+1,state=? WHERE id=? AND revision=?',JSON.stringify(state),id,revision).run();
      return r.meta.changes===1;
    },
    async voiceQuota(subject) {
      const bucket=Math.floor(Date.now()/60000);
      const row=await statement('INSERT INTO voice_limits VALUES (?,?,1) ON CONFLICT(subject) DO UPDATE SET count=CASE WHEN bucket=excluded.bucket THEN count+1 ELSE 1 END,bucket=excluded.bucket RETURNING count',subject,bucket).first();
      return row.count<=10;
    }
  };
}
