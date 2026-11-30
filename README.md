# Ayuvox care workspace

A runnable voice-led care coordination app for clinicians, patients and the authorized Medicine Access & Care team. Open the app directly in the clinician workspace and switch demo roles from the account menu. Each new browser session without a demo cookie starts its own synthetic clinic. The same browser can move one case across all three roles. The dashboard, reports and history all come from those records.

## Every Voice Deserves Care

A doctor can introduce a new patient in one spoken instruction, review the patient details and approve a daily check-in plan. A patient can speak or type their answers, see their own readings and correct a mistake. The clinician's weekly report links back to what the patient actually said. When medication cost becomes a barrier, the care team can share the authorized concern with programme staff and ask the patient to verify the outcome.

[Rehearse the three-role demo](docs/HACKATHON.md) · [Open the private app](https://ayuvox-care-workspace.jovialbunting2.chatgpt.site) · [Phone installation](docs/MOBILE.md) · [Feature reference](docs/RESEARCH.md) · [Verification evidence](docs/TESTING.md)

### Medicine Access & Care

The workspace brings inventory, consented medication enquiries and clinician discussions together. A patient or clinician can ask whether a listed medicine is available. A matching stock item returns its quantity and the time it was checked. Staff can acknowledge a discussion request and record their reply. In the synthetic Sunita demo, use Dr Ramesh’s request about Sample medicine D to rehearse both sides of the handoff.

### Try Smira's patient journey

1. From **Hello, Doctor**, tap **Talk to Ayuvox**. Say “New patient Miss Smira, age 42, has type 2 diabetes. Ask about blood sugar and sleep daily at six PM for thirty days in English. Flag concerns for clinician review.” Use a fictional condition supplied by the clinician. Review the editable details and questions before saving.
2. Open Smira's record. Record a fictional lab result with its unit, date and source. Correct it to see the prior entry and reason. The chart keeps glucose measurements in their original units.
3. Open the patient demo from Smira's record. Grant monitoring consent. Return as doctor to approve the proposed plan. Back in Smira's dashboard, enter her reading, complete the approved questions and inspect her weekly report. In Supabase mode each person signs in with their own account. A doctor can issue a one-use activation code that links an unassigned authenticated patient to precisely one record.
4. Switch to the support team to see the synthetic stockroom. Add an item, receive or issue stock, set the reorder level and inspect the movement log. Programme staff have no access to the patient lab chart.

### Voice and phone access

Tap the centre voice button and speak directly in Ayuvox. Allow voice processing and microphone access on first use. Pause when finished, or tap Finish. Navigation runs from the transcript; clinical changes open editable review forms. No separate dictation app is required. Patient check-ins ask and record one answer at a time, then require final review and submission.

Gemini transcribes speech, interprets free-form care tasks and generates spoken replies in the current deployment. Basic navigation uses the app's own routing first. A matching installed voice is available when hosted playback fails. The optional OpenAI adapter requires its own API credit.

The app asks for missing patient details and prepares report, laboratory or care-plan forms for review. Saving requires confirmation. Reviewed clinician reports become available in the patient's own workspace. A patient can include their current report in a private message to their doctor.

The app can be added to the phone home screen through Safari Share or Chrome's menu. Discussion and appointment requests are recorded inside the app. External telephone calls require the separately configured provider. All prototype patient records remain synthetic.

## Run on your Mac

Install Node.js 22.16 or later, open a terminal in this directory, then run:

```sh
npm start
```

Open **http://127.0.0.1:4173**. Local startup and the unit suite use only Node built-ins. Edits persist in `.runtime/workspace.sqlite` and role switches keep the same clinic. Your demo cookie lasts seven days. Use a separate browser profile to start another demo. Never enter real patient details.

Tap the centre voice button to speak. The app offers English, Hindi and Bengali conversations. Direct recording requires a configured server-side provider, a supported secure browser and microphone permission. You can review every clinical transcript before saving it.

## Two-minute walkthrough

1. Tap **Talk to Ayuvox** at the bottom center. Say “Create a care plan for Ananya Sen”, then dictate “Monitor medication access for thirty days. Ask about pain, sleep and medication affordability. Check in every evening at six in Bengali. Flag medication access concerns for clinician review.” Inspect the parsed schedule and questions, then approve.
2. From the lower-left account menu switch to **Patient**. Choose a language and begin the check-in. Listen to each approved question. For the access question, try “I could not afford my refill today.” Review and submit. The patient must consent before recording.
3. Switch to **Doctor**. Open the individual weekly briefing and use its Listen control. Open the portfolio briefing for all assigned patients. Tap **Talk to Ayuvox** and ask about medication access concerns. Open the new case and inspect the original statement. Authorize its assignment to the synthetic programme.
4. Switch to **Support team**. Open that case, acknowledge it, review it, and record a fictional outcome. Switch to **Patient**, open **Follow-ups**, and verify or reopen the case. Open its history to see who performed each step.

The seeded thirty-day journey is labeled synthetic and includes a previous resolved case. For a shorter presentation, start with the existing open access concern. Report text is computed from the current longitudinal record and spoken on request. Scheduled check-ins are surfaced in the app. No outbound calling, emergency dispatch or external safety-report submission is configured.

## Connect a dedicated synthetic Supabase clinic

Apply all SQL files in `supabase/migrations/` in numeric order (001–003) to your dedicated synthetic project. Create three synthetic email/password accounts and grant their clinic memberships as shown in [Database setup](docs/DATABASE.md). Copy `.env.example` to `.env` and set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` on the server. Restart the app. All three roles then use Supabase Auth and PostgreSQL, with email sign-in replacing the demo switcher. Missing configuration fails closed if any of the three settings is present. Supabase sign-in lasts for the access token's lifetime and then requires another sign-in.

The optional OpenAI transcription provider requires `OPENAI_API_KEY` on the server. Set `GEMINI_API_KEY` and `AYUVOX_VOICE_PROVIDER=gemini` to use Gemini for recorded input and spoken output. The app restricts token creation to an authenticated patient with an active protocol and monitoring consent. Never put a privileged key in browser code or commit a secrets file. Use the hosting provider's secret settings when deploying.

## Code and verification

| Location | Responsibility |
| --- | --- |
| app/ | Accessible role workspaces, direct microphone input, review previews and patient interaction |
| core/ | Workflow compiler, protocol approval, scheduling, observation routing, report projections and case transitions |
| server/ | One request handler, session verification, consent-aware projections and persistence |
| voice/ | Browser recognition, speech synthesis, optional WebRTC transcription and device lifecycle tests |
| supabase/ | PostgreSQL graph, role policies and migration checks |
| drizzle/ | Durable storage for isolated hosted demo sessions and provider rate limits |
| tests/ | Domain, request, database and browser walkthrough tests |
| scripts/ | Browser asset assembly and Worker packaging |

Run `npm test` for the automated suite and `node tests/http.mjs http://127.0.0.1:4173` against the running local app. Packaging for the hosted Worker requires `npm ci && npm run build`. See [test evidence](docs/TESTING.md), [workflow and API](docs/ARCHITECTURE.md), and [voice setup and device checks](docs/VOICE.md).

This prototype uses reviewed, bounded monitoring topics and deterministic routing. It records statements as patient-reported, leaves medication identity unconfirmed when uncertain, and requires clinician approval before sharing. It cannot establish a diagnosis or drug causality. Unsupported language, signs of distress outside the supported patterns, and muted or missing audio can require human review. Nothing in the app guarantees a clinician has seen a new concern.


## Hosting on your own domain

The included Worker build serves the app and its assets. The Node server can also run behind an HTTPS reverse proxy. For container hosting, build the supplied Dockerfile, set AYUVOX_PUBLIC_ORIGIN to the exact HTTPS origin, forward its original Host header, and route traffic to port 4173. Mount a persistent writable volume at /app/.runtime for the SQLite demo and rate limits. Configure Supabase and phone secrets only on the server. The default Node launch listens only on localhost. The Dockerfile is supplied for deployment; the container image was not run during this release.

Only /about appears in the app sitemap. Patient records, clinical dashboards and API responses remain excluded from indexing. The deployed prototype uses synthetic data and still needs live provider validation, operational monitoring and clinical review before consideration for use with real patients.

### One-tap voice on iPhone and Android

Open the dashboard and tap **Talk to Ayuvox** at the bottom. Allow microphone access if prompted. The microphone starts inside the app. Choose English, हिन्दी or বাংলা in the voice panel. Ayuvox remembers that choice for the workspace. Say “Show my patients”, “मेरे मरीज दिखाओ” or “রোগীর তালিকা দেখান”. The app opens the matching view and speaks a confirmation when spoken replies are on. Ask to hear a weekly report to hear the available scoped summary. Free-text clinical quotations remain in their original language.

Say **“Add a patient”**, **“नया मरीज़ जोड़ें”** or **“নতুন রোগী যোগ করুন”**. A guided interview asks one question at a time, listens for each answer and offers pause, repeat and correction. At the end the doctor reviews and saves. Typing is optional on supported devices; Wispr Flow remains an optional dictation method. The first microphone permission is controlled by the browser. Recognition and generated spoken replies require the configured provider; device voices are an output fallback. No always-on listening or device hardware-button remapping is used.
