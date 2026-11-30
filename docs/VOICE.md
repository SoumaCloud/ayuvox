# Voice in Ayuvox

Use a synthetic patient and an approved monitoring protocol. Open the app on localhost or HTTPS. Grant microphone access when starting patient input. Spoken playback uses a voice installed or available in the browser for the selected language. English, Hindi and Bengali questions have authored translations. A custom question retains the clinician's wording. Language support for recognition depends on the service and device.

## Clinician dictation

Focus the command or protocol text field, hold your configured Wispr Flow shortcut, speak, then release. Review the inserted text, compile the instruction and approve the preview. Wispr supplies the text through its normal desktop integration. The app cannot independently verify the source of pasted or dictated text. The same field accepts typing. [Wispr Flow dictation guide](https://docs.wisprflow.ai/articles/6409258247-starting-your-first-dictation)

## Patient check-in and report playback

Ayuvox uses approved questions as the conversation script. Play the question, record one answer, review or correct its text, and advance to the next question. Browser recognition may send microphone audio to the browser vendor's service. Grant consent before capture and use synthetic content only. Denied permissions, silence, transient failures and unavailable voices leave a text path. Navigation, switching roles or hiding the page should stop capture. A response is eligible for persistence only after a final transcript and review. [Browser speech recognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)

Playback reads the displayed individual or consolidated report aloud on demand. The browser selects a matching voice and prefers a local one. Availability varies by system. An English report should use English playback; changing playback language cannot translate a clinical report. The stored report and its supporting observations are the record. Speech synthesis does not create a downloadable recording. [Browser voice availability](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis/getVoices)

## Optional streaming transcription

Enable the server adapter with an environment-provided OPENAI_API_KEY. A consenting patient can request a short-lived token using POST /api/voice/session with a JSON language of en, hi or bn. The server must authenticate the session, verify an active approved protocol and monitoring consent, rate-limit token creation and return a no-store response. Each credential expires for new connections in 30 seconds. The browser connects a microphone track via WebRTC to OpenAI. The adapter uses a transcription-only gpt-live-transcribe session with the selected language hint. Finish recording commits one turn. Cancel discards it and closes the connection. Only the reviewed text travels to the application. Vendor audio processing and retention depend on account settings. The provider receives no tools or clinician action channel. [Realtime transcription](https://developers.openai.com/api/docs/guides/realtime-transcription) · [Browser WebRTC](https://developers.openai.com/api/docs/guides/voice-webrtc) · [Client secrets](https://developers.openai.com/api/reference/resources/realtime/subresources/client_secrets/methods/create)

## Verification

Run `node --test voice/voice.test.mjs` from the app directory. Eight deterministic tests passed during implementation. Tests exercise approved question parity, typed language selection, final versus interim transcripts, permission failure, supersession, playback language matching, token shape, commit handling and microphone cleanup. They use mocked devices and provider responses. Wispr Flow was found installed on the development Mac. Live dictation, microphone recognition accuracy, end-to-end latency, audible playback and a credentialed provider exchange require a user-device test. During QA, the sandbox's operating-system speech renderer returned empty files for all three languages. No prerecorded demo audio was included on the basis of that attempt.

For a device test, dictate one synthetic protocol in the doctor field, then play and answer a question in each available language using a synthetic patient. Check the editable transcript against what was said, confirm it, and match the saved evidence to the report. Repeat once with microphone permission denied, and once by interrupting playback to record. Verify playback in both individual and portfolio reports. Ordinary scheduled telephone calls are outside this build.

## Talk to Ayuvox

The bottom-center button opens navigation for every role. Browser mic mode starts a single recognition turn when available. Wispr Flow mode focuses the command field, accepts the installed app’s dictated text, and remembers the input preference. Ayuvox maps a final or submitted command to a permitted view or a reviewable action. Partial words cannot navigate. The patient check-in requires its own consent before collecting answers.

Wispr’s MCP connector exposes meeting and note tools. Its published integration does not expose a live microphone or dictation-history API. The app uses standard Wispr text insertion, browser recognition and its own role-aware interpreter. [Wispr MCP documentation](https://docs.wisprflow.ai/articles/9551372685-connect-an-mcp-client-to-wispr-flow-remote-mcp-server)

The latest Talk sheet opens straight into a single listening turn. Select a language to use regional input and replies and toggle Spoken replies for automatic confirmations. Explicit report playback and the spoken guided interview are user-initiated actions. On supported devices, short new-patient requests can launch a one-question-at-a-time English, Hindi or Bengali interview. Partial speech and navigation commands cannot submit a patient record. The review form stays editable and saving is explicit. Hindi and Bengali briefings use structured record counts; clinical quotes and arbitrary clinician text retain their source language. Language support comes from authored prompts and summaries plus browser speech APIs. The Wispr connector exposes meeting data rather than live synthesis.

## Hosted dictation for professional and patient workspaces

A signed-in doctor, patient or programme reviewer can submit a recorded utterance to the server's `POST /api/voice/transcribe` endpoint when `voiceHosted` is true in the session. In Supabase mode, configure `OPENAI_API_KEY` on the server. To permit provider spending in isolated demo sessions, also explicitly set `AYUVOX_DEMO_HOSTED_STT=true`. The demo option defaults to false.

The browser requests permission to send synthetic speech to OpenAI for transcription. The multipart fields are `audio`, `language` (`en`, `hi`, or `bn`), and `consent=true`. The server enforces four MiB per audio file, a 30-second provider timeout, and ten accepted upload attempts per tenant/user per minute. Demo sessions share an additional budget of 40 attempts per hour. Patients must retain monitoring consent. The service sends the audio with a generic filename and a language hint to `gpt-transcribe`, and returns the provider's transcript for review. The application does not persist the recording. A later, explicitly submitted clinical action may retain the reviewed text.

The upload path is separate from patient WebRTC transcription. Tests exercised all three roles and languages using a stubbed provider, consent rejection, file and request validation, authentication and rate limits. Those tests do not measure real recognition accuracy or network latency. [OpenAI file transcription](https://developers.openai.com/api/docs/guides/speech-to-text)

## Wispr input and OpenAI spoken replies

The app's input controls now focus a reviewable field for Wispr Flow. On desktop, use the installed Flow shortcut. On phones, select the Flow keyboard and its microphone. Ayuvox receives the text Flow inserts and applies its permission-checked commands after confirmation. The official Wispr MCP supplies meeting context. It has no documented live microphone tool. The app cannot detect whether an inserted passage was dictated or typed.

OpenAI generates the reply audio through the authenticated server route POST /api/voice/speak. Configure OPENAI_API_KEY privately and enable AYUVOX_DEMO_OPENAI_SPEECH=true for synthetic demo use. The app requests permission to send reply text and identifies the audio as AI-generated. It shows a configuration message when unavailable. Audio is streamed with no-store headers and playback can be stopped.

The hackathon adapter uses the documented Speech API with gpt-4o-mini-tts and marin. OpenAI currently schedules this API's model shutdown for January 6, 2027. Migrate this adapter to the recommended Realtime output before that date. Tests use stubbed provider audio and cannot establish pronunciation quality. [OpenAI speech guide](https://developers.openai.com/api/docs/guides/text-to-speech)

## Current unified interface

The latest interface uses one central microphone to start an in-app browser recognition turn. The earlier Wispr-only input was superseded. Patient check-ins, notes and guided intake use browser capture with visible stop controls and editable text. OpenAI spoken output falls back to a matching installed voice when the service is unavailable. Device playback is explicitly labelled. A repeated provider failure is held for ten minutes in the same workspace and tab. The app is tap-to-talk.

## Gemini voice provider

Set GEMINI_API_KEY and AYUVOX_VOICE_PROVIDER=gemini on the server. The existing demo speech and hosted-transcription enablement flags also apply to Gemini. The session identifies the configured provider. Playback and recording ask for fresh permission when the provider changes.

Gemini speech uses the Interactions API with gemini-3.8-flash-lite-tts, an exact transcript, separate style metadata, Kore and store=false. Its WAV response is validated before playback. Transcription uses gemini-3.5-flash-lite with inline audio, an instruction to transcribe the original script and deterministic generation settings. It receives no patient filename. The existing role, consent, input-size and quota checks remain in front of both routes.

Override the model names with GEMINI_TTS_MODEL and GEMINI_TRANSCRIPTION_MODEL when required. An unavailable speech service falls back to an installed voice and identifies the source. A transcription failure keeps the reviewable field available. The browser receives no provider key.

The microphone prefers Gemini recording once configured, with explicit recording permission. Tap again to finish each recording. Provider tests use synthetic generated speech. Human microphone accuracy and pronunciation require device rehearsal.
