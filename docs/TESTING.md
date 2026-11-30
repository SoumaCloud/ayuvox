# Verification

Run these commands from the application directory on Node 22.16 or newer. Use only synthetic records and a fresh demo workspace for demonstrations.

## Automated workflow checks

`npm test` passed 94 of 94 tests on Node 24.12.0. The suite runs the same domain modules and HTTP request handler that the app serves. It also tests the browser voice adapter with simulated microphones, recognizers and provider responses.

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
node supabase/check-activation.mjs
```

The separate activation suite passed on the same isolated engine. It checks code replacement, single use and role-scoped membership.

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
JSDOM_MODULE=/tmp/ayuvox-ui-check/node_modules/jsdom/lib/api.js node tests/records-navigation.mjs
JSDOM_MODULE=/tmp/ayuvox-ui-check/node_modules/jsdom/lib/api.js node tests/guided-intake.mjs
JSDOM_MODULE=/tmp/ayuvox-ui-check/node_modules/jsdom/lib/api.js node tests/spoken-replies-navigation.mjs
```

The guided intake test passed through the central Talk control, eight sequential questions and an editable review. It verified spoken age and duration, an interrupted answer, pause and repeat, and a single write after explicit save. Both question playback and recognition used simulated devices.

The records integration suite passed using the same DOM, real handlers and SQLite store. It populated an editable patient intake from a synthetic utterance, saved a clinician-reviewed lab result and a patient-reported meter reading, retained both correction histories, rejected stale edits from a second tab and cross-author edits, and activated the plan only after the new patient granted monitoring consent. A stockroom exercise created an item, received and issued stock, and submitted two concurrent requests for the last pack. Exactly one succeeded, leaving a zero balance and one matching movement.

The spoken-reply integration passed with simulated English, Hindi and Bengali device voices. Hindi navigation acknowledgements selected the matching voice and triggered one synthesis request. Muting suppressed automatic feedback and persisted in the same workspace. Bengali replies for the clinician, patient and programme cited their respective visible totals. Explicit playback with automatic feedback muted matched one manual playback. No microphone capture remained active while synthesis received any of these utterances. This check verifies text, selected voice and event sequencing. Audible output still needs a device test.

The two mobile metadata tests passed. The built Worker also served its app entry, manifest, maskable icon, information page, robots file and sitemap with their expected responses. Browser automation could not start Chrome on this host, so screenshot-level layout, installation on an actual phone and acoustic voice performance remain unverified. [Phone installation instructions](MOBILE.md)

## Device checks for a live demonstration

1. Focus the clinician command field, dictate with the installed Wispr Flow shortcut and verify that the reviewed instruction matches what was spoken.
2. Select English, Hindi or Bengali in the patient app on the demonstration device. Grant microphone access, play a question, speak one fictional answer, confirm its text, and submit.
3. Deny microphone permission and test the editable answer fallback. Interrupt playback on the first device, then retry. Confirm local language voice availability on each device used at the event.
4. Open the individual weekly report, listen, and follow one evidence link. Open the portfolio briefing and verify that it uses only the clinician's assigned patients.

Physical microphone accuracy, actual Wispr dictation, audible playback, regional voice availability and provider latency require device testing. The optional telephone adapter was exercised with signed provider fixtures, including scheduled dispatch reservation, confirmation, refusal and withdrawal. Physical telephone delivery and external pharmaceutical submission were not tested.

## Unified voice and care layout

The central voice control reached the browser listening state in the local screen check. DOM walkthroughs use simulated recognition and synthesis to verify voice navigation, reviewed patient answers, intake in three languages and medication requests. These do not measure real-room recognition accuracy. A provider-outage regression confirms that matching installed speech is used after a failed OpenAI playback request and suppresses repeated attempts for ten minutes. The interface identifies device voice. OpenAI API credit was exhausted at the last real provider check.

## Gemini provider checks

The saved Gemini key authenticated successfully. Live generated-audio tests exercised English, Hindi and Bengali speech and transcription using Gemini 3.8 Flash-Lite TTS and Gemini 3.5 Flash-Lite. These were short synthetic samples. A proper name varied in one English transcript, so reviewed text remains important. The tests do not establish human microphone accuracy, clinical extraction accuracy or guaranteed latency. Four additional provider regression tests cover exact transcript forwarding, original-script output, consent, malformed audio and sanitized errors.
