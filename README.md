# Ayuvox care workspace

A runnable voice-led care coordination app for clinicians, patients and an authorized pharmaceutical support programme. Open the app directly in the clinician workspace and switch demo roles from the account menu. Each new browser session without a demo cookie starts its own synthetic clinic. The same browser can move one case across all three roles. The dashboard, reports and history all come from those records.

## Run on your Mac

Install Node.js 22.16 or later, open a terminal in this directory, then run:

```sh
npm start
```

Open **http://127.0.0.1:4173**. Local startup and the unit suite use only Node built-ins. Edits persist in `.runtime/workspace.sqlite` and role switches keep the same clinic. Your demo cookie lasts seven days. Use a separate browser profile to start another demo. Never enter real patient details.

Focus the clinician command field and hold your configured Wispr Flow shortcut. For patient speech, use a microphone-enabled browser on localhost or HTTPS. The app offers English, Hindi and Bengali question sets. Recognition and playback depend on browser support, microphone permission and installed voices. You can review every transcript before submitting it.

## Two-minute walkthrough

1. Tap **Talk to Ayuvox** at the bottom center. Say “Create a care plan for Ananya Sen”, then dictate “Monitor medication access for thirty days. Ask about pain, sleep and medication affordability. Check in every evening at six in Bengali. Flag medication access concerns for clinician review.” Inspect the parsed schedule and questions, then approve.
2. From the lower-left account menu switch to **Patient**. Choose a language and begin the check-in. Listen to each approved question. For the access question, try “I could not afford my refill today.” Review and submit. The patient must consent before recording.
3. Switch to **Doctor**. Open the individual weekly briefing and use its Listen control. Open the portfolio briefing for all assigned patients. Tap **Talk to Ayuvox** and ask about medication access concerns. Open the new case and inspect the original statement. Authorize its assignment to the synthetic programme.
4. Switch to **Support team**. Open that case, acknowledge it, review it, and record a fictional outcome. Switch to **Patient**, open **Follow-ups**, and verify or reopen the case. Open its history to see who performed each step.

The seeded thirty-day journey is labeled synthetic and includes a previous resolved case. For a shorter presentation, start with the existing open access concern. Report text is computed from the current longitudinal record and spoken on request. Scheduled check-ins are surfaced in the app. No outbound calling, emergency dispatch or external safety-report submission is configured.

## Connect a dedicated synthetic Supabase clinic

Apply `supabase/migrations/001_ayuvox.sql` in your project. Create three synthetic email/password accounts and grant their clinic memberships as shown in [Database setup](docs/DATABASE.md). Copy `.env.example` to `.env` and set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` on the server. Restart the app. All three roles then use Supabase Auth and PostgreSQL, with email sign-in replacing the demo switcher. Missing configuration fails closed if any of the three settings is present. Supabase sign-in lasts for the access token's lifetime and then requires another sign-in.

The optional transcription provider also requires `OPENAI_API_KEY` on the server. The app restricts token creation to an authenticated patient with an active protocol and monitoring consent. Never put a privileged key in browser code or commit a secrets file. Use the hosting provider's secret settings when deploying.

## Code and verification

| Location | Responsibility |
| --- | --- |
| app/ | Accessible role workspaces, Wispr-compatible inputs, review previews and patient interaction |
| core/ | Workflow compiler, protocol approval, scheduling, observation routing, report projections and case transitions |
| server/ | One request handler, session verification, consent-aware projections and persistence |
| voice/ | Browser recognition, speech synthesis, optional WebRTC transcription and device lifecycle tests |
| supabase/ | PostgreSQL graph, role policies and migration checks |
| drizzle/ | Durable storage for isolated hosted demo sessions and provider rate limits |
| tests/ | Domain, request, database and browser walkthrough tests |
| scripts/ | Browser asset assembly and Worker packaging |

Run `npm test` for the automated suite and `node tests/http.mjs http://127.0.0.1:4173` against the running local app. Packaging for the hosted Worker requires `npm ci && npm run build`. See [test evidence](docs/TESTING.md), [workflow and API](docs/ARCHITECTURE.md), and [voice setup and device checks](docs/VOICE.md).

This prototype uses reviewed, bounded monitoring topics and deterministic routing. It records statements as patient-reported, leaves medication identity unconfirmed when uncertain, and requires clinician approval before sharing. It cannot establish a diagnosis or drug causality. Unsupported language, signs of distress outside the supported patterns, and muted or missing audio can require human review. Nothing in the app guarantees a clinician has seen a new concern.
