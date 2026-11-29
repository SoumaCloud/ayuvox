# App architecture and contract

A single JavaScript service runs as a local Node application or a hosted Worker. The same engine validates instructions, applies role and consent checks and projects a role-specific response from persistent state. No patient-specific process is deployed. A protocol row and its approved versions configure the shared question runner. English, Hindi and Bengali built-in questions use authored translations.

The service checks the current Supabase user and membership for every authenticated request. The service key is used only by the persistence layer. PostgreSQL enforces RLS on relational projections including direct Data API reads. State, relational graph and revision commit together. The aggregate is limited to one small synthetic clinic with one pharmaceutical programme. Independent demo clinics use a browser-bound opaque cookie and SQLite locally or D1 when hosted. Demo role switching is intentional and limited to the session's clinic. A demo session is never a healthcare identity.

| HTTP contract | Behavior |
| --- | --- |
| GET /api/health | Deployment mode and liveness |
| GET /api/session | Current role, mode, opaque draft scope, provider availability |
| POST /api/login | Demo role, or email/password in configured Supabase mode |
| POST /api/logout | End session |
| GET /api/workspace | Authorized patients, protocols, check-ins, observations, cases and briefings |
| POST /api/action | Validated domain action. Returns a fresh projection after atomic revision check. Optional Idempotency-Key suppresses duplicate submissions within the bounded receipt log. |
| POST /api/voice/session | Mint a short-lived transcription-only token for an authorized and consenting patient |

Mutations require JSON. Same-site, HTTP-only cookies and origin checks protect browser requests. Domain actions perform a second permission check independently of navigation. The engine validates approved questions and version, preserves exact answers and links every review item to its source. Safety and access signals create review items when the patient submits a confirmed check-in. Routing is deterministic and language coverage is bounded. The clinician decides which medication-related item to share. Revoke sharing to remove programme access. Only the patient can verify a proposed outcome.

The clinician and patient timelines retain source conversations. Weekly briefing text is derived when read, using the previous seven days and the preceding week. Speech synthesis plays that text. Daily windows use India time and the approved start/end dates. Expired protocols cannot accept answers. In-app check-ins can be started on demand. There is no external schedule dispatcher.

## File ownership

The principal architect owns integration, request handling and hosting. The frontend agent owns app/ and browser flow checks. The backend/database agent owns core/ and supabase/. The voice agent owns voice/. The QA/deployment agent owns tests and verification evidence; the architect performed the credentialed deployment steps. Development used five roles with staggered concurrency and shared contracts.

## Hosting

The hosting manifest binds a D1 database as DB and the SQL migration initializes the demo tables. Build output is a self-contained Worker ES module. Deploy with the matching source commit, database migration and manifest. The initial hosted app runs a private synthetic demo until Supabase credentials are configured on the server. Keep real clinical data out of both environments. No externally audited compliance or clinical validation is claimed.

### Medicine enquiries and discussion requests

A patient's stock enquiry is limited to a medicine on their saved list and requires consent to share with the programme. A matching inventory item supplies a timestamped quantity and unit. A clinician or programme member can request a discussion about an assigned, consented case. A patient can also ask their clinician for a discussion privately. Each answer records the role, time and message. The request history appears only in the authorized workspace. These in-app messages do not establish a telephone connection or reserve stock.

Demo clinics add Sunita Devi as a separate Hindi-speaking synthetic patient. The sample invitation from Dr Ramesh is labelled synthetic and linked to Sunita's assigned case. Existing demo patient identities remain intact.
