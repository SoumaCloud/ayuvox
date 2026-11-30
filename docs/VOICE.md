# Voice in Ayuvox

Tap **Talk to Ayuvox** in a signed-in workspace. No separate dictation app, keyboard or Wispr account is required. First use explains the selected provider and asks for voice consent; the browser controls microphone permission. Speak in English, Hindi or Bengali. A pause ends a turn on browsers with audio analysis; **Finish** is always available. The recording stops before upload and the transcript appears in an editable field. Navigation runs immediately. Changes open a review form and require an explicit save.

## Speaking naturally

Tap the microphone and say what you need; you do not have to use exact phrases. Ayuvox keeps the task open across turns, asks one short question for each missing or uncertain detail, accepts corrections (“actually, seven in the evening”, “no, I meant Sunita”, “ask about sleep too”) and reads back any change before saving. Say “yes” to approve or “cancel” to discard. The conversation history is shown in the sheet and the dashboard updates as soon as a change is saved. Replies follow the language actually spoken. Forms remain available for manual editing.

## Conversation and actions (manual and earlier flows)

- **Doctor:** say “Show my patients”, “Prepare a report for Ananya Sen”, or “Add a patient”. Guided intake speaks each missing question, records the answer and advances. The final patient details and monitoring plan remain editable and require review and approval.
- **Patient:** start a consented check-in, hear the approved question and speak the answer. The app proceeds to the next question, retaining the words for final review. Only **Submit check-in** saves the visit. Ask to hear a report or prepare a private request to the assigned doctor.
- **Medicine access:** say “Show low stock”, open authorized cases or discussions, and speak into message forms. Review and send explicitly. No carrier call or stock reservation is implied.

**Continue the conversation** returns to listening after ordinary page navigation. Clarification turns retain bounded conversation context. Close, hide the app or start typing to interrupt a recording; the microphone tracks are released. Audio analysis runs locally only to detect pauses. Supported provider APIs transcribe the speech; Ayuvox does not implement speech recognition. A recording is held in memory, limited to 60 seconds / 4 MiB, and sent to a same-origin server endpoint. Provider keys remain on the server.

Typing, editing and optional operating-system dictation remain available. Speak controls are available in doctor instructions, check-ins, guided intake and editable report/message forms. Clinical changes, consent, messages and final submissions retain their existing explicit review controls.

## Providers

The current MVP uses Gemini for transcription, task interpretation and spoken output, with the saved server-side key. Common navigation uses local routing to avoid an unnecessary model request. The schema-validated task module can only suggest role-allowed navigation or a review form. It cannot save clinical data, prescribe or place telephone calls. Unknown patients require clarification.

The configured defaults are Gemini 3.5 Flash-Lite for transcription/task interpretation and Gemini 3.8 Flash-Lite TTS for generated spoken output. Speech playback accepts the provider's WAV response. If hosted playback fails, an installed matching device voice can read the visible text, with the source identified. Provider and model selection can be configured server-side. OpenAI remains an optional adapter; its previously configured project had no API credit. There is no silent model-provider failover.

Wispr's remote MCP exposes saved meeting material rather than a live browser microphone. It is not required for the app's main voice flow.

## Verification

Automated microphone and provider responses exercise recording, transcript routing, reviewed report persistence, Hindi check-in progression and medication-inventory navigation. Unit tests cover pause completion, cancellation, consent, codec selection, WAV playback and access boundaries. A local browser check observed the real microphone enter Listening and return to the dashboard on close. Physical human speech accuracy and iPhone/Android behavior still need device testing. Generated-audio provider checks are recorded separately in [TESTING.md](TESTING.md).
