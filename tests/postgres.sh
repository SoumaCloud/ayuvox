#!/usr/bin/env bash
# Runs only in a disposable database created by the current invocation.
# Configure libpq PGHOST/PGPORT/PGUSER if the local defaults do not apply.
set -eu -o pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
name="ayuvox_qa_$$_${RANDOM}"
createdb "$name"
trap 'dropdb "$name"' EXIT
sql=(psql -X -q --set ON_ERROR_STOP=1 --dbname "$name")
{
cat <<'SQL'
begin;
do $$ begin
  if not exists(select from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select from pg_roles where rolname='service_role') then create role service_role bypassrls; end if;
end $$;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated,service_role;
SQL
for migration in "$root"/supabase/migrations/*.sql; do
  sed -e '/^begin;$/d' -e '/^commit;$/d' "$migration"
done
node --input-type=module - "$root" <<'JS'
import { pathToFileURL } from 'node:url';
const {seed,execute}=await import(pathToFileURL(process.argv[2]+'/core/engine.mjs'));
const subject="00000000-0000-4000-8000-000000000001";
const a="a0000000-0000-4000-8000-000000000001";
const b="b0000000-0000-4000-8000-000000000002";
const state=execute(seed(),{role:'doctor',patientIds:['p1'],tenantId:a,userId:subject},{type:'compile',patientId:'p1',instruction:'Incomplete draft.'});
const quote=input=>"'"+input.replaceAll("'","''")+"'";
console.log('set local role service_role;');
for(const tenant of [a,b])console.log('insert into ayuvox_states(tenant_id,state) values ('+quote(tenant)+','+quote(JSON.stringify({...state,tenantId:tenant}))+');');
JS
echo "reset role;"
sed -e '/^begin;$/d' "$root/tests/rls.sql"
} | "${sql[@]}"
echo "PostgreSQL authorization and evidence checks passed."
