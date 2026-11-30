import {focusFlow,flowWords,requestVoiceConsent} from './input-method.mjs';
import {speak, stopVoice,listen,finishListening,voiceCapabilities} from '../voice/browser.mjs';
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
  const trigger=document.activeElement, scope=context.scope || 'default';
  let lang=preferredTalkLanguage(context.language,scope), closed=false, pending=null, recording=null, phase='idle';
  const history=[];
  const sheet=document.createElement('dialog');
  sheet.id='ayuvox-talk';
  sheet.className='talk-sheet';
  sheet.setAttribute('aria-labelledby','talk-title');
  sheet.innerHTML=`<div class="talk-body">
    <header class="talk-heading"><h2 id="talk-title">Talk to Ayuvox</h2><button type="button" class="talk-close" data-talk="cancel" aria-label="Close">${icon('close',20)}</button></header>
    <div class="talk-tools"><strong>Ayuvox</strong><label class="talk-lang"><span id="talk-language-label"></span><select id="talk-language"><option value="en">English</option><option value="hi">हिन्दी</option><option value="bn">বাংলা</option></select></label></div>
    <ol class="talk-log" aria-label="Conversation"></ol>
    <p id="talk-question" class="aside-note" role="status" hidden></p>
    <div class="talk-voice-control"><button type="button" class="talk-record" data-talk="record" aria-label="Speak">${icon('mic',28)}</button><span id="talk-mic-label"></span></div><label class="talk-label" for="talk-input"></label><textarea id="talk-input" rows="3" maxlength="4000" aria-describedby="talk-method"></textarea>
    <p class="talk-note" id="talk-method"></p><p class="talk-examples"></p>
    <div class="talk-audio-tools"><label><input id="talk-feedback" type="checkbox"> <span id="talk-feedback-label"></span></label><label><input id="talk-continuous" type="checkbox"> <span id="talk-continuous-label"></span></label><button type="button" data-talk="help-audio" class="talk-text-link"></button></div>
    <p id="talk-status" role="status" aria-live="polite"></p>
    <div class="talk-tools"><button class="talk-submit" type="button" data-talk="continue"></button></div></div>`;
  document.body.append(sheet);
  const el=sel=>sheet.querySelector(sel);
  const input=el('#talk-input'), select=el('#talk-language'), status=el('#talk-status'), question=el('#talk-question');
  const proceed=el('[data-talk=continue]'), feedback=el('#talk-feedback'), continuous=el('#talk-continuous');
  const say=(en,hi,bn)=>({en,hi,bn})[lang];
  const log=el('.talk-log');
  // Visible history of what was heard and what Ayuvox replied (textContent only; transcripts are untrusted).
  function drawLog(entries){
    log.replaceChildren(...(entries||[]).slice(-6).flatMap(({transcript,reply})=>[['you',transcript],['ayuvox',reply]].filter(([,t])=>t).map(([who,t])=>{const li=document.createElement('li');li.className='talk-turn '+who;li.textContent=t;return li;})));
    log.hidden=!log.children.length;log.lastElementChild?.scrollIntoView?.({block:'nearest'});
  }
  const sync=()=>{proceed.disabled=!!pending || !!recording || !input.value.trim();};
  function update(){
    const w=flowWords(lang);
    sheet.lang=lang;
    select.value=lang;
    feedback.checked=spokenFeedbackEnabled(scope);
    continuous.checked=continuousTalkEnabled(scope);
    el('[for="talk-input"]').textContent=question.hidden?w.command:w.answer;
    el('#talk-method').textContent=w.hint;
    el('#talk-language-label').textContent=w.language;
    el('#talk-feedback-label').textContent=w.output;
    el('#talk-continuous-label').textContent=say('Continue the conversation','बातचीत जारी रखें','কথা চালিয়ে যান');
    el('[data-talk=help-audio]').textContent=w.examples;
    el('#talk-mic-label').textContent=phase==='listening'?w.finish:w.focus;
    el('[data-talk=record]').setAttribute('aria-label',phase==='listening'?w.finish:w.focus);
    const example=talkExamples[context.role]?.[lang]?.[0];
    el('.talk-examples').textContent=example && question.hidden?say('Try','उदाहरण','উদাহরণ')+' “'+example+'”':'';
    proceed.textContent=w.submit;
    sync();
  }
  function interrupt(){
    recording?.abort();recording=null;phase='idle';sheet.dataset.phase=phase;
    pending?.abort();
    pending=null;
    stopVoice();
    sheet.removeAttribute('aria-busy');
    sync();
  }
  function close(){
    if(closed)return;
    closed=true;
    interrupt();
    if(sheet.open)sheet.close();
    sheet.remove();
    window.removeEventListener('pagehide',close);
    document.removeEventListener('visibilitychange',onVisibility);
    if(closeActive===close)closeActive=null;
    if(trigger?.isConnected)trigger.focus({preventScroll:true});
  }
  function onVisibility(){
    if(document.hidden){interrupt();status.textContent='';}
  }
  async function readReply(text,spoken=lang){
    try{await speak(text,spoken);}
    catch(error){if(!closed && error.name!=='AbortError')status.textContent=error.message;}
  }
  async function submit(){
    const text=input.value.trim();
    if(closed || pending || recording || !text || document.hidden)return;
    if(/^(?:stop|stop listening|end conversation|pause|बस|बंद करो|बातचीत बंद करो|रुक जाओ|থামো|বন্ধ করো)[.!। ]*$/i.test(text)){close();return;}
    stopVoice();
    const request=new AbortController();
    pending=request;
    sheet.setAttribute('aria-busy','true');
    status.textContent=say('Thinking…','सोच रहा हूँ…','ভাবছি…');
    sync();
    try{
      const current={...context,language:lang,history:history.slice(-8),signal:request.signal};
      const interpreted=await context.interpret?.(text,current);
      if(request.signal.aborted || closed)return;
      const intent=interpreted || context.roleIntent?.(text,current) || resolveTalk(text,current);
      if(intent.type==='clarify'){
        const reply=String(intent.reply || intent.question || '').trim();
        if(!reply)throw new Error(say('Please rephrase your request.','कृपया अपनी बात फिर से कहें।','অনুরোধটি অন্যভাবে বলুন।'));
        history.push({role:'user',text},{role:'assistant',text:reply});
        drawLog(intent.log||[...history].reduce((rows,h,i,all)=>h.role==='user'?[...rows,{transcript:h.text,reply:all[i+1]?.text}]:rows,[]));
        history.splice(0,Math.max(0,history.length-8));
        pending=null;
        sheet.removeAttribute('aria-busy');
        question.textContent=reply;
        question.hidden=false;
        input.value='';
        status.textContent='';
        update();
        focusFlow(input);
        if(feedback.checked)await readReply(reply,intent.language||lang);
        if(!closed&&continuous.checked&&!document.hidden)void record();
        return;
      }
      const again=continuous.checked;
      close();
      await context.onIntent(intent);
      const reviews=['enroll','command','plan','checkin','stockInquiry','askDoctor','patientUpdate','account','help','clinicianNote','note','draftNote'];
      if(again && !reviews.includes(intent.type) && !document.querySelector('dialog[open]') && !document.hidden)context.onNext?.();
    }catch(error){
      if(request.signal.aborted && !closed)return;
      if(closed){if(error.name!=='AbortError'){const notice=document.querySelector('#notice');if(notice){notice.textContent=error.message;notice.classList.add('on');}}return;}
      if(error.name!=='AbortError')status.textContent=error.message;
      focusFlow(input);
    }finally{
      if(pending===request){pending=null;sheet.removeAttribute('aria-busy');sync();}
    }
  }
  async function record(){
    if(closed||document.hidden||pending)return;
    if(recording){finishListening();return;}
    stopVoice();
    if(!context.voiceHosted||!voiceCapabilities(lang).hosted){status.textContent=say('Microphone recording is unavailable here. You can type below.','यहाँ माइक उपलब्ध नहीं है। नीचे लिख सकते हैं।','এখানে মাইক উপলব্ধ নয়। নিচে লিখতে পারেন।');focusFlow(input);return;}
    const controller=new AbortController();recording=controller;
    try{
      if(!await requestVoiceConsent(scope,context.voiceProvider,lang,controller.signal))return;
      if(closed||controller.signal.aborted)return;
      phase='starting';sheet.dataset.phase=phase;status.textContent=say('Opening microphone…','माइक खोल रहा हूँ…','মাইক চালু হচ্ছে…');sync();
      const text=await listen(lang,{provider:'hosted',consent:true,signal:controller.signal,
        onReady:()=>{phase='listening';sheet.dataset.phase=phase;status.textContent=flowWords(lang).listening;update()},
        onProcessing:()=>{phase='processing';sheet.dataset.phase=phase;status.textContent=flowWords(lang).processing;update()}});
      if(closed||controller.signal.aborted)return;
      recording=null;phase='idle';sheet.dataset.phase=phase;input.value=text;update();
      await submit();
    }catch(error){if(!closed&&error.name!=='AbortError'){status.textContent=error.message;focusFlow(input)}}
    finally{if(recording===controller)recording=null;if(!closed&&!recording){phase='idle';sheet.dataset.phase=phase;update()}}
  }
  el('[data-talk=record]').addEventListener('click',record);
  input.addEventListener('input',()=>{interrupt();status.textContent=input.value.trim()?flowWords(lang).entered:'';});
  input.addEventListener('keydown',event=>{if(event.key==='Enter' && !event.shiftKey && !event.isComposing){event.preventDefault();void submit();}});
  proceed.addEventListener('click',submit);
  feedback.addEventListener('change',()=>{setSpokenFeedback(feedback.checked,scope);if(!feedback.checked)stopVoice();focusFlow(input);});
  continuous.addEventListener('change',()=>{setContinuousTalk(continuous.checked,scope);focusFlow(input);});
  select.addEventListener('change',()=>{interrupt();lang=language(select.value);setTalkLanguage(lang,scope);status.textContent='';update();focusFlow(input);});
  el('[data-talk=cancel]').addEventListener('click',close);
  el('[data-talk=help-audio]').addEventListener('click',async()=>{
    const examples=talkHelp(context.role,lang);status.textContent=examples;await readReply(examples);if(!closed)focusFlow(input);
  });
  sheet.addEventListener('cancel',event=>{event.preventDefault();close();});
  sheet.addEventListener('close',close,{once:true});
  window.addEventListener('pagehide',close,{once:true});
  document.addEventListener('visibilitychange',onVisibility);
  closeActive=close;
  drawLog(context.log);
  update();
  sheet.showModal();
  if(context.voiceHosted)void record();else focusFlow(input);
  return close;
}
