import {listen, speak, stopVoice, finishListening, voiceCapabilities} from '../voice/browser.mjs';
import {icon} from './icons.mjs';
import {continuousTalkEnabled,setContinuousTalk,preferredTalkLanguage, setTalkLanguage, spokenFeedbackEnabled, setSpokenFeedback, talkExamples, talkHelp} from './spoken-replies.mjs';

const language = tag => ['en','hi','bn'].includes(tag?.split('-')[0]) ? tag.split('-')[0] : 'en';
const normalize = text => text.normalize('NFKC').toLowerCase().replace(/['’]s\b/g, '').replace(/\b(?:mr|mrs|miss|ms)\.?\s+(?=\p{L})/gu,'').replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
const wordIn = (text, term) => (' ' + text + ' ').includes(' ' + term + ' ');

const sampleAliases = {
  'ananya sen':['अनन्या सेन','অনন্যা সেন'],
  'ravi mehta':['रवि मेहता','রবি মেহতা'],
  'mira das':['मीरा दास','মীরা দাস']
};

function namedPatient(text, patients) {
  const full = [], partial = [];
  for (const p of patients) {
    if (!p.name || !p.id) continue;
    const name = normalize(p.name);
    const aliases = [name,...(sampleAliases[name] || [])];
    if (aliases.some(alias => wordIn(text,alias) || wordIn(text,alias+'র') || wordIn(text,alias+'ের')) ||
        wordIn(text, normalize(p.id))) full.push(p.id);
    else if (aliases.some(alias => alias.split(' ').some(word => word.length>=3 && wordIn(text,word)))) partial.push(p.id);
  }
  if(full.length===1 && partial.length && !normalize(patients.find(p=>p.id===full[0]).name).includes(' '))throw new Error('Several records match that name. Open the patient directory and select the correct patient.');
  if (full.length > 1 || (!full.length && partial.length>1)) throw new Error('Use one full patient name for this command.');
  if (full.length && partial.length && !partial.every(other => {
    // A surname shared by the named record and another record is unambiguous
    // only when the other record has no independent matching word.
    const selected = patients.find(p=>p.id===full[0]);
    const second = patients.find(p=>p.id===other);
    return normalize(second.name).split(' ').every(w=>!wordIn(text,w)||wordIn(normalize(selected.name),w));
  })) throw new Error('Use one full patient name for this command.');
  if (!full.length && partial.length === 1) {
    const candidate = patients.find(p=>p.id===partial[0]);
    const words = normalize(candidate.name).split(' ');
    for (const [i,w] of text.split(' ').entries()) {
      if (!words.includes(w)) continue;
      const next = text.split(' ')[i+1];
      if (next && !words.includes(next) && !/^(?:weekly|report|briefing|record|please|now|care|monitoring|ask|show|and|for|has|needs|on|at|in|today|every|daily|with|to|follow|labs|laboratory|blood|glucose|results|measurements|medications|concerns|history|timetable|schedule|plan|check|patient|agent|protocol|s)$/.test(next)) {
        throw new Error('Use the full patient name shown in your patient list.');
      }
    }
  }
  return full[0] || partial[0];
}

const patterns = {
  home:/\b(home|overview|dashboard|my care|start page)\b|होम|मुख्य पृष्ठ|पहला पन्ना|डैशबोर्ड|শুরুর পাতা|প্রথম পাতা|ড্যাশবোর্ড|হোম/,
  report:/\b(weekly|briefing|report|summary|summarize|summarise|summaries|compare)\b|रिपोर्ट|सारांश|ব্রিফিং|রিপোর্ট|প্রতিবেদন|সারাংশ/,
  reports:/\b(reports|briefings)\b|रिपोर्टों/,
  read:/\b(read|listen|play|aloud|speak|hear)\b|पढ़कर|पढ़ सुन|सुनाओ|सुनाइ|सुनाए|सुनाएँ|শোনাও|শোনান|শুনাও|শুনতে|পড়ে শোনান/,
  plans:/\b(protocols|care plans|monitoring agents|monitoring plans|my care plan|approved plan)\b|मेरी देखभाल योजना|আমার পরিচর্যা পরিকল্পনা/,
  plan:/\b(protocol|agent|monitor(?:ing)?|care plan|monitoring plan|check in plan|check in schedule|reschedule)\b|निगरानी|देखभाल योजना|পরিচর্যা পরিকল্পনা|পর্যবেক্ষণ/,
  mutation:/\b(create|draft|set up|build|start|change|update|edit|pause|resume|end|stop|adjust|prepare|schedule|assign|share|resolve|verify|reopen|record|acknowledge|approve|submit|grant|revoke|disable|enable|cancel|delete|terminate)\b|बनाओ|बनाएं|बदल|তৈরি|বদল|বন্ধ/,
  followups:/\b(follow ups?|followups?|concerns?|attention|unresolved|outstanding|worries|affordability|afford|refill|review queue|safety issues?)\b|फ़ॉलो|फॉलो|चिंता|উদ্বেগ|ফলো/,
  cases:/\b(cases?|assignments?|assigned|requests?|programme|program|assistance|outcomes?)\b|केस|मामले|কেস|সহায়তা/,
  sharing:/\b(consent|shar(?:e|ing)|permissions?|preferences|privacy)\b|सहमति|साझा|शेयरिंग|অনুমতি|সম্মতি|শেয়ারিং/,
  checkin:/\b(check ins?|checkins?|check in|checkin|patient conversation|daily questions|daily call)\b|चेक इन|चेकइन|रोज़ की बातचीत|চেক ইন|চেকইন|আজকের প্রশ্ন/,
  directory:/\b(patients|patient directory|patient list|patient roster|everyone)\b|रोगियों|मरीज़?ों|मरीज़? की सूची|रोगी सूची|রোগীদের|রোগীর তালিকা|রোগী তালিকা/,
  account:/\b(account|switch roles?|switch workspace|sign in settings|log ?out|sign ?out)\b|खाता|অ্যাকাউন্ট/,
  help:/\b(help|demo guide|walkthrough|walk through|how do i)\b|मदद|सहायता गाइड|সাহায্য/,
  portfolio:/\b(portfolio|overall|consolidated|all (?:my |the )?patients|practice wide|team briefing|programme|program)\b|सभी मरीज|সব রোগী/,
  patientRef:/\b(this patient|current patient|selected patient|their report|their care)\b|इस मरीज़|उसकी रिपोर्ट|उनकी रिपोर्ट|এই রোগী|তার রিপোর্ট/
};

function unknownTarget(text, patient) {
  // Statements containing a named addressee should not fall through to the
  // currently selected record. Durations and general clinical instructions are
  // common legitimate "for" phrases and do not identify a patient.
  const phrase = text.match(/\b(?:for|about|of) (?:patient )?([\p{L}\p{M}\p{N}]+)/u)?.[1];
  if (patient && phrase) {
    const name = normalize(patient.name);
    const parts = [name,...(sampleAliases[name] || [])].flatMap(n=>n.split(' '));
    if (parts.includes(phrase) || phrase === normalize(patient.id)) return false;
    // Names mentioned elsewhere cannot override the explicitly targeted record.
    if (text.includes('for patient ') || text.includes('about patient ')) return true;
  }
  if (phrase && !/^(?:this|the|a|an|my|our|me|all|each|every|patients?|\d+|one|two|three|four|five|six|seven|fourteen|thirty|pain|sleep|appetite|mobility|medication|side|recovery|cost|affordability|adherence|concerns?|review|safety)$/.test(phrase)) return true;
  const identifier = text.match(/\bpatient (#?\d+|p\d+)\b/)?.[1];
  if (identifier) return identifier !== patient?.id;
  return false;
}

export function resolveTalk(input, context) {
  const text = String(input || '').trim();
  if (!text || text.length > 4000) throw new Error('Enter a command of 1 to 4,000 characters.');
  const normalized = normalize(text);
  const role = context.role;
  if (!['doctor','patient','pharma'].includes(role)) throw new Error('Open a workspace to use voice commands.');
  const localEnrollment = /(?:नया|नए|नये|नई) (?:मरीज़?|रोगी)|(?:मरीज़?|रोगी) (?:का पंजीकरण|को जोड़|जोड़)|नवीन रोगी|নতুন (?:রোগী|পেশেন্ট)|রোগী (?:যোগ|নিবন্ধন|রেজিস্টার)/u.test(normalized);
  if(role==='doctor' && (localEnrollment || /\b(?:new patient|patient (?:intake|registration|enrolment|enrollment)|(?:register|admit|onboard|add|enrol|enroll|create) (?:a |a new |new |another |the )?patient)\b/.test(normalized)))return {type:'enroll',text,language:language(context.language)};
  const patients = Array.isArray(context.patients) ? context.patients : [];
  const named = role === 'pharma' ? null : namedPatient(normalized, patients);
  const current = patients.find(p=>p.id===context.patientId)?.id;
  const has = key => patterns[key].test(normalized);
  const result = (type, patientId) => ({type,text,language:language(context.language),...(patientId ? {patientId} : {})});
  const unknown = () => { throw new Error('Try one of the example commands or say which workspace view you want to open.'); };
  const target = patients.find(p=>p.id===named);
  if (role === 'doctor' && (unknownTarget(normalized,target) || !named && !has('patientRef') && /[’']s\s+(?:weekly |care )?(?:plan|record|report|briefing)/i.test(text))) {
    throw new Error('I couldn’t match that patient. Use a full name from your patient list.');
  }

  if (role === 'patient' && (unknownTarget(normalized,target) || !named && /[’']s\s+(?:weekly |care )?(?:plan|record|report|briefing)/i.test(text))) {
    throw new Error('Your workspace contains your own care record. Try “Open my report”.');
  }
  if(role==='pharma' && /\b(?:stock|inventory|reorder|supplies)\b|भंडार|स्टॉक|দরকারি মজুত|মজুত|স্টক/.test(normalized))return result(/low stock|below|reorder|कम (?:स्टॉक|भंडार)|(?:স্টক|মজুত) কম|কম (?:মজুত|স্টক)/.test(normalized)?'lowStock':'inventory');
  if(role==='doctor' && !named && !has('patientRef') && /[’']s\s+(?:lab|blood|glucose|measurement|medicine)/i.test(text))throw new Error('I couldn’t match that patient. Use a full name from your patient list.');
  if(role!=='pharma' && /\b(?:labs?|laboratory|measurements?|blood sugar|glucose|hba1c|medicine list|medication list|medications|medicines)\b|जाँच के नतीजे|शुगर|रक्त शर्करा|জরিপের ফল|পরীক্ষার ফল|রক্তের শর্করা|সুগার/.test(normalized) && !has('mutation') && !has('plan') && !has('followups')){
    const id=named||current||(role==='patient'?patients[0]?.id:null);
    if(!id&&role==='doctor')throw new Error('Which patient? Include the full patient name when asking for lab results.');
    return result('labs',id);
  }
  if (has('account')) return result('account');
  if (has('help')) return result('help');
  if (role === 'doctor') {
    // Treatment/workflow changes go to a review editor even if the sentence
    // also mentions a weekly report or asks for an audio response.
    if (has('mutation') && (has('plan') || /\b(plan|ask about)\b/.test(normalized))) return result('plan', named || current);
    if (!has('report') && !has('reports') && (has('followups') || has('cases'))) {
      return result(has('mutation') && !/\b(follow ups?|concerns?)\b/.test(normalized)?'command':'followups', named || (has('patientRef')?current:undefined));
    }
    if (has('plans')) return result('plans',named);
    if (has('plan')) return result('plans',named || current);
    if (has('report') || has('reports') || has('read')) {
      if (has('portfolio') && named) throw new Error('Choose a patient report or the portfolio briefing.');
      const id = has('portfolio') ? undefined : named || (has('patientRef') ? current : undefined);
      if (!id && has('reports') && !has('read') && !has('portfolio')) return result('reports');
      return result(has('read') ? 'read' : 'report',id);
    }
    if (named) return result('patient',named);
    if (has('directory')) return result('patients');
    if (has('patientRef') && current) return result('patient',current);
    if (has('mutation') && /\b(schedule|pause|protocol|monitor|doctor|drug|dose|medication|treatment)\b/.test(normalized)) return result('command',current);
  }
  if (role === 'patient') {
    if (has('sharing')) return result('sharing');
    if (has('followups') || has('cases')) return result('followups');
    if (has('plan') || has('plans')) return result('plans',current);
    if (has('read') || has('report') || has('reports')) return result(has('read')?'read':'report',current || patients[0]?.id);
    if (has('checkin')) return result('checkin',current || patients[0]?.id);
  }
  if (role === 'pharma') {
    if (has('report') || has('read') || has('reports')) return result(has('read')?'read':'report');
    if (has('cases') || has('followups')) return result('cases');
  }
  if (has('home')) return result('home');
  return unknown();
}

let closeActive;
export function openTalk(context) {
  closeActive?.();
  stopVoice();
  const trigger = document.activeElement;
  const sheet = document.createElement('dialog');
  sheet.id = 'ayuvox-talk';
  sheet.className = 'talk-sheet';
  sheet.setAttribute('aria-labelledby','talk-title');
  sheet.innerHTML = `<div class="talk-body">
    <header class="talk-heading"><h2 id="talk-title">Talk to Ayuvox</h2><button type="button" data-talk="cancel" class="talk-close" aria-label="Close voice controls">${icon('close',20)}</button></header>
    <section class="talk-stage" aria-label="Voice command">
      <button type="button" class="talk-record" data-talk="mic" aria-describedby="talk-status">${icon('mic',30)}</button>
      <p id="talk-status" role="status" aria-live="polite"></p>
      <output id="talk-interim" aria-label="Heard so far" aria-live="off"></output>
      <p class="talk-examples"></p>
    </section>
    <div class="talk-tools">
      <label class="talk-lang"><span class="talk-visually-hidden">Command language</span>${icon('globe',16)}<select id="talk-language"><option value="en">English</option><option value="hi">हिन्दी</option><option value="bn">বাংলা</option></select></label>
      <button type="button" data-talk="wispr" class="talk-text-link" aria-controls="talk-manual" aria-expanded="false">Type instead</button>
      <button type="button" data-talk="browser" class="talk-text-link" hidden aria-pressed="true">Use microphone</button>
    </div>
    <section id="talk-manual" hidden>
      <label for="talk-input" class="talk-label">Your command</label>
      <textarea id="talk-input" maxlength="4000" rows="2" placeholder="What would you like to do?"></textarea>
      <p class="talk-note">You can edit your words before continuing.</p>
      <button type="button" class="talk-submit" data-talk="continue">Continue ${icon('arrow',16)}</button>
    </section>
    <div id="talk-provider" hidden><label class="checklabel"><input id="talk-hosted-consent" type="checkbox"> Allow voice recording</label><p class="talk-note">Recordings are sent to OpenAI to turn your speech into text.</p></div>
    <div class="talk-audio-tools"><label><input id="talk-continuous" type="checkbox"><span id="talk-continuous-label"></span></label><label><input id="talk-feedback" type="checkbox"><span id="talk-feedback-label"></span></label><button type="button" class="talk-text-link" data-talk="help-audio"></button></div>
    <p id="talk-method" class="talk-note">Your browser may send audio to its speech service.</p>
  </div>`;
  document.body.append(sheet);
  const el = selector => sheet.querySelector(selector);
  const input = el('#talk-input'), select = el('#talk-language'), status = el('#talk-status'), interim = el('#talk-interim');
  const mic = el('[data-talk=mic]'), proceed = el('[data-talk=continue]'), manual = el('#talk-manual');
  const scope = context.scope || 'default';
  let lang = preferredTalkLanguage(context.language,scope), mode = 'browser', capture, helpPlayback, phase='idle', closed=false;
  const hostedConsent=el('#talk-hosted-consent'), providerKey='ayuvox-talk-hosted:'+scope+':'+(context.voiceProvider||'openai');
  const canHost=()=>Boolean(context.voiceHosted && voiceCapabilities(lang).hosted);
  let nativeFailed=context.voiceProvider==='gemini'||!voiceCapabilities(lang).recognition;
  try{hostedConsent.checked=canHost()&&sessionStorage.getItem(providerKey)==='on';}catch{}
  let provider=hostedConsent.checked?'hosted':'browser';
  const continuous=el('#talk-continuous');continuous.checked=continuousTalkEnabled(scope);
  continuous.addEventListener('change',()=>setContinuousTalk(continuous.checked,scope));
  const feedback = el('#talk-feedback');
  feedback.checked = spokenFeedbackEnabled(scope);
  const say = (en,hi,bn) => ({en,hi,bn})[lang];
  const statusHindi={
'Command ready. Review it or continue.':'आपकी बात लिख ली है। जाँचकर आगे बढ़ें।',
'Listening stopped. Tap to try again.':'बातचीत रुक गई है। फिर बोलने के लिए माइक्रोफ़ोन दबाएँ।',
'Listening stopped when you left this tab.':'इस पन्ने से बाहर जाने पर माइक्रोफ़ोन बंद हो गया।',
'Finishing transcript…':'आपकी बात लिखी जा रही है…',
'Microphone cancelled.':'माइक्रोफ़ोन बंद है।',
'The browser speech service disconnected. Allow voice recording below, then speak again.':'आवाज़ लिखने वाली सेवा से संपर्क टूट गया। नीचे रिकॉर्डिंग की अनुमति देकर फिर बोलें।',
'Listening will start now. Tap the microphone to finish.':'अब बोलिए। बात पूरी होने पर माइक्रोफ़ोन दबाएँ।',
'Ready to listen.':'बोलने के लिए तैयार है।',
'Ready to type or dictate.':'अपनी बात यहाँ लिख सकते हैं।',
'Use Continue when your command is ready.':'अपनी बात जाँचकर आगे बढ़ें।',
'The browser speech service could not connect. Try again or type your command.':'आवाज़ लिखने वाली सेवा से संपर्क नहीं हो पाया। फिर कोशिश करें या अपनी बात लिखें।',
'No speech was heard. Try again or type your command.':'आपकी आवाज़ सुनाई नहीं दी। फिर बोलें या यहाँ लिखें।',
'Voice transcription needs OpenAI API credits. Your recording was released. Add credits, then try again.':'आवाज़ को लिखने के लिए OpenAI खाते में क्रेडिट चाहिए। क्रेडिट जोड़ने के बाद फिर कोशिश करें।'
};
  const statusBengali={
'Command ready. Review it or continue.':'আপনার কথা লেখা হয়েছে। দেখে এগিয়ে যান।',
'Listening stopped. Tap to try again.':'কথা থেমেছে। আবার বলতে মাইক্রোফোন চাপুন।',
'Listening stopped when you left this tab.':'এই পাতা ছেড়ে যাওয়ায় মাইক্রোফোন বন্ধ হয়েছে।',
'Finishing transcript…':'আপনার কথা লেখা হচ্ছে…',
'Microphone cancelled.':'মাইক্রোফোন বন্ধ।',
'The browser speech service disconnected. Allow voice recording below, then speak again.':'কথা লেখার পরিষেবার সঙ্গে যোগাযোগ বিচ্ছিন্ন হয়েছে। নীচে রেকর্ডিংয়ের অনুমতি দিয়ে আবার বলুন।',
'Listening will start now. Tap the microphone to finish.':'এখন বলুন। শেষ হলে মাইক্রোফোন চাপুন।',
'Ready to listen.':'শোনার জন্য প্রস্তুত।',
'Ready to type or dictate.':'এখানে আপনার কথা লিখতে পারেন।',
'Use Continue when your command is ready.':'লেখাটি দেখে এগিয়ে যান।',
'The browser speech service could not connect. Try again or type your command.':'কথা লেখার পরিষেবায় যোগাযোগ করা যায়নি। আবার বলুন অথবা লিখুন।',
'No speech was heard. Try again or type your command.':'আপনার কথা শোনা যায়নি। আবার বলুন অথবা লিখুন।',
'Voice transcription needs OpenAI API credits. Your recording was released. Add credits, then try again.':'কথা লেখার জন্য OpenAI অ্যাকাউন্টে ক্রেডিট দরকার। ক্রেডিট যোগ করে আবার চেষ্টা করুন।'
};
  const setStatus = message => {const wording=lang==='hi'?statusHindi:lang==='bn'?statusBengali:null;status.textContent=wording?.[message]||message;};
  select.value = lang;
  function updateControls() {
    const supported = provider==='hosted'?canHost() && hostedConsent.checked:voiceCapabilities(lang).recognition;
    el('#talk-provider').hidden=!(canHost() && (nativeFailed||provider==='hosted'));
    const typing = mode === 'wispr';
    const busy = phase==='starting'||phase==='listening'||phase==='finishing';
    mic.disabled = closed || (!supported && !canHost());
    mic.setAttribute('aria-label',phase==='starting'?'Cancel microphone':phase==='listening'?'Finish listening':phase==='finishing'?'Cancel transcription':'Start listening');
    if(lang==='hi')mic.setAttribute('aria-label',phase==='listening'?'बात पूरी करें':busy?'रोकें':'बात शुरू करें');
    if(lang==='bn')mic.setAttribute('aria-label',phase==='listening'?'কথা শেষ করুন':busy?'থামান':'কথা শুরু করুন');
    mic.innerHTML = icon(busy?'stop':'mic',30);
    proceed.disabled = !input.value.trim() || closed;
    sheet.dataset.phase = phase;
    manual.hidden = !typing;
    const keyboardButton = el('[data-talk=wispr]'), voiceButton = el('[data-talk=browser]');
    keyboardButton.hidden = typing && supported;
    keyboardButton.textContent = lang==='hi'?(typing?'यहाँ लिखें':'लिखकर बताइए'):lang==='bn'?(typing?'এখানে লিখুন':'লিখে জানান'):(typing?'Focus text field':'Type instead');
    voiceButton.textContent=lang==='hi'?'बोलकर बताइए':lang==='bn'?'বলে জানান':'Use microphone';
    keyboardButton.setAttribute('aria-expanded',String(typing));
    voiceButton.hidden = !typing || !supported;
    voiceButton.setAttribute('aria-pressed',String(!typing));
  }
  function updateExamples() {
    el('#talk-title').textContent=say('Talk to Ayuvox','आयुवॉक्स से बात करें','আয়ুভক্সের সঙ্গে কথা বলুন');
    el('#talk-continuous-label').textContent=say('Keep talking','बातचीत जारी रखें','কথা চালিয়ে যান');
    el('[data-talk=continue]').textContent=say('Continue','आगे बढ़ें','এগিয়ে যান');
    el('[for="talk-input"]').textContent=say('Your command','आपकी बात','আপনার কথা');
    el('[data-talk=cancel]').setAttribute('aria-label',say('Close voice controls','बातचीत बंद करें','কথা বন্ধ করুন'));
    el('#talk-provider label').lastChild.textContent=say(' Allow voice recording',' आवाज़ रिकॉर्ड करने की अनुमति है',' কথা রেকর্ড করার অনুমতি দিন');
    el('#talk-provider p').textContent=say('Audio is sent to OpenAI to turn your speech into text.','आपकी आवाज़ को लिखने के लिए रिकॉर्डिंग OpenAI को भेजी जाएगी।','কথা লেখার জন্য রেকর্ডিং OpenAI-তে পাঠানো হবে।').replaceAll('OpenAI',context.voiceProvider==='gemini'?'Google Gemini':'OpenAI');
    el('#talk-method').textContent=say('Your browser may send audio to its speech service.','आपका ब्राउज़र आवाज़ लिखने के लिए अपनी सेवा का इस्तेमाल कर सकता है।','কথা লেখার জন্য আপনার ব্রাউজার তার স্পিচ পরিষেবা ব্যবহার করতে পারে।');
    const example = talkExamples[context.role]?.[lang]?.[0];
    el('[data-talk=help-audio]').textContent = say('Hear examples','उदाहरण सुनें','উদাহরণ শুনুন');
    el('#talk-feedback-label').textContent = say('Spoken replies','बोले गए जवाब','কথায় উত্তর');
    const prefix = {en:'Try saying',hi:'कहकर देखें',bn:'বলে দেখুন'}[lang];
    el('.talk-examples').textContent = example ? prefix+' “'+example+'”' : '';
  }
  function showManual() {
    mode='wispr';updateControls();input.focus({preventScroll:true});
  }
  function cancelCapture() {
    helpPlayback?.abort(); helpPlayback=undefined;
    const previous = capture;
    capture = undefined;
    previous?.abort();
    phase = 'idle';
    interim.textContent = '';
  }
  function close() {
    if (closed) return;
    closed = true;
    cancelCapture();
    document.removeEventListener('visibilitychange',onVisibility);
    window.removeEventListener('pagehide',close);
    if (sheet.open) sheet.close();
    sheet.remove();
    if (closeActive === close) closeActive = null;
    if (trigger?.isConnected) trigger.focus({preventScroll:true});
  }
  function onVisibility() {
    if (document.hidden) {
      cancelCapture(); updateControls();
      setStatus('Listening stopped when you left this tab.');
    }
  }
  async function submit() {
    if (closed || !input.value.trim()) return;
    if(/^(?:stop|stop listening|end conversation|pause|बस|बंद करो|बातचीत बंद करो|रुक जाओ|থামো|বন্ধ করো)[.!। ]*$/i.test(input.value.trim())){close();return;}
    let intent;
    try { const current={...context,language:lang};intent=context.roleIntent?.(input.value,current) || resolveTalk(input.value,current); }
    catch (error) { setStatus(error.message); if (mode==='wispr') input.focus(); else mic.focus(); return; }
    close();
    try {
      await context.onIntent(intent);
      const reviewActions=['enroll','command','plan','checkin','stockInquiry','askDoctor','patientUpdate','account','help'];
      if(continuous.checked && !reviewActions.includes(intent.type) && !document.hidden)context.onNext?.();
    }
    catch (error) {
      const notice = document.querySelector('#notice');
      if (notice) {notice.textContent=error.message;notice.classList.add('on');}
    }
  }
  async function record() {
    if (closed || capture || mode !== 'browser') return;
    helpPlayback?.abort(); helpPlayback=undefined;
    if(canHost() && nativeFailed && !hostedConsent.checked){
      updateControls();setStatus(say('Allow voice recording below to use this microphone.','माइक्रोफ़ोन इस्तेमाल करने के लिए नीचे रिकॉर्डिंग की अनुमति दें।','এই মাইক্রোফোন ব্যবহারের জন্য নীচে রেকর্ডিংয়ের অনুমতি দিন।'));return;
    }
    if (provider==='browser' && !voiceCapabilities(lang).recognition) {
      setStatus(say('Browser dictation is unavailable here. You can type your command or try a microphone-enabled browser.','यहाँ ब्राउज़र आपकी आवाज़ नहीं ले सकता। अपना निर्देश लिखें या किसी दूसरे ब्राउज़र में माइक्रोफ़ोन आज़माएँ।','এখানে ব্রাউজার কথা শুনতে পারছে না। নির্দেশ লিখুন অথবা অন্য ব্রাউজারে মাইক্রোফোন ব্যবহার করুন।'));
      showManual(); return;
    }
    const controller = new AbortController();
    capture = controller;
    phase='starting'; setStatus(say('Opening microphone…','माइक्रोफ़ोन खुल रहा है…','মাইক্রোফোন চালু হচ্ছে…')); updateControls();
    const startingText=input.value.trim();
    try {
      const text = await listen(lang,{provider,consent:provider==='hosted' && hostedConsent.checked,signal:controller.signal,
        onProcessing:()=>{if(capture===controller){phase='finishing';setStatus(say('Transcribing your command…','आपकी बात लिखी जा रही है…','আপনার নির্দেশ লিখিত রূপে নেওয়া হচ্ছে…'));updateControls();}},
        onReady:()=>{ if (capture===controller) {phase='listening';setStatus(say('Listening… Tap to finish.','सुन रहा हूँ… पूरा होने पर टैप करें।','শুনছি… শেষ হলে ট্যাপ করুন।'));updateControls();} },
        onInterim:partial=>{if(capture===controller) interim.textContent=partial;}
      });
      if (closed || capture!==controller) return;
      capture = undefined; phase='idle'; interim.textContent=text;
      input.value = [startingText,text].filter(Boolean).join(' ');
      updateControls(); setStatus('Command ready. Review it or continue.');
      // A fresh spoken navigation command may open a view. Changes always pass
      // through the clinician/case review controls in the destination workspace.
      if (!startingText) await submit(); else showManual();
    } catch (error) {
      if (closed || capture!==controller) return;
      capture=undefined; phase='idle'; interim.textContent='';updateControls();
      if(provider==='browser' && ['network','service-not-allowed','language-not-supported'].includes(error.code) && canHost()){
        nativeFailed=true;updateControls();
        setStatus('The browser speech service disconnected. Allow voice recording below, then speak again.');
      }else setStatus(error.name==='AbortError'?'Listening stopped. Tap to try again.':error.message.replace(/your answer/g,'your command'));
      mic.focus({preventScroll:true});
    }
  }

  closeActive = close;
  sheet.addEventListener('cancel',ev=>{ev.preventDefault();close();});
  sheet.addEventListener('close',close,{once:true});
  window.addEventListener('pagehide',close,{once:true});
  document.addEventListener('visibilitychange',onVisibility);
  sheet.addEventListener('click',ev=>{
    if (ev.target === sheet) {
      const r = sheet.getBoundingClientRect();
      if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom) close();
      return;
    }
    const btn = ev.target.closest('[data-talk]');
    if (!btn) return;
    switch (btn.dataset.talk) {
      case 'cancel': close(); break;
      case 'help-audio': {
        cancelCapture(); updateControls();
        const text=talkHelp(context.role,lang);setStatus(text);
        const playback = new AbortController();helpPlayback=playback;
        void speak(text,lang,{signal:playback.signal}).catch(error=>{
          if (!closed && !playback.signal.aborted) setStatus(text+' '+error.message);
        });
        break;
      }
      case 'continue': cancelCapture(); updateControls(); void submit(); break;
      case 'use-provider':
        cancelCapture();
        provider=provider==='hosted'?'browser':'hosted';
        if (provider==='browser')hostedConsent.checked=false;
        try{sessionStorage.setItem(providerKey,hostedConsent.checked?'on':'off');}catch{}
        mode='browser'; updateControls();void record();break;
      case 'browser':
        cancelCapture();mode='browser';updateControls();void record();break;
      case 'wispr':
        cancelCapture();showManual();setStatus('Ready to type or dictate.');break;
      case 'mic':
        if (phase==='starting'||phase==='finishing') {cancelCapture();setStatus('Microphone cancelled.');updateControls();}
        else if (phase==='listening') {phase='finishing';updateControls();setStatus('Finishing transcript…');finishListening();}
        else if (phase==='idle') { if (mode==='browser') input.value=''; mode='browser'; updateControls(); void record(); }
        break;
    }
  });
  input.addEventListener('input',()=>{
    if (capture) {cancelCapture();setStatus('Use Continue when your command is ready.');}
    updateControls();
  });
  input.addEventListener('keydown',ev=>{
    if (ev.key==='Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();cancelCapture();updateControls();void submit();
    }
  });
  hostedConsent.addEventListener('change',()=>{
    cancelCapture();provider=hostedConsent.checked?'hosted':'browser';mode='browser';
    try{sessionStorage.setItem(providerKey,hostedConsent.checked?'on':'off');}catch{}
    updateControls();
    setStatus(hostedConsent.checked?'Listening will start now. Tap the microphone to finish.':'Ready to listen.');
    if(hostedConsent.checked)void record();
  });
  feedback.addEventListener('change',()=>{
    setSpokenFeedback(feedback.checked,scope);
    if (!feedback.checked) helpPlayback?.abort();
  });
  select.addEventListener('change',()=>{
    cancelCapture(); lang=language(select.value);setTalkLanguage(lang,scope);updateControls();updateExamples();
    setStatus(mode==='browser'?'Ready to listen in the selected language.':'Ready for dictation or typing.');
  });
  updateExamples();updateControls();
  sheet.showModal();mic.focus({preventScroll:true});void record();
  return close;
}
