-- Apply to a dedicated Supabase project with the SQL editor or CLI migrations.
begin;
create table public.ayuvox_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tenant_id uuid not null,
  role text not null check (role in ('doctor','patient','pharma')),
  patient_id text,
  patient_ids text[] not null default '{}',
  check(role <> 'patient' or patient_id is not null)
);
create table public.ayuvox_states (
  tenant_id uuid primary key,
  state jsonb not null check(state->>'synthetic'='true'),
  revision integer not null default 0 check (revision>=0)
);
alter table public.ayuvox_states enable row level security;
alter table public.ayuvox_members enable row level security;
revoke all on public.ayuvox_states, public.ayuvox_members from public, anon, authenticated;
grant select,insert,update,delete on public.ayuvox_states, public.ayuvox_members to service_role;
grant select on public.ayuvox_members to authenticated;
create policy own_membership on public.ayuvox_members for select to authenticated using(user_id=(select auth.uid()));

-- Each immutable source snapshot and its relational indexes commit together.
create table public.ayuvox_patients (
  tenant_id uuid references public.ayuvox_states on delete cascade,
  id text, name text not null, monitoring boolean not null, sharing boolean not null,
  primary key(tenant_id,id)
);
create table public.ayuvox_medications (
  tenant_id uuid, patient_id text, name text,
  primary key(tenant_id,patient_id,name),
  foreign key(tenant_id,patient_id) references public.ayuvox_patients on delete cascade
);
create table public.ayuvox_protocols (
  tenant_id uuid, id text, patient_id text not null, version integer not null, status text not null,
  configuration jsonb not null,
  primary key(tenant_id,id), unique(tenant_id,patient_id,id), unique(tenant_id,patient_id,version),
  foreign key(tenant_id,patient_id) references public.ayuvox_patients on delete cascade
);
create unique index ayuvox_one_active on public.ayuvox_protocols(tenant_id,patient_id) where status='active';
create table public.ayuvox_conversations (
  tenant_id uuid, id text, patient_id text not null, protocol_id text not null,
  recorded_at timestamptz not null, language text not null, turns jsonb not null,
  primary key(tenant_id,id), unique(tenant_id,patient_id,id),
  foreign key(tenant_id,patient_id,protocol_id) references public.ayuvox_protocols(tenant_id,patient_id,id) on delete cascade
);
create table public.ayuvox_observations (
  tenant_id uuid, id text, patient_id text not null, conversation_id text not null,
  observed_at timestamptz not null, topic text not null, quote text not null, verification text not null,
  primary key(tenant_id,id), unique(tenant_id,patient_id,id),
  foreign key(tenant_id,patient_id,conversation_id) references public.ayuvox_conversations(tenant_id,patient_id,id) on delete cascade
);
create table public.ayuvox_concerns (
  tenant_id uuid, id text, patient_id text not null, observation_id text not null,
  kind text not null, status text not null, excerpt text not null, medication text not null,
  history jsonb not null, shared_with_programme boolean not null,
  primary key(tenant_id,id),
  foreign key(tenant_id,patient_id,observation_id) references public.ayuvox_observations(tenant_id,patient_id,id) on delete cascade
);
create index ayuvox_observation_time on public.ayuvox_observations(tenant_id,patient_id,observed_at desc);
create index ayuvox_visit_time on public.ayuvox_conversations(tenant_id,patient_id,recorded_at desc);
create index ayuvox_case_status on public.ayuvox_concerns(tenant_id,status);
create function public.ayuvox_index_state() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op='UPDATE' and (new.revision <> old.revision+1 or new.tenant_id<>old.tenant_id) then
    raise exception 'Invalid workspace revision or tenant';
  end if;
  delete from public.ayuvox_patients where tenant_id=new.tenant_id;
  insert into public.ayuvox_patients
    select new.tenant_id,p->>'id',p->>'name',(p->'consent'->>'monitoring')::boolean,(p->'consent'->>'sharing')::boolean
    from jsonb_array_elements(new.state->'patients') p;
  insert into public.ayuvox_medications
    select new.tenant_id,p->>'id',m.name from jsonb_array_elements(new.state->'patients') p
    cross join lateral jsonb_array_elements_text(p->'medications') m(name);
  insert into public.ayuvox_protocols
    select new.tenant_id,p->>'id',p->>'patientId',(p->>'version')::integer,p->>'status',p from jsonb_array_elements(new.state->'protocols') p;
  insert into public.ayuvox_conversations
    select new.tenant_id,c->>'id',c->>'patientId',c->>'protocolId',(c->>'at')::timestamptz,c->>'language',c->'turns'
    from jsonb_array_elements(new.state->'conversations') c;
  insert into public.ayuvox_observations
    select new.tenant_id,o->>'id',o->>'patientId',o->>'conversationId',(o->>'at')::timestamptz,o->>'topic',o->>'quote',o->>'verification'
    from jsonb_array_elements(new.state->'observations') o;
  insert into public.ayuvox_concerns
    select new.tenant_id,c->>'id',c->>'patientId',c->>'observationId',c->>'kind',c->>'status',c->>'evidence',c->>'medication',c->'history',
      p.sharing and c->>'kind' in ('affordability','safety') and c->>'status' in ('assigned','acknowledged','in_review','verification_pending','resolved')
    from jsonb_array_elements(new.state->'concerns') c join public.ayuvox_patients p on p.tenant_id=new.tenant_id and p.id=c->>'patientId';
  return new;
