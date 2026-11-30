# Verification

Run these commands from the application directory on Node 22.16 or newer. Use only synthetic records and a fresh demo workspace for demonstrations.

## Automated workflow checks

Run `npm test` on Node 24.12.0 to see the current test count. The suite runs the same domain modules and HTTP request handler that the app serves. It also tests the browser voice adapter with simulated microphones, recognizers and provider responses.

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

The voice interaction suite exercises focused Wispr-style text insertion, explicit submission, and a reviewed Bengali answer across the three workspaces. The app uses the real request handlers and a fresh SQLite demo database. The clarification test supplies a model response and verifies the second turn’s history, cancellation and absence of browser capture or recording uploads. Physical microphones and cloud providers are outside these simulated runs.

From the application directory on Node 24, with jsdom installed, use the following commands. Set `JSDOM_MODULE` to its JavaScript entry point if installed outside this workspace.

```sh
node tests/voice-navigation.mjs
node tests/flow-clarification.mjs
node tests/records-navigation.mjs
node tests/guided-intake.mjs
node tests/guided-locales.mjs
node tests/continuous-conversation.mjs
node tests/role-conversations.mjs
node tests/spoken-replies-navigation.mjs
```

The guided intake walkthrough verifies eight questions, preserved wording, editable review, repeating a prompt, and a single write after approval. English, Hindi and Bengali check-ins focus the field for each new answer.

The records integration suite passed using the same DOM, real handlers and SQLite store. It populated an editable patient intake from a synthetic utterance, saved a clinician-reviewed lab result and a patient-reported meter reading, retained both correction histories, rejected stale edits from a second tab and cross-author edits, and activated the plan only after the new patient granted monitoring consent. A stockroom exercise created an item, received and issued stock, and submitted two concurrent requests for the last pack. Exactly one succeeded, leaving a zero balance and one matching movement.

The spoken-reply integration passed with simulated English, Hindi and Bengali device voices. Hindi navigation acknowledgements selected the matching voice and triggered one synthesis request. Muting suppressed automatic feedback and persisted in the same workspace. Bengali replies for the clinician, patient and programme cited their respective visible totals. Explicit playback with automatic feedback muted matched one manual playback. No microphone capture remained active while synthesis received any of these utterances. This check verifies text, selected voice and event sequencing. Audible output still needs a device test.

The two mobile metadata tests passed. The built Worker also served its app entry, manifest, maskable icon, information page, robots file and sitemap with their expected responses. Browser automation could not start Chrome on this host, so screenshot-level layout, installation on an actual phone and acoustic voice performance remain unverified. [Phone installation instructions](MOBILE.md)

## Device checks for a live demonstration

1. Focus the clinician command field, dictate with the installed Wispr Flow shortcut and verify that the reviewed instruction matches what was spoken.
2. Select English, Hindi or Bengali in the patient app on the demonstration device. Play a question, dictate a fictional answer with Flow, confirm the inserted text, and submit.
3. Turn off Flow’s microphone access on a test device, verify that the field can still be edited, then restore permission. Interrupt playback on that device and retry. Confirm local language voice availability on each device used at the event.
4. Open the individual weekly report, listen, and follow one evidence link. Open the portfolio briefing and verify that it uses only the clinician's assigned patients.

Physical microphone accuracy, actual Wispr dictation, audible playback, regional voice availability and provider latency require device testing. The optional telephone adapter was exercised with signed provider fixtures, including scheduled dispatch reservation, confirmation, refusal and withdrawal. Physical telephone delivery and external pharmaceutical submission were not tested.

## Spoken output recovery

The output adapter has regression coverage for a matching installed speech voice after a failed hosted playback request. The interface identifies the source. Inspect the active runtime configuration and test on the target device to determine current availability.

## Gemini provider checks

An earlier provider check authenticated with Gemini. Generated-audio tests at that time exercised English, Hindi and Bengali speech and transcription using Gemini 3.8 Flash-Lite TTS and Gemini 3.5 Flash-Lite. These were short synthetic samples. A proper name varied in one English transcript, so reviewed text remains important. The tests do not establish human microphone accuracy, clinical extraction accuracy or guaranteed latency. Incoming dictation in the current app uses Wispr Flow. Historical provider regression tests cover exact transcript forwarding, original-script output, consent, malformed audio and sanitized errors.

## Wispr task and patient report handoff

The task planner is configured explicitly for OpenAI or Gemini. Its tests mock model responses and verify role scoping, exact roster matching and clarification, and no mutation from model output. Reviewed clinician notes preserve the original dictation and separate approved wording. A patient can explicitly attach a current server-generated report to a private request for their doctor. Programme staff cannot read the report or clinician notes. The live OpenAI task request returned HTTP 402 because API credits were unavailable.
