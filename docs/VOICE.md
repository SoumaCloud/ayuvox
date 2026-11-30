# Voice in Ayuvox

Use fictional patient details. Open **Talk to Ayuvox** in a signed-in workspace and use Wispr Flow to dictate into the focused field. Ayuvox receives the text inserted by Flow. You can edit it, then press **Continue** or Enter. A clarification appears above the next answer field. Enable **Spoken replies** to hear it in the selected language. **Continue the conversation** brings the command field back after navigation.

## Using Flow on your device

| Device | How to dictate |
| --- | --- |
| Mac | Hold your configured Flow shortcut as you speak and release it to insert the text. Apple keyboards normally use Fn. Macs without that key may use Control + Option. |
| Windows | Hold your Flow shortcut as you speak and release it. The default is Control + Windows. |
| iPhone | Focus the field and choose the Flow keyboard. Tap its microphone, speak, and tap the checkmark. |
| Android | Leave the field focused with the keyboard showing. Tap the Flow Bubble, speak, and tap its checkmark. |

Install Flow, sign in and finish its microphone and platform permission setup before first use. Ayuvox focuses the editable field when you open Talk. The Flow shortcut, keyboard or bubble starts dictation. [Wispr Flow setup and dictation](https://docs.wisprflow.ai/articles/6409258247-starting-your-first-dictation)

## Reviewed conversations

- **Doctor.** Dictate a patient question, monitoring schedule, or clinical instruction. Review the selected patient and proposed plan. Approving a version activates monitoring subject to consent.
- **Patient.** Consent to the synthetic check-in, hear or read each approved question, and dictate into the answer field. Review the text before advancing. The final review screen submits the conversation. A custom question preserves the clinician’s wording.
- **Medicine access.** Open an authorized case or discussion, dictate into the message field, review it, and send. The application records the request or reply in the case history.

Talk, guided intake, approved check-ins and message fields all use Flow’s normal operating-system text insertion. Keyboard editing and pasting are available in those fields. Only confirmed text enters interpretation or clinical submission. A written answer or question remains visible when playback is unavailable.

## Spoken output

Choose English, Hindi or Bengali. When the service is configured, Gemini generates speech from the app’s reply or report text. Ayuvox identifies the active output source. On supported devices, an available matching device voice can read the same text when hosted playback is unavailable. Use the written report to follow the links to individual observations and their source statements.

## Verification

The integration tests simulate text insertion, clarification responses and audio playback. They exercise the real app, HTTP handlers and synthetic store. On an actual demonstration device, dictate one sentence with Flow, verify its text in the correct field, and listen to the returned reply in each required language. [Verification instructions](TESTING.md)

The deployed assistant selection is OpenAI for free-form task interpretation, with Gemini retained for spoken playback. Wispr Flow supplies incoming dictation through its official desktop shortcut or mobile keyboard/Bubble. There is no live Wispr browser SDK or microphone bridge in this app. Ordinary navigation uses local routing first to reduce provider requests. Unknown or ambiguous people require clarification. The assistant does not place carrier calls or book confirmed appointments through these commands.
