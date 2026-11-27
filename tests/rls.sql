begin;
-- Dedicated synthetic principals in the throwaway database.
insert into auth.users values
 ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'),
 ('00000000-0000-4000-8000-000000000003'),('00000000-0000-4000-8000-000000000004');
insert into ayuvox_members(user_id,tenant_id,role,patient_id,patient_ids) values
 ('00000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','doctor',null,'{p1}'),
 ('00000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000001','patient','p1','{}'),
 ('00000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-000000000001','pharma',null,'{}'),
 ('00000000-0000-4000-8000-000000000004','b0000000-0000-4000-8000-000000000002','doctor',null,'{p2}');
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
do $$ begin
  if (select count(*) from ayuvox_patients) <> 1 or not exists(select from ayuvox_patients where id='p1') then raise exception 'doctor roster isolation';end if;
  if (select count(*) from ayuvox_members) <> 1 then raise exception 'membership isolation';end if;
  if (select count(*) from ayuvox_protocols where status='draft')<>1 then raise exception 'clinician draft projection';end if;
  if not exists(select from ayuvox_edges where relation='DERIVED_FROM') then raise exception 'missing graph evidence';end if;
  if exists(select from ayuvox_edges where tenant_id<>'a0000000-0000-4000-8000-000000000001' or patient_id<>'p1') then raise exception 'graph leaks';end if;
  if exists(select from ayuvox_observations o where not exists(select from ayuvox_conversations c where c.id=o.conversation_id and c.patient_id=o.patient_id)) then raise exception 'broken evidence link';end if;
  begin perform count(*) from ayuvox_states;raise exception 'aggregate exposed';exception when insufficient_privilege then null;end;
  begin update ayuvox_patients set sharing=true;raise exception 'unrestricted clinical write';exception when insufficient_privilege then null;end;
  begin update ayuvox_members set role='doctor';raise exception 'editable membership';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
do $$ begin
  if (select count(*) from ayuvox_protocols where status='draft')<>0 then raise exception 'unapproved draft exposed';end if;
  if not exists(select from ayuvox_conversations) or exists(select from ayuvox_conversations where patient_id<>'p1' or tenant_id<>'a0000000-0000-4000-8000-000000000001') then raise exception 'patient transcript isolation';end if;
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000003';
do $$ begin
  if exists(select from ayuvox_patients) or exists(select from ayuvox_observations) or exists(select from ayuvox_medications) or exists(select from ayuvox_protocols) or exists(select from ayuvox_conversations) then raise exception 'programme clinical record access';end if;
  if (select count(*) from ayuvox_concerns)<>2 or exists(select from ayuvox_concerns where not shared_with_programme or tenant_id<>'a0000000-0000-4000-8000-000000000001') then raise exception 'programme case visibility';end if;
end $$;
set local role service_role;
update ayuvox_states set revision=revision+1,state=jsonb_set(state,'{patients,0,consent,sharing}','false') where tenant_id='a0000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$ begin
  if exists(select from ayuvox_concerns where patient_id='p1') or (select count(*) from ayuvox_concerns)<>1 then raise exception 'revoked consent still exposed';end if;
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000004';
do $$ begin
  if (select count(*) from ayuvox_patients)<>1 or not exists(select from ayuvox_patients where id='p2' and tenant_id='b0000000-0000-4000-8000-000000000002') then raise exception 'second clinic isolation';end if;
end $$;
set local role anon;
do $$ begin
  begin perform count(*) from ayuvox_concerns;raise exception 'anonymous concern access';exception when insufficient_privilege then null;end;
  begin perform count(*) from ayuvox_edges;raise exception 'anonymous graph access';exception when insufficient_privilege then null;end;
end $$;
rollback;
