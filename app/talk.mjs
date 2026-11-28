import {listen, finishListening, voiceCapabilities} from '../voice/browser.mjs';
import {icon} from './icons.mjs';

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
  home:/\b(home|overview|dashboard|my care|start page)\b|होम|मुख्य पृष्ठ|ড্যাশবোর্ড|হোম/,
  report:/\b(weekly|briefing|report|summary|summarize|summarise|summaries|compare)\b|रिपोर्ट|सारांश|ব্রিফিং|রিপোর্ট|প্রতিবেদন|সারাংশ/,
  reports:/\b(reports|briefings)\b|रिपोर्टों/,
  read:/\b(read|listen|play|aloud|speak|hear)\b|पढ़कर|सुनाओ|सुनाएं|সুনিয়ে|শোনাও|শোনান|শুনতে|পড়ে শোনান/,
  plans:/\b(protocols|care plans|monitoring agents|monitoring plans|my care plan|approved plan)\b|मेरी देखभाल योजना|আমার পরিচর্যা পরিকল্পনা/,
  plan:/\b(protocol|agent|monitor(?:ing)?|care plan|monitoring plan|check in plan|check in schedule|reschedule)\b|निगरानी|देखभाल योजना|পরিচর্যা পরিকল্পনা|পর্যবেক্ষণ/,
  mutation:/\b(create|draft|set up|build|start|change|update|edit|pause|resume|end|stop|adjust|prepare|schedule|assign|share|resolve|verify|reopen|record|acknowledge|approve|submit|grant|revoke|disable|enable|cancel|delete|terminate)\b|बनाओ|बनाएं|बदल|তৈরি|বদল|বন্ধ/,
  followups:/\b(follow ups?|followups?|concerns?|attention|unresolved|outstanding|worries|affordability|afford|refill|review queue|safety issues?)\b|फ़ॉलो|फॉलो|चिंता|উদ্বেগ|ফলো/,
  cases:/\b(cases?|assignments?|assigned|requests?|programme|program|assistance|outcomes?)\b|केस|मामले|কেস|সহায়তা/,
  sharing:/\b(consent|shar(?:e|ing)|permissions?|preferences|privacy)\b|सहमति|साझा|অনুমতি|সম্মতি/,
  checkin:/\b(check ins?|checkins?|check in|checkin|patient conversation|daily questions|daily call)\b|चेक इन|चेकइन|চেক ইন|চেকইন/,
  directory:/\b(patients|patient directory|patient list|patient roster|everyone)\b|रोगियों|मरीजों|रोगी सूची|রোগীদের|রোগীর তালিকা/,
  account:/\b(account|switch roles?|switch workspace|sign in settings|log ?out|sign ?out)\b|खाता|অ্যাকাউন্ট/,
  help:/\b(help|demo guide|walkthrough|walk through|how do i)\b|मदद|सहायता गाइड|সাহায্য/,
  portfolio:/\b(portfolio|overall|consolidated|all (?:my |the )?patients|practice wide|team briefing|programme|program)\b|सभी मरीज|সব রোগী/,
  patientRef:/\b(this patient|current patient|selected patient|their report|their care)\b|इस मरीज|এই রোগী/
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
  if(role==='doctor' && /\b(?:new patient|(?:register|add|enrol|enroll|create) (?:a |a new |new )?patient)\b/.test(normalized))return {type:'enroll',text,language:language(context.language)};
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
  if(role==='pharma' && /\b(?:stock|inventory|reorder|supplies)\b|भंडार|স্টক/.test(normalized))return result(/low stock|below|reorder/.test(normalized)?'lowStock':'inventory');
  if(role==='doctor' && !named && !has('patientRef') && /[’']s\s+(?:lab|blood|glucose|measurement|medicine)/i.test(text))throw new Error('I couldn’t match that patient. Use a full name from your patient list.');
  if(role!=='pharma' && /\b(?:labs?|laboratory|measurements?|blood sugar|glucose|hba1c|medicine list|medication list|medications|medicines)\b/.test(normalized) && !has('mutation') && !has('plan') && !has('followups')){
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

const examples = {
  doctor: {
    en:['New patient','Show my patients','Open weekly report'],
    hi:['मेरे मरीजों को दिखाएं','साप्ताहिक रिपोर्ट खोलें','फॉलो अप दिखाएं'],
    bn:['রোগীদের দেখান','সাপ্তাহিক রিপোর্ট খুলুন','ফলো আপ দেখান']
  },
  patient: {
    en:['Start my check-in','Show my follow-ups','Open sharing preferences'],
    hi:['मेरा चेक इन शुरू करें','मेरे फॉलो अप दिखाएं','मेरी सहमति दिखाएं'],
    bn:['আমার চেক ইন শুরু করুন','আমার ফলো আপ দেখান','আমার সম্মতি দেখান']
  },
  pharma: {
    en:['Show assigned cases','Show low stock','Read my briefing'],
    hi:['मेरे केस दिखाएं','रिपोर्ट सुनाओ','मेरा खाता खोलें'],
    bn:['আমার কেস দেখান','রিপোর্ট পড়ে শোনান','আমার অ্যাকাউন্ট খুলুন']
  }
};

let closeActive;
const modeKey = 'ayuvox-talk-input';
function preferredMode() {
  try { return localStorage.getItem(modeKey) === 'wispr' ? 'wispr' : 'browser'; }
  catch { return 'browser'; }
}
function saveMode(mode) {
  try { localStorage.setItem(modeKey,mode); } catch {}
}

export function openTalk(context) {
  closeActive?.();
  const trigger = document.activeElement;
  const sheet = document.createElement('dialog');
  sheet.id = 'ayuvox-talk';
  sheet.className = 'talk-sheet';
  sheet.setAttribute('aria-labelledby','talk-title');
  sheet.innerHTML = `<div class="talk-body"><div class="talk-heading"><span class="talk-symbol" aria-hidden="true">${icon('wave',25)}</span><h2 id="talk-title">Talk to Ayuvox</h2><button type="button" data-talk="cancel" class="talk-close" aria-label="Close voice controls">${icon('close',21)}</button></div>
    <div class="talk-tools"><div class="talk-modes" role="group" aria-label="Command input method"><button type="button" data-talk="browser">Browser mic</button><button type="button" data-talk="wispr">Wispr Flow / type</button></div><label class="talk-lang"><span class="talk-visually-hidden">Command language</span>${icon('globe',16)}<select id="talk-language"><option value="en">English</option><option value="hi">हिन्दी</option><option value="bn">বাংলা</option></select></label></div>
    <label class="talk-label" for="talk-input">Your command</label><textarea id="talk-input" rows="3" maxlength="4000" placeholder="Where would you like to go?" spellcheck="true"></textarea>
    <p class="talk-note" id="talk-method"></p><p id="talk-status" class="talk-status" role="status" aria-live="polite"></p><output id="talk-interim" class="talk-interim" aria-label="Partial transcript" aria-live="off"></output>
    <div class="talk-examples" aria-label="Example commands"></div><div class="talk-actions"><button type="button" class="talk-record" data-talk="mic"></button><button type="button" class="talk-submit" data-talk="continue">Continue ${icon('arrow',16)}</button></div></div>`;
  document.body.append(sheet);
  const el = selector => sheet.querySelector(selector);
  const input = el('#talk-input'), select = el('#talk-language'), status = el('#talk-status'), interim = el('#talk-interim');
  const mic = el('[data-talk=mic]'), proceed = el('[data-talk=continue]');
  let lang = language(context.language), mode = preferredMode(), capture, phase='idle', closed=false;
  const setStatus = message => {status.textContent = message;};
  select.value = lang;
  function updateControls() {
    const supported = voiceCapabilities(lang).recognition;
    mic.hidden = mode !== 'browser' || !supported;
    mic.disabled = phase === 'finishing';
    mic.innerHTML = icon(phase==='idle'?'mic':'stop',16) + (phase==='idle'?'Start listening':phase==='starting'?'Cancel microphone':phase==='finishing'?'Finishing…':'Finish listening');
    mic.setAttribute('aria-label',mic.textContent.trim());
    proceed.disabled = !input.value.trim() || closed;
    sheet.dataset.phase = phase;
    el('[data-talk=browser]').setAttribute('aria-pressed',String(mode === 'browser'));
    el('[data-talk=wispr]').setAttribute('aria-pressed',String(mode === 'wispr'));
    el('#talk-method').textContent = mode === 'wispr'
      ? 'Place the cursor in the field, hold your Wispr Flow shortcut, speak, then release. You can also type.'
      : 'Your browser’s speech service may process microphone audio. Use synthetic details.';
  }
  function updateExamples() {
    const container = el('.talk-examples');
    container.replaceChildren();
    for (const text of (examples[context.role]?.[lang] || [])) {
      const button = document.createElement('button');
      button.type='button'; button.dataset.talk='example'; button.textContent=text;
      container.append(button);
    }
  }
  function cancelCapture() {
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
    let intent;
    try { intent=resolveTalk(input.value,{...context,language:lang}); }
    catch (error) { setStatus(error.message); input.focus(); return; }
    close();
    try { await context.onIntent(intent); }
    catch (error) {
      const notice = document.querySelector('#notice');
      if (notice) {notice.textContent=error.message;notice.classList.add('on');}
    }
  }
  async function record() {
    if (closed || capture || mode !== 'browser') return;
    if (!voiceCapabilities(lang).recognition) {
      setStatus('Browser dictation is unavailable here. Use Wispr Flow or type your command.');
      input.focus(); return;
    }
    const controller = new AbortController();
    capture = controller;
    phase='starting'; setStatus('Opening microphone…'); updateControls();
    const startingText=input.value.trim();
    try {
      const text = await listen(lang,{signal:controller.signal,
        onReady:()=>{ if (capture===controller) {phase='listening';setStatus('Listening…');updateControls();} },
        onInterim:partial=>{if(capture===controller) interim.textContent=partial;}
      });
      if (closed || capture!==controller) return;
      capture = undefined; phase='idle'; interim.textContent='';
      input.value = [startingText,text].filter(Boolean).join(' ');
      updateControls(); setStatus('Command ready. Review it or continue.');
      // A fresh spoken navigation command may open a view. Changes always pass
      // through the clinician/case review controls in the destination workspace.
      if (!startingText) await submit();
    } catch (error) {
      if (closed || capture!==controller) return;
      capture=undefined; phase='idle'; interim.textContent='';updateControls();
      setStatus(error.name==='AbortError'?'Listening stopped.':error.message.replace(/your answer/g,'your command'));
      input.focus();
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
      case 'continue': cancelCapture(); updateControls(); void submit(); break;
      case 'example':
        cancelCapture(); input.value=btn.textContent; input.focus(); updateControls();
        setStatus('Example ready. Edit it or continue.'); break;
      case 'browser':
      case 'wispr':
        cancelCapture(); mode=btn.dataset.talk; saveMode(mode); updateControls(); input.focus();
        if(mode==='browser') void record(); else setStatus('Ready for dictation or typing.');
        break;
      case 'mic':
        if (phase==='starting') {cancelCapture();setStatus('Microphone cancelled.');updateControls();}
        else if (phase==='listening') {phase='finishing';updateControls();setStatus('Finishing transcript…');finishListening();}
        else if (phase==='idle') void record();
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
  select.addEventListener('change',()=>{
    cancelCapture(); lang=language(select.value);updateControls();updateExamples();
    setStatus(mode==='browser'?'Ready to listen in the selected language.':'Ready for dictation or typing.');
  });
  updateExamples();updateControls();
  sheet.showModal();input.focus({preventScroll:true});
  if (mode==='browser') void record(); else setStatus('Ready for dictation or typing.');
  return close;
}
