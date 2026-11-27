# Verification

Run these commands from the application directory on Node 22.16 or newer. Use only synthetic records and a fresh demo workspace for demonstrations.

## Automated workflow checks

`npm test` passed 56 of 56 tests on Node 24.12.0. The suite runs the same domain modules and HTTP request handler that the app serves. It also tests the browser voice adapter with simulated microphones, recognizers and provider responses.

- The doctor compiles a spoken-style instruction, reviews and approves its Bengali monitoring configuration, then approves a change to its scheduled time. Unapproved drafts remain inaccessible to the patient.
- The patient submits a Bengali answer. Both briefings reference the original evidence, including the conversation and protocol version. The support programme receives a case only after clinician assignment with patient consent.
- Programme staff acknowledge the case, review it and record an outcome. The patient alone verifies completion or reopens the case. Revoking consent removes programme visibility and pauses monitoring when requested.
- Thirty individual English, Hindi, Bengali and mixed-language statements have expected routing labels. They cover negation, historical symptoms, access barriers, clinician requests, uncertain medication identity and irrelevant instructions. Three additional utterances test immediate creation of a clinician review item. This is a small deterministic regression set. It does not estimate accuracy on clinical populations.
- Other checks cover unknown languages, unauthorized identities, missing and unsupported schedules, partial conversations, duplicate concern grouping, expired protocols, request origin, request size, repeat submissions, and incomplete live configuration. A mocked Supabase Auth/Data API test also verifies that the server re-reads the authoritative membership and ignores a role supplied by the user.

## Database checks

The complete Supabase migration and policy checks passed on an isolated PostgreSQL engine via PGlite. The fixture supplies test roles and the auth.uid() claim function. It checks database grants, cross-tenant and patient visibility, graph evidence, draft hiding, programme assignment and consent revocation. This check does not contact a hosted Supabase project or perform a real password sign-in.

Reproduce using a local installation of `@electric-sql/pglite` and:

```sh
node supabase/check-policies.mjs
```

Alternatively, point `AYUVOX_PGLITE` to that package's absolute `dist/index.js` path.

The native PostgreSQL suite could not run on this host. Its existing PostgreSQL service requires credentials, and the sandbox denied shared memory creation for a second instance. The command below creates a fresh scratch database, applies the migration and tests RLS through four synthetic accounts. It rolls back the transaction and drops the scratch database. It requires a local PostgreSQL administrator for this test setup:

```sh
PGHOST=localhost bash tests/postgres.sh
```

## HTTP workflow

Start the app in demo mode, then exercise it with two isolated cookie sessions:

```sh
npm start
# In a second terminal
node tests/http.mjs http://127.0.0.1:4173
```

The live loopback HTTP suite passed on the local Node server. It tests auth boundaries, cross-session isolation, case sharing, consent withdrawal and patient-verified closure through the public request interface. It sends text transcripts, so it cannot verify acoustic recognition or speech playback.

## Voice workspace integration

The voice interaction suite passed across all three roles, including five simulated spoken navigation commands, cancellation during partial recognition, focused Wispr-style text insertion, and a reviewed Bengali answer. The suite runs the application HTML and JavaScript with the real request handlers and SQLite demo database. Its speech recognizer supplies partial and final events. A separate path disables the recognizer and inserts text into the focused command field, matching the text entry that Wispr Flow provides. No microphone, Wispr process or cloud speech service is contacted by this suite.

From the application directory on Node 24:

```sh
npm install --prefix /tmp/ayuvox-ui-check jsdom@16.7.0
JSDOM_MODULE=/tmp/ayuvox-ui-check/node_modules/jsdom/lib/api.js node tests/voice-navigation.mjs
```

## Device checks for a live demonstration

1. Focus the clinician command field, dictate with the installed Wispr Flow shortcut and verify that the reviewed instruction matches what was spoken.
2. Select English, Hindi or Bengali in the patient app on the demonstration device. Grant microphone access, play a question, speak one fictional answer, confirm its text, and submit.
3. Deny microphone permission and test the editable answer fallback. Interrupt playback on the first device, then retry. Confirm local language voice availability on each device used at the event.
4. Open the individual weekly report, listen, and follow one evidence link. Open the portfolio briefing and verify that it uses only the clinician's assigned patients.

Physical microphone accuracy, actual Wispr dictation, audible playback, regional voice availability and provider latency require device testing. The mocked speech tests cannot verify them. Telephone dialing and external pharmaceutical submission are outside the implemented workflow.