end $$;
revoke all on function public.ayuvox_index_state() from public,anon,authenticated;
create trigger ayuvox_index after insert or update on public.ayuvox_states for each row execute function public.ayuvox_index_state();

create function public.ayuvox_can_read(t uuid,p text) returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select 1 from public.ayuvox_members m where m.user_id=(select auth.uid()) and m.tenant_id=t and
      ((m.role='patient' and m.patient_id=p) or (m.role='doctor' and p=any(m.patient_ids))));
$$;
revoke all on function public.ayuvox_can_read(uuid,text) from public,anon;
grant execute on function public.ayuvox_can_read(uuid,text) to authenticated,service_role;
do $$
declare t text;
begin
  foreach t in array array['ayuvox_patients','ayuvox_medications','ayuvox_protocols','ayuvox_conversations','ayuvox_observations','ayuvox_concerns'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('grant select,insert,update,delete on public.%I to service_role',t);
    execute format('create policy patient_access on public.%I for select to authenticated using(public.ayuvox_can_read(tenant_id,%I))',t,case when t='ayuvox_patients' then 'id' else 'patient_id' end);
  end loop;
end $$;
-- Patients receive only reviewed protocols. The restrictive policy also applies to direct Data API reads.
create policy hide_draft on public.ayuvox_protocols as restrictive for select to authenticated using
 (status<>'draft' or exists(select 1 from public.ayuvox_members m where m.role='doctor' and m.user_id=(select auth.uid()) and m.tenant_id=ayuvox_protocols.tenant_id));
create policy programme_cases on public.ayuvox_concerns for select to authenticated using(shared_with_programme and exists(
  select 1 from public.ayuvox_members m where m.user_id=(select auth.uid()) and m.role='pharma' and m.tenant_id=ayuvox_concerns.tenant_id
));
create view public.ayuvox_edges with (security_invoker=true) as
 select tenant_id, patient_id, 'patient:'||patient_id as source,'HAS_MEDICATION'::text as relation,'medication:'||name as target from public.ayuvox_medications
 union all select tenant_id,patient_id,'patient:'||patient_id,'HAS_PROTOCOL','protocol:'||id from public.ayuvox_protocols
 union all select tenant_id,patient_id,'conversation:'||id,'EXECUTED_PROTOCOL','protocol:'||protocol_id from public.ayuvox_conversations
 union all select tenant_id,patient_id,'observation:'||id,'DERIVED_FROM','conversation:'||conversation_id from public.ayuvox_observations
 union all select tenant_id,patient_id,'concern:'||id,'SUPPORTED_BY','observation:'||observation_id from public.ayuvox_concerns;
revoke all on public.ayuvox_edges from public,anon,authenticated;
grant select on public.ayuvox_edges to authenticated,service_role;
commit;
