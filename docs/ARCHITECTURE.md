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
| POST /api/assistant | One conversational turn: `text`, `language`, optional selected `patientId`, and a `requestId`. Returns the reply, task state, navigation and a fresh projection. A repeated `requestId` replays the stored outcome without executing again. |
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

## Conversational task executor

`server/assistant.mjs` sits between transcription and execution. A deterministic interpreter (English, Hindi, Bengali and mixed speech) extracts intents, slots and their source wording, corrections, pronouns and yes/no/cancel answers. Gemini is consulted only for utterances the rules cannot place. Each model value must quote words that occur in the transcript, otherwise it becomes a clarification. The pending task (fields, sources, uncertain details, original transcripts, what is being asked) is stored per user in the workspace aggregate and saved with the same revision check as other actions, with a bounded receipt log against retries.

A task executes only after a full spoken read-back and an unchanged “yes”. It then calls the existing engine actions (`enroll` with a compiled plan, `compile` + `approve`, `saveClinicianNote`, `reading`, `discussionRequest`, `transition`), so role, consent, evidence and protocol checks are unchanged. A clinician may approve a monitoring plan before the patient consents (`approve` with `pendingConsent`); it activates only when that patient grants monitoring consent. Replies describe the persisted result, never an intended one. Navigation runs immediately and leaves any pending task in place. Telephone calls are never claimed: a call request is answered with the in-app check-in alternative.

## Interpreting spoken care commands (earlier single-intent endpoint)

The server accepts transcribed or manually entered text through `POST /api/voice/interpret`. The JSON body includes `text`, `language` (en, hi, or bn), an optional currently selected `patientId`, and up to four earlier clarification turns containing `text` and `question`. Role, authorized patient IDs and names come from the server's workspace projection. Only this small roster and the command context go to the selected model. Supplied client roles, rosters and operation parameters carry no authority.

Set `AYUVOX_ASSISTANT_PROVIDER=openai` with a server-side `OPENAI_API_KEY` to use the structured Chat Completions adapter. It defaults to `gpt-4.1-mini`; `OPENAI_TASK_MODEL` permits an explicitly chosen compatible model. The alternate Gemini adapter uses `GEMINI_API_KEY` and defaults to `gemini-3.5-flash-lite`. Choosing a provider does not authorize a silent fallback to another. In isolated demo clinics also set `AYUVOX_DEMO_TASK_PLANNER=true`. Session flags show the configured provider and feature availability; billing and live provider reachability are checked on use. [OpenAI GPT-4.1 mini model](https://developers.openai.com/api/docs/models/gpt-4.1-mini) · [Gemini structured output](https://ai.google.dev/gemini-api/docs/structured-output)

The model proposes a role-allowed intent. The server validates it and checks the target against the authenticated roster and the speaker's words. The returned intent opens a view, asks a localized clarification, or prepares a form using original dictation. It cannot directly write a note, change a medication, submit a case, or call a telephone. Review and save use the ordinary authorized action endpoint. Command limits are 20 requests per tenant/user per minute and a further 120 per hour across the demo. Exhausted OpenAI billing credits return a dedicated 402 status.

The current hosted MVP selects Gemini task interpretation explicitly. Direct browser recording uses the same-origin transcription endpoint, with pause detection and a Finish control. Model output opens a view or review form; only an explicit reviewed action persists clinical changes. No external dictation installation is required.
