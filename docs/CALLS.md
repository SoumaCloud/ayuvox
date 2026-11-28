# Scheduled telephone check-in for a synthetic tester

The optional Twilio path operates for one pre-provisioned, consenting tester in Supabase mode. The server can place one English check-in call at the active protocol's daily India-time slot. The tester hears the AI disclosure, gives keypad consent, answers each approved question, hears the transcription, and confirms or repeats it. The last confirmation saves the conversation, source quotes and observations together. The browser check-in supports English, Hindi and Bengali.

The tests exercised the protocol through injected provider responses and signed webhook fixtures. No real phone was dialed. Live carrier delivery, speech accuracy, country permissions and callbacks on deployed infrastructure remain unverified.

## Configuration

First provision an authorized synthetic patient membership, a voice-enabled Twilio sender and a tester-owned destination verified in the provider account. Check the account's voice geographic permissions and applicable destination guidance before configuring a real test. [Twilio call resource](https://www.twilio.com/docs/voice/api/call-resource) · [Twilio voice guidance for India](https://www.twilio.com/en-us/guidelines/in/voice)

Configure these server-side environment values in addition to the three Supabase credentials. Leave the feature flag unset until the provider and tester have been provisioned.

| Variable | Value |
| --- | --- |
| AYUVOX_PHONE_ENABLED | Exactly `true` to enable |
| TWILIO_ACCOUNT_SID | Dedicated provider account SID |
| TWILIO_AUTH_TOKEN | Secret for REST and webhook authentication |
| TWILIO_FROM_NUMBER | Voice-capable sending number in E.164 format |
| AYUVOX_TEST_PHONE | The tester's verified E.164 destination |
| AYUVOX_PHONE_TENANT | Synthetic clinic UUID |
| AYUVOX_PHONE_PATIENT | Synthetic patient ID bound to this tester |
| AYUVOX_PHONE_USER | The tester's Supabase Auth UUID |
| AYUVOX_WEBHOOK_ORIGIN | Exact externally reachable HTTPS origin without a trailing slash |
| AYUVOX_CRON_SECRET | Private scheduler bearer secret of at least 32 characters |

The number is set by the operator. The patient sees its last four digits and separately grants monitoring and phone consent inside their authenticated workspace. The grant is bound to the exact provider account, destination, clinic, patient and tester identity. Changing the destination requires a new grant.

## Scheduling and callbacks

Point a trusted HTTPS scheduler at `POST /api/calls/dispatch` every five minutes with `Authorization: Bearer <AYUVOX_CRON_SECRET>`. No patient identifier, phone number, or body is needed. Only an active English plan with 1 to 12 questions and a due slot within the past 15 minutes qualifies. A completed check-in for that plan and India-calendar day suppresses the call. The server reserves the slot before contacting the provider. A timeout, busy line or unanswered call consumes that day's attempt.

Twilio posts signed forms to `/api/calls/hook`. The server validates the exact public URL and form fields against the HMAC signature, account, call ID and allowlisted numbers. Keep the route reachable from Twilio without an interactive hosting sign-in. Reverse proxies must preserve the original path and query. [Twilio webhook signatures](https://www.twilio.com/docs/usage/security) · [Twilio speech and keypad collection](https://www.twilio.com/docs/voice/twiml/gather)

The first prompt discloses that this is an automated test and asks for permission to transcribe fictional answers. Press 1 to begin. During confirmation, press 1 to accept the transcription, 2 to repeat it, or 3 to end the call. Provider call recording is disabled. Twilio processes speech to produce the transcript. The app temporarily stores the current transcript and accepted answers in the restricted tenant aggregate. It discards partial answers on a terminal callback, consent withdrawal, or a later callback outside the call's time limit. The next reserved slot replaces any abandoned run whose callbacks never arrived. Final confirmation runs the same clinical validation and compare-and-swap transaction as the browser workflow. Repeating a callback cannot save another conversation.

Withdrawing phone consent attempts to hang up an active call. Every remaining question and submission also rechecks monitoring consent, phone grant, and the active protocol. Browser-based role switching in the isolated demo cannot enable calls.

## Local verification

```sh
node --test tests/telephone.test.mjs
```

This test injects the REST sender, verifies independent webhook signatures, and covers scheduling races, authorization, decline, transcript replay and correction, callback retries, consent withdrawal, disconnected calls, and evidence persistence.
