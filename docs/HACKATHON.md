# Ayuvox on stage

**Cast**  One presenter plays Dr Sanmay, Sunita Devi and a member of the medicine support team. Dr Ramesh is a fictional colleague. All records and stock belong to the synthetic clinic.

**Before going on stage**  Open the private app on the presentation phone, allow microphone access and try one Hindi question and reply through its speaker. Use the same browser for every role so the handoffs stay in the same clinic. Set the device volume before handing it to the presenter. The centre microphone starts recording inside Ayuvox after first-use consent. Speak, then pause or tap Finish. Navigation opens immediately; changes wait for review. No Wispr setup is required. Allow the app to finish speaking before answering. Use the visible text controls if the room is noisy.

| Time | Presenter says or does | What the audience should see |
| --- | --- | --- |
| 0:00 | Enter the doctor workspace. Let the welcome play, or use the greeting playback control. Pause so the audience hears Sanmay addressed by name. | Today's work is already on screen. |
| 0:15 | **Sanmay:** “Show Sunita Devi's weekly report.” | Sunita's individual report opens. Use its playback control and open a linked patient statement. |
| 0:40 | **Sanmay:** “There’s a new patient, Smira, forty-two. She has diabetes. Follow up every morning for a month, ask about her sugar and medicines.” Ayuvox asks “What time in the morning?” Say “nine”. Then “Actually, make that seven in the evening.” Then “Yes, approve that.” | One sentence becomes a patient record and a monitoring plan. Ayuvox asks only for the missing time, accepts a spoken correction, reads the plan back and saves it on spoken approval. Smira's record opens with the approved plan, waiting for her consent. |
| 1:05 | Switch to Sunita's patient workspace. Play her Hindi welcome. **Sunita:** “मेरा चेक इन शुरू करें।” Confirm consent when prompted. Answer the displayed approved questions in Hindi. For a medication-access question say “मैंने आज अपनी दवा ली। अगली बार दवा खरीदने में मदद चाहिए।” | The patient hears a question, replies and sees her words. Review and submit the answers. |
| 1:45 | **Sunita:** “मेरी रिपोर्ट दिखाइए।” Open the latest check-in evidence. | The audience can follow the report back to the words Sunita confirmed. |
| 2:05 | Switch to the medicine support team. Open Dr Ramesh’s existing request about **Sample medicine D**. Check the inventory, then reply to his request with the displayed quantity. In a fresh clinic it is eight packs. Ask the doctor to discuss the access concern. | The request and response have a visible status. Stock is synthetic. A request for discussion does not place a call. |
| 2:40 | Return as the doctor and open Sunita’s handoff. Read the support team's reply and show the next action. | The medicine question has an owner and a recorded answer. |
| 2:55 | **Presenter:** “The patient speaks in her own language. The doctor can see where the report came from, and the care team can see who is following up.” | Finish on the patient-specific record. |

### If the judges ask

- **“Is that a real voice?”** The browser records your speech. Gemini transcribes it and generates spoken replies. A server-side conversational executor keeps the pending task between turns, reads back consequential changes and runs only the existing authorized actions after a spoken “yes”.
- **“What if it mishears?”** Misheard words are asked about, never guessed: “I heard ‘daites’. Did you mean diabetes?” The original transcript is stored separately from the interpreted request.
- **“Did you call a pharmacy or book a visit?”** This demonstration records a request between workspaces. External calls and appointment bookings require a connected service.
- **“Did the app prescribe medicine?”** The clinician defines and approves monitoring. The patient reports what happened. The support team looks up stock and coordinates access.
