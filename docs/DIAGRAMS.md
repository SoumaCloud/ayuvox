# Ayuvox architecture in diagrams

Every diagram below is drawn from the code as it is today and renders directly on GitHub (Mermaid). Each one is followed by what it shows and why it matters. All patient data in Ayuvox is fictional.

1. [Use cases: who does what](#1-use-cases-who-does-what)
2. [System context: what talks to what](#2-system-context-what-talks-to-what)
3. [Components: the code modules](#3-components-the-code-modules)
4. [Deployment: where it runs](#4-deployment-where-it-runs)
5. [Domain model: the core objects](#5-domain-model-the-core-objects)
6. [Data model: what is stored](#6-data-model-what-is-stored)
7. [Sequence: one spoken turn](#7-sequence-one-spoken-turn)
8. [Sequence: a report from doctor to patient](#8-sequence-a-report-from-doctor-to-patient)
9. [State: the conversational task](#9-state-the-conversational-task)
10. [State: a monitoring plan](#10-state-a-monitoring-plan)
11. [State: a medicine-access case](#11-state-a-medicine-access-case)
12. [Activity: a patient’s daily check-in](#12-activity-a-patients-daily-check-in)
13. [Trust boundaries: what the AI may and may not do](#13-trust-boundaries-what-the-ai-may-and-may-not-do)

---

## 1. Use cases: who does what

```mermaid
flowchart LR
  D([Doctor])
  P([Patient])
  M([Medicine-access team])
  subgraph Ayuvox
    U1[Add a patient by voice]
    U2[Prepare and approve a monitoring plan]
    U3[Dictate and save a reviewed report]
    U4[Review readings, evidence and follow-ups]
    U5[Answer check-in questions by voice]
    U6[Log a sugar reading]
    U7[Hear the doctor's report]
    U8[Ask the doctor for help]
    U9[Grant or withdraw consent]
    U10[Check inventory]
    U11[Move a shared case forward]
    U12[Verify the problem was resolved]
  end
  D --- U1 & U2 & U3 & U4
  P --- U5 & U6 & U7 & U8 & U9 & U12
  M --- U10 & U11
```

**What it shows.** The three roles and every task they can complete. Every task on this chart can be done by speaking, and the forms remain for manual editing.

**Why it matters.** Each role sees only its own workspace. The doctor sees assigned patients. The patient sees only their own record. The access team sees only cases the patient agreed to share.

---

## 2. System context: what talks to what

```mermaid
flowchart TB
  user([Doctor / Patient / Access team<br/>phone or laptop browser])
  subgraph Ayuvox server
    app[Web app<br/>app/ + voice/]
    api[HTTP API<br/>server/api.mjs]
    asst[Conversational executor<br/>server/assistant.mjs]
    engine[Domain engine<br/>core/engine.mjs]
  end
  db[(Workspace store<br/>SQLite / Cloudflare D1 / Supabase)]
  gem[Google Gemini<br/>speech-to-text, speech, fallback understanding]
  tw[Twilio<br/>optional phone check-ins]
  user -- HTTPS, same-origin cookie --> app
  app --> api
  api --> asst --> engine
  api --> engine
  engine --> db
  api -- recordings, reply text --> gem
  asst -. only when rules cannot understand .-> gem
  api -. signed webhooks .-> tw
```

**What it shows.** The browser never talks to an AI provider directly. Every request passes the server, which holds all keys and checks the person's role first.

**Why it matters.** Provider keys never reach the browser. Gemini is called only for transcription, spoken replies, and the rare sentence the built-in rules cannot understand, which keeps costs low.

---

## 3. Components: the code modules

```mermaid
flowchart LR
  subgraph Browser [app/ and voice/: browser]
    main[main.mjs<br/>routing and rendering]
    talk[talk.mjs<br/>the talk sheet]
    pages[doctor.mjs / patient.mjs /<br/>concerns.mjs / inventory.mjs / records.mjs]
    vb[voice/browser.mjs<br/>capture and playback]
  end
  subgraph Server [server/]
    api[api.mjs<br/>auth, quotas, routes]
    asst[assistant.mjs<br/>interpret → task → read-back → run]
    tr[transcription.mjs]
    sp[speech.mjs / gemini.mjs]
    tel[telephone.mjs]
    store[store.mjs / supabase.mjs]
  end
  subgraph Core [core/: pure domain rules]
    eng[engine.mjs<br/>execute + project]
    proto[protocol.mjs<br/>plan compiler]
    recs[clinical-records.mjs]
    notes[notes.mjs]
    req[support-requests.mjs]
  end
  talk --> main --> api
  vb --> tr
  vb --> sp
  api --> asst --> eng
  api --> eng
  eng --> proto & recs & notes & req
  api --> store
  api --> tel
```

**What it shows.** Three layers. The browser draws screens and records speech. The server checks identity and runs the assistant. `core/` holds the rules of care: who may do what, with which consent.

**Why it matters.** The assistant never writes data itself. It calls the same `execute()` function a button does, so a voice action can never skip a rule that a form must follow.

---

## 4. Deployment: where it runs

```mermaid
flowchart LR
  subgraph Local [Local or Docker]
    node[Node 22+<br/>server/local.mjs]
    sqlite[(SQLite file<br/>.runtime/)]
    node --> sqlite
  end
  subgraph Hosted [Hosted demo]
    worker[Cloudflare Worker<br/>dist/ bundle]
    d1[(D1 database)]
    worker --> d1
  end
  subgraph Live [Configured clinic]
    worker2[Same server code]
    supa[(Supabase Postgres<br/>with row-level security)]
    worker2 --> supa
  end
```

**What it shows.** One codebase, three ways to run it. Demo clinics use SQLite or D1. A configured clinic uses Supabase, where the database itself enforces who can read each row.

**Why it matters.** The same tests cover every mode, because storage sits behind one small interface (`read` and a compare-and-swap `save`).

---

## 5. Domain model: the core objects

```mermaid
classDiagram
  class Patient {
    id
    name
    age
    language
    condition
    medications[]
    consent: monitoring, sharing
  }
  class Protocol {
    id
    version
    status: draft|active|paused|ended|superseded
    time
    duration
    language
    questions[]
    clinicianApproval?
  }
  class Conversation {
    id
    at
    language
    turns[]
    unanswered[]
  }
  class Observation {
    id
    topic
    quote
    verification
  }
  class Concern {
    id
    kind: affordability|safety|clinical
    status
    evidence
    history[]
  }
  class Measurement {
    id
    name
    value
    unit
    verification
    revisions[]
  }
  class ClinicianNote {
    id
    sourceText
    text
    status: reviewed
  }
  class SupportRequest {
    id
    kind: stock|discussion
    direction
    status
  }
  class AssistantMemory {
    task?
    log[]
    receipts[]
    lastPatientId
  }
  Patient "1" --> "*" Protocol : monitored by
  Protocol "1" --> "*" Conversation : collects
  Conversation "1" --> "*" Observation : produces
  Observation "1" --> "0..1" Concern : may raise
  Observation "1" --> "0..1" Measurement : may capture
  Patient "1" --> "*" ClinicianNote : reports
  Patient "1" --> "*" SupportRequest : discussions
  Concern "1" --> "*" SupportRequest : linked case
```

**What it shows.** A patient answer becomes a `Conversation`, which becomes `Observation`s (exact quotes), which can raise a `Concern` or capture a `Measurement`. `AssistantMemory` holds each user's in-progress spoken task.

**Why it matters.** This is the evidence chain. Every concern and report links back to the patient's own words, so a doctor can always check why something was flagged.

---

## 6. Data model: what is stored

```mermaid
erDiagram
  DEMO_WORKSPACES {
    text id PK
    int revision
    text state "the whole clinic as JSON"
  }
  DEMO_SESSIONS {
    text digest PK "SHA-256 of the cookie"
    text workspace FK
    text role
    int expires
  }
  VOICE_LIMITS {
    text subject PK
    int bucket
    int count
  }
  DEMO_WORKSPACES ||--o{ DEMO_SESSIONS : "opened by"
```

**What it shows.** Demo mode keeps each clinic as one JSON document with a revision number. Sessions store only a hash of the cookie, never the cookie. `VOICE_LIMITS` counts requests per minute and per hour to cap provider costs.

**Why it matters.** Every write is a compare-and-swap: save only if the revision is unchanged, otherwise re-read and retry. Two people acting at the same moment can never overwrite each other. Supabase mode adds relational tables and row-level security; see [DATABASE.md](DATABASE.md).

---

## 7. Sequence: one spoken turn

```mermaid
sequenceDiagram
  autonumber
  actor Dr as Doctor
  participant B as Browser (talk sheet)
  participant A as /api/assistant
  participant X as assistant.mjs
  participant G as Gemini
  participant E as engine.execute()
  participant S as Store
  Dr->>B: taps mic, speaks
  B->>A: /api/voice/transcribe (recording)
  A->>G: transcribe
  G-->>B: transcript text
  B->>A: text, language, requestId
  A->>S: read workspace (revision r)
  alt requestId already seen
    A-->>B: stored reply (nothing runs twice)
  else new request
    A->>X: understand(text)
    X->>X: rules interpreter
    opt rules found nothing
      X->>G: structured interpretation
      G-->>X: fields + quoted source words
      X->>X: keep only values grounded in the transcript
    end
    X->>X: merge into pending task, find what is missing
    alt still missing or uncertain
      X-->>A: one short question
    else complete and user said yes
      X->>E: existing domain action(s)
      E-->>X: new state, or a refusal
    end
    A->>S: save if revision is still r (else retry)
    A-->>B: reply, task, navigation, fresh dashboard
  end
  B->>Dr: speaks the reply, updates the screen
```

**What it shows.** The full path of one sentence. The assistant asks while anything is missing or unclear. It acts only after a spoken "yes" to a full read-back, and only through `execute()`.

**Why it matters.** A network retry cannot save twice (the `requestId` receipt). A concurrent edit cannot be lost (the revision check). The reply describes what was really saved, never what was intended.

---

## 8. Sequence: a report from doctor to patient

```mermaid
sequenceDiagram
  actor Dr as Doctor
  actor Pt as Patient
  participant Ay as Ayuvox
  Dr->>Ay: "Make a report for Ravi Mehta. She reports better sleep."
  Ay-->>Dr: "Report for Ravi Mehta: 'She reports better sleep.' Save it as reviewed?"
  Dr->>Ay: "No, I meant Ananya" / "add that her appetite is normal"
  Ay-->>Dr: updated read-back
  Dr->>Ay: "Yes, save it"
  Ay->>Ay: saveClinicianNote(reviewed, original transcript kept)
  Ay-->>Dr: "Saved the reviewed report for Ananya Sen."
  Pt->>Ay: "Play my doctor's report"
  Ay-->>Pt: reads the reviewed wording (never the raw dictation)
```

**What it shows.** A report can be re-targeted and edited by voice before saving. The patient hears only the reviewed wording.

**Why it matters.** The doctor's raw dictation stays visible only to the doctor, so the patient never hears an unreviewed draft.

---

## 9. State: the conversational task

```mermaid
stateDiagram-v2
  [*] --> Asking: new intent (enroll, plan, note, reading, message, case update)
  Asking --> Asking: answer fills a field / correction
  Asking --> Clarifying: uncertain word ("daites" → diabetes?)
  Clarifying --> Asking: yes / no / new value
  Asking --> Confirming: all essential fields known → read-back
  Confirming --> Asking: correction ("make that 7 pm")
  Confirming --> Done: unchanged "yes"
  Confirming --> Asking: "no" → "What should I change?"
  Done --> [*]: domain action succeeded, reply says what happened
  Confirming --> Confirming: action refused → error spoken, task kept
  Asking --> [*]: "cancel"
  Confirming --> [*]: "cancel"
```

**What it shows.** The pending task the assistant remembers between turns, saved per user in the workspace.

**Why it matters.** "Nine" continues the same setup instead of starting over. A refused action keeps the task, so the person can fix it by voice.

---

## 10. State: a monitoring plan

```mermaid
stateDiagram-v2
  [*] --> Draft: compile(instruction)
  Draft --> Draft: clinician approves early (patient not yet consented)
  Draft --> Active: clinician approves (consent given)
  Draft --> Active: patient grants consent after early approval
  Active --> Paused: consent withdrawn / doctor pauses
  Paused --> Active: doctor resumes (consent required)
  Active --> Superseded: newer version approved
  Active --> Ended: end date or doctor ends it
  Ended --> [*]
  Superseded --> [*]
```

**What it shows.** A plan becomes active only with both the doctor's approval and the patient's monitoring consent, in either order.

**Why it matters.** The doctor can approve by voice at enrolment, and the plan never runs on a patient who has not agreed.

---

## 11. State: a medicine-access case

```mermaid
stateDiagram-v2
  [*] --> Reported: patient answer raises a concern
  Reported --> Assigned: doctor shares it (needs sharing consent)
  Assigned --> Acknowledged: access team
  Acknowledged --> InReview: access team
  InReview --> VerificationPending: access team records an outcome
  VerificationPending --> Resolved: patient confirms help arrived
  VerificationPending --> Reported: patient says still unresolved
  Assigned --> Reported: sharing consent withdrawn
  Resolved --> [*]
```

**What it shows.** The path from "I need help" to "the help reached me". Steps follow a fixed order, and each records who acted, when and why.

**Why it matters.** Only the patient can close a case. The team cannot mark its own work as done.

---

## 12. Activity: a patient’s daily check-in

```mermaid
flowchart TD
  start([Patient taps Begin check-in]) --> consent{Monitoring consent<br/>and active plan?}
  consent -- no --> stop[Explain and offer a message to the doctor]
  consent -- yes --> q[Ayuvox speaks the next approved question<br/>in the patient's language]
  q --> rec[Patient answers by voice or text]
  rec --> more{More questions?}
  more -- yes --> q
  more -- no --> review[Patient reviews all answers]
  review --> submit[Submit]
  submit --> obs[Each answer saved as an exact-quote observation]
  obs --> rules{Safety, access or<br/>clinical signal?}
  rules -- yes --> concern[Concern created for clinician review]
  rules -- no --> done([Weekly report updated])
  concern --> done
```

**What it shows.** Questions come only from the doctor-approved plan. Answers are saved word for word, and signals raise concerns for a human to review.

**Why it matters.** The AI never invents a question or interprets symptoms on its own. It collects the patient's words, and a clinician decides.

---

## 13. Trust boundaries: what the AI may and may not do

```mermaid
flowchart LR
  subgraph May [The assistant may]
    a1[Understand speech in English, Hindi, Bengali]
    a2[Ask one short clarifying question]
    a3[Read back a proposed change]
    a4[Navigate dashboards immediately]
    a5[Run an approved, authorized domain action]
  end
  subgraph MayNot [The assistant may not]
    b1[Save without a spoken yes]
    b2[Guess a patient, dose, diagnosis or time]
    b3[Prescribe or change medication]
    b4[Claim a call, save or send that did not happen]
    b5[Share data without patient consent]
  end
```

**What it shows.** The rules the code enforces in `server/assistant.mjs` and `core/engine.mjs`, not just in the prompt.

**Why it matters.** These are tested behaviours (`tests/assistant.test.mjs`): a dose change is refused, a misheard diagnosis is asked about, and a retried approval does not save twice.
