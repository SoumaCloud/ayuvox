# Synthetic workspace persistence

The server owns workspace writes. In Supabase mode, a verified Auth user maps to an administrator-provisioned row in `ayuvox_members`. Keep the service-role secret on the server. User-editable account metadata has no authority over tenant, role, or patient assignments. A tenant represents one clinic with one support programme in this prototype.

Apply `supabase/migrations/001_ayuvox.sql` to a dedicated Supabase project. Insert a membership per demo account after creating its Auth identity. Use the same clinic UUID for the three roles. A doctor needs the approved `patient_ids` array, the patient needs one `patient_id`, and a programme reviewer needs the `pharma` role. The app seeds synthetic records on first use. Example membership inserts below use placeholders for your existing users and clinic.

```sql
insert into public.ayuvox_members (user_id, tenant_id, role, patient_ids)
values ('<doctor-auth-uuid>', '<clinic-uuid>', 'doctor', array['p1','p2','p3']);
insert into public.ayuvox_members (user_id, tenant_id, role, patient_id)
values ('<patient-auth-uuid>', '<clinic-uuid>', 'patient', 'p1');
insert into public.ayuvox_members (user_id, tenant_id, role)
values ('<programme-auth-uuid>', '<clinic-uuid>', 'pharma');
```

| Data | Stored relationships and access |
| --- | --- |
| Memberships | One trusted user, role, clinic, and assignment scope. An authenticated user can read their own membership. |
| Workspace state | One versioned JSON aggregate per clinic, including evidence and case history. Only the server's service role can read or write it. Compare-and-swap the revision for concurrency. |
| Patients and medications | Composite clinic and patient keys. A medication in a care plan does not establish which medication a patient meant. |
| Protocols | Patient, question list, language, local time, duration, escalation text, clinical approval, version and lifecycle. A unique index permits one active version per patient. |
| Conversations and observations | Every patient quote points to a conversation and its approved protocol under the same clinic and patient. Evidence is recorded as patient-reported. |
| Concerns | One source observation, a clinical or programme review type, a status, source excerpt and chronological transition notes. A support reviewer only receives shared case data for the tenant's programme. |
| Graph | The `ayuvox_edges` PostgreSQL view connects records through typed relationships. The security-invoker view uses the caller's table policies. |

An after-write trigger rebuilds the clinic's relational projections within the same transaction as each state write. Foreign keys reject inconsistent evidence links and roll back the entire write. Rebuilding all rows serializes writes for one clinic and costs more as records grow. This design suits a small synthetic demonstration. A larger deployment needs incremental normalized writes, a durable consent ledger, individual programme memberships and dedicated clinical policy review.

Patients can independently change monitoring and programme-sharing permission. Removing monitoring consent pauses their active plan and blocks new conversation writes. Removing sharing access hides support cases immediately on the next server or database read and withdraws open assignments. Previously viewed or independently copied information cannot be recalled. A patient or doctor can still review that patient's authorized historical record. Case authorization uses the current grant and the clinician's assignment.

Daily in-app check-ins use the protocol's India time, duration, and approved questions. The server derives the upcoming, due, overdue (one hour after the scheduled time) or completed state on reads. Expired configurations reject submissions. Patients may initiate additional check-ins during an active protocol. Browser check-ins do not initiate telephone calls. Each weekly report is rebuilt on read from persisted source evidence.

## Repeat the policy checks

The standalone test provisions a disposable in-memory PostgreSQL runtime with Supabase-style Auth roles. It applies the migration and verifies graph access, tenant and patient isolation, role grants, draft visibility, restricted programme access and immediate consent revocation. It also checks rejection of direct authenticated writes. Run from the project root against a local install of the test package.

```sh
npm install --prefix /tmp/ayuvox-policy-tools @electric-sql/pglite@0.6.0
AYUVOX_PGLITE=/tmp/ayuvox-policy-tools/node_modules/@electric-sql/pglite/dist/index.js node supabase/check-policies.mjs
```

These checks passed with PGlite 0.6.0. They exercise PostgreSQL and simulated auth claims. Hosted authentication, provider configuration, and deployment require separate integration checks. The implementation follows [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) and [Postgres triggers](https://supabase.com/docs/guides/database/postgres/triggers).
