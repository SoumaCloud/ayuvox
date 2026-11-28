begin;

-- These projections supplement the original graph. Existing snapshots without
-- the new collections remain valid and acquire empty projections.
create table public.ayuvox_enrollments (
  tenant_id uuid, patient_id text, clinician_id text not null,
  condition text not null, enrolled_at timestamptz not null,
  primary key(tenant_id,patient_id),
  foreign key(tenant_id,patient_id) references public.ayuvox_patients(tenant_id,id) on delete cascade
);
create table public.ayuvox_measurements (
  tenant_id uuid, id text, patient_id text not null, name text not null, value numeric not null,
  unit text not null, source text not null, measured_at timestamptz not null, recorded_at timestamptz not null,
  verification text not null check(verification in ('patient-reported','clinician-reviewed')),
  observation_id text, revisions jsonb not null,
  primary key(tenant_id,id),
  foreign key(tenant_id,patient_id) references public.ayuvox_patients(tenant_id,id) on delete cascade,
  foreign key(tenant_id,patient_id,observation_id) references public.ayuvox_observations(tenant_id,patient_id,id) on delete cascade
);
create index ayuvox_measurement_history on public.ayuvox_measurements(tenant_id,patient_id,name,unit,measured_at desc);
create table public.ayuvox_inventory (
  tenant_id uuid references public.ayuvox_states on delete cascade,
  id text, name text not null, unit text not null, quantity integer not null check(quantity>=0),
  reorder_point integer not null check(reorder_point>=0), movements jsonb not null,
  primary key(tenant_id,id), unique(tenant_id,name,unit)
);
alter table public.ayuvox_enrollments enable row level security;
alter table public.ayuvox_measurements enable row level security;
alter table public.ayuvox_inventory enable row level security;
revoke all on public.ayuvox_enrollments,public.ayuvox_measurements,public.ayuvox_inventory from public,anon,authenticated;
grant select on public.ayuvox_enrollments,public.ayuvox_measurements,public.ayuvox_inventory to authenticated;
grant select,insert,update,delete on public.ayuvox_enrollments,public.ayuvox_measurements,public.ayuvox_inventory to service_role;

-- This policy does not itself depend on ayuvox_can_read, avoiding RLS recursion.
create policy own_enrollment on public.ayuvox_enrollments for select to authenticated using(
  exists(select 1 from public.ayuvox_members m where m.user_id=(select auth.uid()) and m.tenant_id=ayuvox_enrollments.tenant_id and
    ((m.role='doctor' and (m.user_id::text=clinician_id or ayuvox_enrollments.patient_id=any(m.patient_ids))) or
     (m.role='patient' and m.patient_id=ayuvox_enrollments.patient_id)))
);
create or replace function public.ayuvox_can_read(t uuid,p text) returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select 1 from public.ayuvox_members m where m.user_id=(select auth.uid()) and m.tenant_id=t and
    ((m.role='patient' and m.patient_id=p) or (m.role='doctor' and (p=any(m.patient_ids) or exists
      (select 1 from public.ayuvox_enrollments e where e.tenant_id=t and e.patient_id=p and e.clinician_id=m.user_id::text)))));
$$;
create policy readable_result on public.ayuvox_measurements for select to authenticated using(public.ayuvox_can_read(tenant_id,patient_id));
create policy programme_inventory on public.ayuvox_inventory for select to authenticated using(exists(
  select 1 from public.ayuvox_members m where m.user_id=(select auth.uid()) and m.tenant_id=ayuvox_inventory.tenant_id and m.role='pharma'
));

create function public.ayuvox_project_records(t uuid,s jsonb) returns void language plpgsql set search_path='' as $$
begin
  delete from public.ayuvox_enrollments where tenant_id=t;
  insert into public.ayuvox_enrollments
    select t,p->>'id',p->>'ownerId',coalesce(p->>'condition',''),(p->>'enrolledAt')::timestamptz
    from jsonb_array_elements(s->'patients') p where p->>'ownerId' is not null;
  delete from public.ayuvox_measurements where tenant_id=t;
  insert into public.ayuvox_measurements
    select t,m->>'id',m->>'patientId',m->>'name',(m->>'value')::numeric,m->>'unit',m->>'source',
      (m->>'measuredAt')::timestamptz,(m->>'recordedAt')::timestamptz,m->>'verification',m->>'observationId',coalesce(m->'revisions','[]'::jsonb)
    from jsonb_array_elements(s->'measurements') m;
  delete from public.ayuvox_inventory where tenant_id=t;
  insert into public.ayuvox_inventory
    select t,i->>'id',i->>'name',i->>'unit',(i->>'quantity')::integer,(i->>'reorderPoint')::integer,i->'movements'
    from jsonb_array_elements(s->'inventory') i;
end $$;
create function public.ayuvox_index_records() returns trigger language plpgsql set search_path='' as $$
begin perform public.ayuvox_project_records(new.tenant_id,new.state);return new;end $$;
revoke all on function public.ayuvox_project_records(uuid,jsonb),public.ayuvox_index_records() from public,anon,authenticated;
grant execute on function public.ayuvox_project_records(uuid,jsonb) to service_role;
-- PostgreSQL orders same-event triggers by name. Base patient and conversation rows must exist first.
create trigger ayuvox_index_records after insert or update on public.ayuvox_states for each row execute function public.ayuvox_index_records();
select public.ayuvox_project_records(tenant_id,state) from public.ayuvox_states;
commit;
