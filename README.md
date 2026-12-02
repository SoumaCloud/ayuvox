<div align="center">

<img src="app/icon-192.png" width="96" alt="Ayuvox logo">

# Ayuvox

### Speak once. Keep care moving.

**A voice-first care workspace for doctors, patients and medicine-access teams, in English, हिन्दी and বাংলা.**

[![Ayuvox checks](https://github.com/SoumaCloud/ayuvox/actions/workflows/check.yml/badge.svg)](https://github.com/SoumaCloud/ayuvox/actions/workflows/check.yml)
![Node 22+](https://img.shields.io/badge/node-22%2B-2f6b4c)
![Tests](https://img.shields.io/badge/automated%20checks-118%20passing-2f6b4c)
![Languages](https://img.shields.io/badge/voice-English%20%7C%20Hindi%20%7C%20Bengali-2f6b4c)
![Data](https://img.shields.io/badge/data-fictional%20only-b5530e)

[Architecture diagrams](docs/DIAGRAMS.md) · [Stage demo script](docs/HACKATHON.md) · [Voice guide](docs/VOICE.md) · [API and architecture](docs/ARCHITECTURE.md) · [Test evidence](docs/TESTING.md)

</div>

---

## The problem

> *Her consultation lasts fifteen minutes. Her diabetes lasts every day after it.*

| | |
|---|---|
| **101 million** Indians live with diabetes, **315 million** with hypertension | ICMR-INDIAB, *The Lancet Diabetes & Endocrinology*, 2023 |
| **About 2 in 3** patients in Indian clinic studies showed low medicine adherence | Chennai urban health centre study; Bhopal adherence study |
| **42.7%** of India’s health spending is still paid out of pocket | National Health Accounts 2023-24 |
| **About 10%** of Indians speak English | Census of India 2011 |

Between visits, missed doses, unrecorded sugar readings and unaffordable refills go unheard until the next appointment. Most care software is typed, and mostly in English.

## What Ayuvox does

Ayuvox connects three workspaces through **one conversation** that anyone can have, just by speaking.

| Role | Says something like… | Ayuvox… |
|---|---|---|
| **Doctor** | “Add a patient named Sunita. She has diabetes. Prepare daily check-ins about her sugar and medicines for thirty days.” | asks only what is missing (“How old is Sunita?”, “What time?”), reads the plan back, and saves it on a spoken “Yes, approve that.” |
| **Patient** | “आज मैंने दवा ली, लेकिन अगली बार खरीदने में परेशानी होगी।” | records the answer as evidence, and raises the refill problem for the doctor. |
| **Medicine-access team** | “Update the access case: eight packs are available.” | reads the change back, records it on “yes”, and the patient confirms when help arrives. |

**Built for imperfect speech.** The real failed request *“a new patient is there make a dashboard schedule de call see has daites ask ques for that”* now keeps the setup intent. Ayuvox asks for the name and age, asks *“Did you mean diabetes?”* instead of guessing, and says honestly that it can’t place phone calls, offering in-app check-ins instead.

## Impact

- **Patients are heard every day,** in their own language, with no typing or app skills needed.
- **Doctors spend minutes, not paperwork.** One spoken sentence becomes an approved plan, and weekly reports link every concern back to the patient’s exact words.
- **Access problems get an owner.** Refill and cost concerns reach the access team only with consent, move through a fixed review order, and close only when the patient confirms.

**Pilot measures:** check-in completion, medicine adherence (MMAS-8), days to detect a refill problem, and doctor minutes per follow-up.

## Trust by design

| Rule | How it is enforced |
|---|---|
| Nothing is saved without a spoken “yes” to a full read-back | `server/assistant.mjs` executes only an unchanged, read-back task |
| No guessing of patient, dose, diagnosis or time | uncertain words become one short question; model values must appear in the transcript |
| Monitoring needs the clinician’s approval **and** the patient’s consent | `core/engine.mjs` `approve()` and `consent()` |
| No treatment changes by voice | dose and prescribing requests are refused |
| No fake success | replies describe the persisted result; calls are never claimed |
| Retries never duplicate | `requestId` receipts and compare-and-swap saves |

## How it works

```mermaid
flowchart LR
  A([Speak]) --> B[Transcribe<br/>Gemini]
  B --> C[Understand<br/>rules first, model only if needed]
  C --> D{Anything missing<br/>or uncertain?}
  D -- yes --> E[Ask one short question] --> A
  D -- no --> F[Read the change back aloud]
  F --> G{Spoken yes?}
  G -- correction --> C
  G -- yes --> H[Run the existing authorized action<br/>role + consent checks]
  H --> I[Dashboard updates<br/>and Ayuvox says what happened]
```

Thirteen detailed diagrams (use cases, components, deployment, class, data, sequence, state and activity), each explained: **[docs/DIAGRAMS.md](docs/DIAGRAMS.md)**.

| Layer | Where | Responsibility |
|---|---|---|
| Browser app | `app/`, `voice/` | screens, the talk sheet, recording and playback |
| Server | `server/` | sessions, quotas, the conversational executor, providers |
| Domain rules | `core/` | who may do what, consent, evidence, plan compiler |
| Storage | SQLite / Cloudflare D1 / Supabase | one revisioned clinic record, row-level security in Supabase |

## Tech stack

Plain JavaScript (ES modules) on Node 22+ or Cloudflare Workers · SQLite, D1 or Supabase Postgres · Google Gemini for speech-to-text, speech and fallback understanding · optional Twilio for telephone check-ins · zero runtime dependencies (esbuild for the Worker build only).

## Quick start

```sh
npm ci
npm start              # http://127.0.0.1:4173, fictional demo clinic
npm test               # 118 automated checks
```

Or with Docker: `docker compose up --build`, then open http://localhost:4173 (demo clinics persist in a named volume).

Add `GEMINI_API_KEY` and `AYUVOX_VOICE_PROVIDER=gemini` to `.env` for real microphone transcription and spoken replies (see `.env.example`). Without a key, the conversation still works by typing.

## Roadmap

- **Now:** working MVP in English, Hindi and Bengali, running on Gemini.
- **Next:** pilots with three clinics; Tamil, Telugu, Marathi and more, towards every Indian language.
- **Then:** our own speech layer tuned for clinical Indian speech, ABDM health-record links, and telephone check-ins for patients without smartphones.

---

## Detailed setup and operations

### Run on your Mac

Install Node.js 22.16 or later, open a terminal in this directory, then run:

```sh
npm start
```

Open **http://127.0.0.1:4173**. Local startup and the unit suite use only Node built-ins. Edits persist in `.runtime/workspace.sqlite` and role switches keep the same clinic. Your demo cookie lasts seven days. Use a separate browser profile to start another demo. Never enter real patient details.

Tap the centre voice button to speak. The app offers English, Hindi and Bengali conversations. Direct recording requires a configured server-side provider, a supported secure browser and microphone permission. You can review every clinical transcript before saving it.

### Two-minute walkthrough

1. Tap **Talk to Ayuvox** at the bottom center. Say “Create a care plan for Ananya Sen”, then dictate “Monitor medication access for thirty days. Ask about pain, sleep and medication affordability. Check in every evening at six in Bengali. Flag medication access concerns for clinician review.” Inspect the parsed schedule and questions, then approve.
2. From the lower-left account menu switch to **Patient**. Choose a language and begin the check-in. Listen to each approved question. For the access question, try “I could not afford my refill today.” Review and submit. The patient must consent before recording.
3. Switch to **Doctor**. Open the individual weekly briefing and use its Listen control. Open the portfolio briefing for all assigned patients. Tap **Talk to Ayuvox** and ask about medication access concerns. Open the new case and inspect the original statement. Authorize its assignment to the synthetic programme.
4. Switch to **Support team**. Open that case, acknowledge it, review it, and record a fictional outcome. Switch to **Patient**, open **Follow-ups**, and verify or reopen the case. Open its history to see who performed each step.

The seeded thirty-day journey is labeled synthetic and includes a previous resolved case. For a shorter presentation, start with the existing open access concern. Report text is computed from the current longitudinal record and spoken on request. Scheduled check-ins are surfaced in the app. No outbound calling, emergency dispatch or external safety-report submission is configured.

### Connect a dedicated synthetic Supabase clinic

Apply all SQL files in `supabase/migrations/` in numeric order (001–003) to your dedicated synthetic project. Create three synthetic email/password accounts and grant their clinic memberships as shown in [Database setup](docs/DATABASE.md). Copy `.env.example` to `.env` and set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` on the server. Restart the app. All three roles then use Supabase Auth and PostgreSQL, with email sign-in replacing the demo switcher. Missing configuration fails closed if any of the three settings is present. Supabase sign-in lasts for the access token's lifetime and then requires another sign-in.

The optional OpenAI transcription provider requires `OPENAI_API_KEY` on the server. Set `GEMINI_API_KEY` and `AYUVOX_VOICE_PROVIDER=gemini` to use Gemini for recorded input and spoken output. The app restricts token creation to an authenticated patient with an active protocol and monitoring consent. Never put a privileged key in browser code or commit a secrets file. Use the hosting provider's secret settings when deploying.

### Code and verification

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


### Hosting on your own domain

The included Worker build serves the app and its assets. The Node server can also run behind an HTTPS reverse proxy. For container hosting, build the supplied Dockerfile, set AYUVOX_PUBLIC_ORIGIN to the exact HTTPS origin, forward its original Host header, and route traffic to port 4173. Mount a persistent writable volume at /app/.runtime for the SQLite demo and rate limits. Configure Supabase and phone secrets only on the server. The default Node launch listens only on localhost. The Dockerfile is supplied for deployment; the container image was not run during this release.

Only /about appears in the app sitemap. Patient records, clinical dashboards and API responses remain excluded from indexing. The deployed prototype uses synthetic data and still needs live provider validation, operational monitoring and clinical review before consideration for use with real patients.

### One-tap voice on iPhone and Android

Open the dashboard and tap **Talk to Ayuvox** at the bottom. Allow microphone access if prompted. The microphone starts inside the app. Choose English, हिन्दी or বাংলা in the voice panel. Ayuvox remembers that choice for the workspace. Say “Show my patients”, “मेरे मरीज दिखाओ” or “রোগীর তালিকা দেখান”. The app opens the matching view and speaks a confirmation when spoken replies are on. Ask to hear a weekly report to hear the available scoped summary. Free-text clinical quotations remain in their original language.

Say **“Add a patient”**, **“नया मरीज़ जोड़ें”** or **“নতুন রোগী যোগ করুন”**. A guided interview asks one question at a time, listens for each answer and offers pause, repeat and correction. At the end the doctor reviews and saves. Typing is optional on supported devices; Wispr Flow remains an optional dictation method. The first microphone permission is controlled by the browser. Recognition and generated spoken replies require the configured provider; device voices are an output fallback. No always-on listening or device hardware-button remapping is used.
