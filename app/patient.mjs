import {reviewedNotes} from './voice-tasks.mjs';
import {flowWords,focusFlow,captureField} from './input-method.mjs';
import {clinicalRecord,labs} from './records.mjs';
import {persistDraft} from './drafts.mjs';
import {appState as s,h,icon,btn,box,kv,list,date,lang,tag,heading,activeProtocol,modal,empty,fail} from './ui.mjs';
import {questionFor,speak,stopVoice} from '/voice/browser.mjs';
import {historyRows} from './doctor.mjs';
const words={
 en:{start:'Begin check-in',hello:'Your care',about:'Daily voice check-in',desc:'Answer the questions your doctor has chosen.',privacy:'Use only fictional answers in this demo.',voice:'Speak answer',finish:'Finish recording',play:'Hear question',next:'Save and continue',done:'Review answers',save:'Submit check-in',edit:'Review your answer or type here',consent:'I agree to process my speech for this check-in.',record:'Listening…',review:'Review your answers',q:'Question',cons:'Consent required to start.',history:'Check-in history',intro:'Before you begin',check:'Start conversation',synthetic:'Synthetic patient',skip:'Skip this question'},
 hi:{start:'बातचीत शुरू करें',hello:'आपकी देखभाल',about:'आज आपकी तबीयत कैसी है?',desc:'डॉक्टर के सवाल सुनिए और अपना हाल बताइए।',privacy:'इस डेमो में केवल काल्पनिक उत्तर दें।',voice:'जवाब बोलें',finish:'रिकॉर्डिंग पूरी करें',play:'सवाल सुनें',next:'सहेजें और आगे बढ़ें',done:'उत्तर देखें',save:'जवाब सहेजें',edit:'अपना जवाब जाँचें या यहाँ लिखें',consent:'मेरी आवाज़ से जवाब लिखने की अनुमति है।',record:'सुन रहा हूँ…',review:'अपने उत्तर जाँचें',q:'सवाल',cons:'शुरू करने के लिए सहमति आवश्यक है।',history:'पिछली बातचीत',intro:'शुरू करने से पहले',check:'बातचीत शुरू करें',synthetic:'काल्पनिक रोगी',skip:'सवाल छोड़ें'},
 bn:{start:'কথা শুরু করুন',hello:'আপনার যত্ন',about:'আজ শরীর কেমন আছে?',desc:'ডাক্তারের প্রশ্ন শুনুন আর আপনার শরীরের খবর জানান।',privacy:'এই কাল্পনিক নথিতে কাল্পনিক উত্তর দিন।',voice:'কথা বলে উত্তর দিন',finish:'রেকর্ডিং শেষ করুন',play:'প্রশ্ন শুনুন',next:'সংরক্ষণ করে এগিয়ে যান',done:'উত্তর দেখুন',save:'উত্তর সংরক্ষণ করুন',edit:'উত্তর যাচাই করুন বা এখানে লিখুন',consent:'আমার কথা লিখে নেওয়ার অনুমতি দিচ্ছি।',record:'শুনছি…',review:'আপনার উত্তর যাচাই করুন',q:'প্রশ্ন',cons:'শুরু করতে সম্মতি প্রয়োজন।',history:'আগের কথা',intro:'শুরু করার আগে',check:'কথোপকথন শুরু করুন',synthetic:'কাল্পনিক রোগী',skip:'এই প্রশ্নটি এড়িয়ে যান'}
};
export let chosen='en';
export function nextDue(plan){if(!plan.nextCheckInAt)return 'No upcoming check-in';return new Date(plan.nextCheckInAt).toLocaleString(chosen+'-IN',{timeZone:'Asia/Kolkata',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',hour12:false})+(chosen==='hi'?' भारतीय समय':chosen==='bn'?' ভারতীয় সময়':' IST')+(plan.checkInStatus?' · '+(chosen==='hi'?({upcoming:'अगली बातचीत',due:'बातचीत बाकी है',overdue:'बातचीत का समय बीत गया'}[plan.checkInStatus]||plan.checkInStatus):chosen==='bn'?({upcoming:'পরের কথা',due:'কথা বলা বাকি',overdue:'কথা বলার সময় পেরিয়েছে'}[plan.checkInStatus]||plan.checkInStatus):plan.checkInStatus):'')}
export function chooseLanguage(val){if(words[val])chosen=val}
const w=()=>words[chosen];
const local=(en,hi,bn)=>chosen==='hi'?hi:chosen==='bn'?bn:en;
export function patientHome(){
 const p=s.data.patients[0];
 if(!p)return heading('Your care')+empty('No patient is linked to this account.');
 const plan=activeProtocol(p.id),first=p.name.split(' ')[0];
 const labels={
  en:{hello:'Hello, '+first,language:'Language',plan:'Your care plan',next:'Next check-in',history:'Earlier check-ins',more:'Show earlier check-ins',draft:'Resume check-in'},
  hi:{hello:'नमस्ते, '+({Sunita:'सुनीता जी',Ananya:'अनन्या जी',Ravi:'रवि जी',Mira:'मीरा जी'}[first]||first),language:'भाषा',plan:'आपकी देखभाल योजना',next:'अगला चेक-इन',history:'पिछली बातचीत',more:'पुराने चेक-इन देखें',draft:'चेक-इन जारी रखें'},
  bn:{hello:'নমস্কার, '+({Sunita:'সুনীতা',Ananya:'অনন্যা',Ravi:'রবি',Mira:'মীরা'}[first]||first),language:'ভাষা',plan:'আপনার যত্নের পরিকল্পনা',next:'পরের কথার সময়',history:'আগের কথা',more:'আরও চেক-ইন দেখুন',draft:'চেক-ইন চালিয়ে যান'}
 }[chosen];
 const picker=`<label class="language-choice">${icon('globe',15)}<span class="visually-hidden">${labels.language}</span><select id="lang">${['en','hi','bn'].map(k=>`<option value="${k}" ${k===chosen?'selected':''}>${lang(k)}</option>`).join('')}</select></label>`;
 const history=[...s.data.conversations].sort((a,b)=>b.at.localeCompare(a.at));
 return heading(labels.hello,'',picker)+
  `<section class="patient-voice" lang="${chosen}"><span class="audio-symbol">${icon('wave',22)}</span><h2>${w().about}</h2>
    <p>${w().desc}</p>
    ${plan&&p.consent.monitoring?btn(s.checkin?labels.draft:w().start,'patientstart','','button','arrow')+(s.checkin?btn('Discard draft','discardDraft','','textbtn'):''):'<p class="aside-note">Ask your clinician to activate your care plan.</p>'}</section>`+
  box(labels.plan,clinicalRecord(p)+(plan?kv(labels.next,nextDue(plan))+kv(labels.language,lang(plan.language)):empty('No active check-in plan yet.'))+kv('Contact',s.session.telephoneEligible?'Browser · Optional English test calls':'Browser check-ins · Telephone unavailable'),btn('Consent settings','nav','Consent','textbtn'))+reviewedNotes(p.id)+labs(p)+
  box(labels.history,historyRows(history.slice(0,3))+(history.length>3?`<details class="older-history"><summary>${labels.more}</summary>${historyRows(history.slice(3))}</details>`:''));
}
export function consentPage(){const p=s.data.patients[0];if(!p)return empty('Patient account unavailable.');return heading('Consent settings','Choose how your care information is shared.')+box('Your permissions',`<form id="consentform"><p><label class="checklabel"><input type="checkbox" id="monitoring" ${p.consent.monitoring?'checked':''}> Allow clinician-approved monitoring</label></p><p><label class="checklabel"><input type="checkbox" id="sharing" ${p.consent.sharing?'checked':''}> Allow my doctor to share selected case evidence with the support programme</label></p><p class="context">Withdrawing monitoring pauses your active agent. Withdrawing sharing returns open programme cases to the clinician.</p><button class="button">Save consent</button></form>`)+box('Contact options',`<p>Check in by voice in this browser.</p>${s.session.telephoneEligible?btn('Telephone preferences','phonePrefs','','linebtn','phone'):empty('Telephone check-ins are unavailable for this account.')}`)}
export function startIntro(){
 const flow=flowWords(chosen);
 modal(w().intro,`<p lang="${chosen}">${w().desc} ${w().privacy}</p><p>${h(flow.hint)}</p>
 <label class="checklabel"><input id="voiceConsent" type="checkbox"> ${h(flow.consent)}</label>
 <div class="dialog-actions">${btn(w().check,'startsession','','button','arrow')}</div>`);
}
function questionLabel(q){return questionFor(q.topic,chosen)||q.text}
export function newCheckin(){
 if(!document.querySelector('#voiceConsent')?.checked)throw new Error(w().cons);
 const p=s.data.patients[0],plan=activeProtocol(p.id);if(!plan)throw new Error('No active plan.');
 if(!s.checkin)s.checkin={position:0,plan,answers:{},language:chosen,patientId:p.id,review:false};
 s.checkin.restored=false;renderQuestion();
 void playQuestion().catch(e=>{if(e.name!=='AbortError')fail(e.message)});
}
export function renderQuestion(){
 const c=s.checkin;if(!c)return;persistDraft(s.session,c);
 if(c.review){
   modal(w().review,`<div lang="${chosen}">${c.plan.questions.map((q,i)=>`<div class="entry"><span class="tiny">${h(questionLabel(q))}</span><p>${h(c.answers[i]||'—')}</p>${btn(w().edit,'editAnswer',i,'textbtn')}</div>`).join('')}<div class="dialog-actions">${btn(w().save,'submitVisit','','button','check')}</div></div>`);
   return;
 }
 const q=c.plan.questions[c.position],flow=flowWords(chosen);
 modal(w().about,`<div lang="${chosen}"><div class="kicker">${h(w().q)} ${c.position+1} / ${c.plan.questions.length}</div><h3>${h(questionLabel(q))}</h3>
 <div class="row">${btn(w().play,'playQ','','linebtn','headphones')}${btn(flow.focus,'focusAnswer','','linebtn','mic')}</div>
 <label class="fieldlabel">${h(flow.answer)}<textarea id="answer" aria-describedby="answerHelp" maxlength="1600" class="field">${h(c.answers[c.position]||'')}</textarea></label>
 <p id="answerHelp" class="tiny">${h(flow.hint)}</p><div class="dialog-actions">${btn(w().skip,'skipQuestion','','textbtn')}${btn(c.position===c.plan.questions.length-1?w().done:w().next,'nextQuestion','','button','arrow')}</div></div>`);
 const field=document.querySelector('#answer');
 field.addEventListener('input',()=>{
   stopVoice();
   c.answers[c.position]=field.value;
   persistDraft(s.session,c);
   document.getElementById('answerHelp').textContent=field.value.trim()?flow.verify:flow.hint;
 });
 focusFlow(field);
}
export function focusAnswer(auto=false){
 const c=s.checkin,field=document.querySelector('#answer');if(!c||c.review||!field)return;
 return captureField(field,{scope:s.session.scope,provider:s.session.voiceProvider,enabled:s.session.voiceHosted,lang:chosen,button:document.querySelector('[data-act=focusAnswer]'),onStatus:text=>{const help=document.querySelector('#answerHelp');if(help)help.textContent=text},onText:()=>{if(auto&&s.checkin===c&&field.isConnected)nextQuestion()}});
}
export async function playQuestion(){
 const c=s.checkin;if(!c||c.review)return;
 try{await speak(questionLabel(c.plan.questions[c.position]),chosen)}catch(e){if(e.name==='AbortError')return;fail(e.message)}
 if(s.checkin===c&&!c.review&&document.querySelector('#answer')&&!document.hidden&&s.session.voiceHosted)await focusAnswer(true);
}
export function nextQuestion(skip=false){const c=s.checkin;if(!c)return;const answer=document.querySelector('#answer').value.trim();if(!skip&&!answer)throw new Error(w().edit);if(skip)delete c.answers[c.position];else c.answers[c.position]=answer;stopVoice();if(c.position+1===c.plan.questions.length)c.review=true;else c.position++;renderQuestion();if(!c.review)void playQuestion().catch(e=>{if(e.name!=='AbortError')fail(e.message)})}
export function visitAction(){const c=s.checkin;const turns=c.plan.questions.flatMap((q,i)=>c.answers[i]?[{question:q.text,answer:c.answers[i]}]:[]);if(!turns.length)throw new Error('Answer at least one question before submitting.');return {type:'conversation',patientId:c.patientId,protocolId:c.plan.id,language:c.language,turns}}
