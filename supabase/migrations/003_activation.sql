begin;
create table public.ayuvox_activation (
  tenant_id uuid not null, patient_id text not null, code_hash text not null unique,
  expires_at timestamptz not null, primary key (tenant_id,patient_id),
  foreign key (tenant_id) references public.ayuvox_states(tenant_id) on delete cascade
);
alter table public.ayuvox_activation enable row level security;
revoke all on public.ayuvox_activation from public,anon,authenticated;
create function public.ayuvox_issue(target_patient text,code_hash text)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare m public.ayuvox_members; expiry timestamptz := now()+interval '1 hour';
begin
  select * into strict m from public.ayuvox_members where user_id=auth.uid() and role='doctor';
  if code_hash is null or code_hash !~ '^[a-f0-9]{64}$' or not exists(
    select 1 from public.ayuvox_states w cross join lateral jsonb_array_elements(w.state->'patients') p
    where w.tenant_id=m.tenant_id and p->>'id'=target_patient
    and (target_patient=any(m.patient_ids) or p->>'ownerId'=m.user_id::text)
  ) then raise exception 'Access denied'; end if;
  if exists(select 1 from public.ayuvox_members where tenant_id=m.tenant_id and role='patient' and patient_id=target_patient)
    then raise exception 'Account already linked'; end if;
  insert into public.ayuvox_activation values(m.tenant_id,target_patient,code_hash,expiry)
    on conflict(tenant_id,patient_id) do update set code_hash=excluded.code_hash,expires_at=excluded.expires_at;
  return expiry;
end $$;
create function public.ayuvox_redeem(code_hash text) returns boolean
language plpgsql security definer set search_path='' as $$
declare grant_row public.ayuvox_activation; subject uuid:=auth.uid();
begin
  if subject is null or exists(select from public.ayuvox_members where user_id=subject)
    then raise exception 'Account unavailable'; end if;
  delete from public.ayuvox_activation a where a.code_hash=$1 and expires_at>now() returning * into strict grant_row;
  if exists(select from public.ayuvox_members where tenant_id=grant_row.tenant_id and role='patient' and patient_id=grant_row.patient_id)
    then raise exception 'Account already linked'; end if;
  insert into public.ayuvox_members(user_id,tenant_id,role,patient_id) values(subject,grant_row.tenant_id,'patient',grant_row.patient_id);
  return true;
end $$;
revoke all on function public.ayuvox_issue(text,text),public.ayuvox_redeem(text) from public,anon;
grant execute on function public.ayuvox_issue(text,text),public.ayuvox_redeem(text) to authenticated;
commit;
