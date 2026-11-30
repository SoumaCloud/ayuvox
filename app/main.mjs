import {noteDraft,noteAction,labDraft} from './voice-tasks.mjs';
import {focusFlow,flowWords,captureField} from './input-method.mjs';
import {localizeView} from './locale.mjs';
import {roleIntent,conversationPanel,careConversation,playGreeting} from './conversation.mjs';
import {spokenFeedbackEnabled,preferredTalkLanguage,setTalkLanguage,navigationReply,reportSpeech} from './spoken-replies.mjs';
import {startGuidedIntake} from './guided-intake.mjs';
import {intakeExample,intakeModal,parseIntake,updateIntakePreview,enrollAction,labs,labModal,labAction,redeemPanel,editProfile,editAction,correction,correctAction,readingForm} from './records.mjs';
import {inventory,stockFilter,stockModal,newStock,stockAction} from './inventory.mjs';
import {openTalk,resolveTalk} from './talk.mjs';
import {clearDrafts, persistDraft, restoreDraft} from './drafts.mjs';
import {appState as s,h,icon,btn,box,kv,list,tag,date,lang,heading,modal,dialog,fail,toast,getPatient,statusName,kinds,empty} from './ui.mjs';
import {overview,agents,patientPage,patients,searchPatients,reports,showReport,commandModal,preview,sample} from './doctor.mjs';
import {concerns,showCase,stepModal} from './concerns.mjs';
import {chosen as patientLanguage,patientHome,consentPage,startIntro,newCheckin,renderQuestion,playQuestion,focusAnswer,nextQuestion,visitAction,chooseLanguage} from './patient.mjs';
import {speak,stopVoice,configureVoiceOutput} from '/voice/browser.mjs';
const menu={doctor:[['Overview','grid'],['Patients','users'],['Monitoring agents','wave'],['Weekly briefings','headphones'],['Concerns','flag']],patient:[['My care','grid'],['My measurements','list'],['Follow-ups','flag'],['Consent','shield']],pharma:[['Programme cases','inbox'],['Inventory','list'],['Programme briefing','headphones']]};
const labels={'Overview':'Dashboard','Monitoring agents':'Care plans','Weekly briefings':'Weekly reports','Concerns':'Follow-ups','Consent':'Sharing settings','Programme cases':'Medicine access desk','Programme briefing':'Weekly update'};
const roles={doctor:['Doctor','My practice','DR'],patient:['Patient','Patient workspace','PT'],pharma:['Medicine Access','Medicine Access & Care','MA']};
const stage=document.querySelector('#app');
async function request(path,body,extra={},signal){const res=await fetch('/api/'+path,{signal,method:body?'POST':'GET',cache:'no-store',credentials:'same-origin',headers:body?{'Content-Type':'application/json',...extra}:{},body:body?JSON.stringify(body):undefined});const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(data.error||'Unable to load the workspace. Please try again.');return data}
let retry=null;
async function act(payload){
 const signature=JSON.stringify([s.session.scope,payload]);
 if(retry?.signature!==signature)retry={signature,key:crypto.randomUUID()};
 s.data=await request('action',payload,{'Idempotency-Key':retry.key});
 retry=null;render();
}
const brand='<div class="wordmark"><img src="/mark.svg" width="35" height="35" alt="">Ayuvox</div>';
const close=()=>{stopVoice();if(dialog.open)dialog.close()};
function loginView(){if(s.session?.needsEnrollment){stage.innerHTML='<main class="login" id="main">'+brand+redeemPanel()+btn('Sign out','logout','','textbtn')+'</main>';return}stage.innerHTML=`<main class="login" id="main">${brand}<h1>Workspace sign-in</h1><p class="context">Sign in with your assigned Ayuvox account.</p><form id="loginform"><label class="fieldlabel">Email<input type="email" id="email" required autocomplete="username" class="field"></label><label class="fieldlabel">Password<input type="password" id="password" required autocomplete="current-password" class="field"></label><button class="button">Sign in</button></form></main>`}
function renderedPage(){switch(s.page){case 'Inventory':return inventory();case 'My measurements':{const p=s.data.patients[0];return heading('My measurements',p?.name||'')+labs(p)}case 'Patient measurements':{const p=getPatient(s.patientId);return heading('Measurements',p?.name||'',p?btn('Patient record','patient',p.id,'linebtn'):'' )+labs(p)}case 'Overview':return overview();case 'Patients':return patients();case 'Patient record':return patientPage();case 'Monitoring agents':return agents();case 'Weekly briefings':return reports();case 'My care':return patientHome();case 'Consent':return consentPage();case 'Programme briefing':return heading('Medicine access briefing','A spoken update on your assigned cases.')+box('Support programme',`<p>${h(s.data.briefing.text)}</p><div class="row">${btn('Listen to briefing','speakReport','','button','play')}${btn('Stop','stop','','linebtn','stop')}</div>`);default:return concerns()}}
function homeContent(){
  const content=renderedPage();
  if(s.page!==menu[s.session.role][0][0])return content;
  const end=content.indexOf('</header>');
  const conversation=conversationPanel(s.data,s.session,dashboardLanguage());
  return end<0?conversation+content:content.slice(0,end+9)+conversation+content.slice(end+9);
}
function render(){document.documentElement.lang=s.session?.role?dashboardLanguage():'en';if(!s.data||!s.session?.role)return loginView();const role=s.session.role,[name,work,initials]=roles[role];document.title=(labels[s.page]||s.page)+' · Ayuvox';
 const nav=menu[role],n=s.data.concerns.filter(c=>c.status!=='resolved').length;
 stage.innerHTML=`<div class="frame ${s.mobile?'navopen':''}"><aside class="rail" id="sidenav">${brand}<nav class="nav" aria-label="Workspace navigation">${nav.map(([p,sym])=>`<button type="button" data-act="nav" data-ref="${h(p)}" class="${p===s.page||(p==='Patients'&&s.page==='Patient record')?'active':''}" ${p===s.page?'aria-current="page"':''}>${icon(sym)} ${h(labels[p]||p)}${p==='Concerns'&&n?`<span class="count">${n}</span>`:''}</button>`).join('')}</nav><div class="rail-end"><button class="role-btn" data-act="account"><span class="avatar">${initials}</span><span><strong>${name}</strong><small>${s.session.mode==='demo'?'Switch workspace':'Account settings'}</small></span>${icon('chevs',15)}</button></div></aside><button class="mobile-shade" data-act="menu" aria-label="Close navigation"></button><div class="desk"><header class="top"><div class="crumb"><button class="mobile-toggle" data-act="menu" aria-label="Toggle navigation" aria-expanded="${s.mobile}" aria-controls="sidenav">${icon('menu')}</button><span>${h(work)}</span>${icon('right',11)}<strong>${h(labels[s.page]||s.page)}</strong></div><div class="top-right"><span class="avatar topmark" aria-hidden="true">${initials}</span></div></header><main id="main" class="content">${homeContent()}</main></div><button type="button" data-act="talk" class="talk-dock" aria-haspopup="dialog" aria-label="Talk to Ayuvox"><span class="talk-glow">${icon('mic',19)}</span>Talk to Ayuvox</button></div>`;localizeView(stage,dashboardLanguage());document.documentElement.lang=dashboardLanguage();}
async function loadRole(){conversationPatientId=null;s.session=await request('session');configureVoiceOutput({provider:s.session.voiceProvider||'openai',enabled:s.session.voiceOutput===true,scope:s.session.scope||''});if(!s.session.role){clearDrafts();s.data=null;return render()}s.page=menu[s.session.role][0][0];s.mobile=false;s.patientId=null;s.filter='all';s.data=await request('workspace');s.checkin=restoreDraft(s.session,s.data);if(s.session.role==='patient')chooseLanguage(s.checkin?.language||s.data.patients[0]?.language||'en');render();
 if(spokenFeedbackEnabled(s.session.scope)&&!s.checkin)void playGreeting(s.data,s.session,dashboardLanguage(),{automatic:true});
}
async function changeRole(role,patientId,persona){clearDrafts();close();s.checkin=null;await request('login',{role,...(patientId?{patientId}:persona?{demoPersona:persona}:{})});await loadRole()}
function go(page){close();s.page=page;s.mobile=false;render();window.scrollTo(0,0)}
function account(){modal(s.session.mode==='demo'?'Switch workspace':'Account',s.session.mode==='demo'?`<p class="context">Open the care workspace you need.</p>${btn('Sunita · हिन्दी','demoSunita','','linebtn','users')}${Object.entries(roles).map(([key,[name,label]])=>`<button class="selectrow" data-act="switch" data-ref="${key}">${icon(key==='pharma'?'inbox':key==='patient'?'users':'wave')}<span><strong>${name}</strong><small>${label}</small></span>${icon(key===s.session.role?'check':'right',16)}</button>`).join('')}`:`<p>${h(roles[s.session.role][1])}</p>${btn('Sign out','logout','','linebtn')}`)}
function guide(){modal('Walk through Ayuvox',`<p class="context">The workspace starts with a fictional thirty-day care journey. Use fictional details for new check-ins.</p><ol class="guide"><li><strong>Clinician</strong> — Tap Talk to Ayuvox, say “Create a care plan for Ananya Sen”. Dictate or load the example, then review and approve.</li><li><strong>Patient</strong> — Open My care, choose a language and begin. For the affordability question, try “I could not afford my refill.” Review and submit.</li><li><strong>Clinician</strong> — Open Ananya’s weekly report. Tap Talk to Ayuvox to ask about follow-ups, then authorize one medication case for sharing.</li><li><strong>Medicine Access</strong> — Open the assigned case, acknowledge it, review it and record an outcome.</li><li><strong>Patient</strong> — Open Follow-ups to verify the outcome or reopen the concern.</li></ol><p class="aside-note">Open Talk to Ayuvox, tap the microphone and speak. Review changes before saving. Check-ins run in the app. The support programme is simulated.</p>${s.session.mode==='demo'?btn('Switch workspace','account','','linebtn','chevs'):''}`)}
function details(id){const p=s.data.protocols.find(x=>x.id===id);if(!p)return;modal('Monitoring protocol',kv('Patient',getPatient(p.patientId)?.name)+kv('Clinician instruction',p.instruction)+kv('Daily check-in',p.time+' IST')+kv('Language',lang(p.language))+kv('Duration',p.duration+' days')+kv('Review condition',p.escalation)+kv('Status',statusName(p.status))+p.questions.map(q=>`<p>${h(q.text)}</p>`).join('')+(['active','paused'].includes(p.status)?btn('End monitoring','end',p.id,'dangerbtn'):''))}
function source(id){const o=s.data.observations.find(x=>x.id===id),c=o&&s.data.conversations.find(x=>x.id===o.conversationId);if(!c)throw new Error('The source is unavailable in this workspace.');modal('Source conversation',kv('Patient',getPatient(c.patientId)?.name)+kv('Recorded',date(c.at,true))+kv('Workflow version',c.protocolVersion)+kv('Evidence status',o.verification)+c.turns.map(t=>`<div class="entry"><span class="tiny">${h(t.question)}</span><blockquote class="quote">${h(t.answer)}</blockquote></div>`).join(''))}
function casePicker(patientId,text){const filter=/afford|access|availability|cost|pay|refill/i.test(text)?'affordability':/safety|adverse/i.test(text)?'safety':null;let cases=s.data.concerns.filter(c=>c.patientId===patientId&&c.status!=='resolved'&&(!filter||c.kind===filter));modal('Patient follow-up',`<p class="context">${h(getPatient(patientId)?.name)} · Select a concern to inspect its source statement and prepare the next action.</p>${list(cases,c=>`<button class="selectrow" data-act="case" data-ref="${h(c.id)}"><span><strong>${h(c.summary)}</strong><small>${h(statusName(c.status))} · ${h(date(c.at))}</small></span>${icon('right',16)}</button>`,'No matching concerns for this patient.')}`)}
async function interpret(){let instruction=document.querySelector('#instruction').value.trim();const patientId=document.querySelector('#cmdPatient').value;if(!patientId)throw new Error('Choose the patient for this instruction.');if(!instruction)throw new Error('Dictate or type an instruction first.');s.patientId=patientId;
 const plan=s.data.protocols.find(p=>p.patientId===patientId&&['paused','active'].includes(p.status));
 if(/^(?:reschedule|move|change|update|shift)\b/i.test(instruction)&&/time|schedule|check.in/i.test(instruction)&&!/ask|monitor.*days/i.test(instruction)){if(!plan)throw new Error('An active protocol is required to change the schedule.');const ids=new Set(s.data.protocols.map(p=>p.id));await act({type:'reschedule',protocolId:plan.id,instruction});const draft=s.data.protocols.find(p=>!ids.has(p.id)&&p.patientId===patientId&&p.status==='draft');if(!draft)throw new Error('Open Monitoring agents to review the updated draft.');return preview(draft)}
 if(/^(?:who|which|what|are|has|did|does|is|how many|can you|could you)\b/i.test(instruction)&&/afford|cost|pay|access|medication|refill|concern|attention/i.test(instruction))return casePicker(patientId,instruction);
 if(/^(pause|resume|stop monitoring|end monitoring)\b/i.test(instruction)){if(!plan)throw new Error('No current monitoring agent for this patient.');return confirmControl(plan.id,/^pause/i.test(instruction)?'paused':/^resume/i.test(instruction)?'active':'ended')}
 if(/^(show|list|investigate|tell|prepare|route|assign|share|review|what|which)\b/i.test(instruction)&&/concern|medication|afford|access|safety|follow.up|attention/i.test(instruction))return casePicker(patientId,instruction);
 if(/^(show|read|tell|find)\b/i.test(instruction)&&/statement|evidence|history|observation/i.test(instruction)){return go('Patient record')}
 if(/^(?:play|open|generate|read|compare|summari[sz]e|give me|show|tell)\b/i.test(instruction)&&/week|briefing|report/i.test(instruction)){const individual=/this patient|individual|compare|patient.s|patient report/i.test(instruction);const r=individual?s.data.reports.find(r=>r.patientId===patientId):s.data.briefing;return showReport(r,individual?'Patient weekly report':'Portfolio briefing',individual?patientId:'')}
 const before=new Set(s.data.protocols.map(p=>p.id));await act({type:'compile',patientId,instruction});const draft=s.data.protocols.find(p=>!before.has(p.id)&&p.patientId===patientId&&p.instruction===instruction);if(!draft)throw new Error('Draft unavailable. Open Monitoring agents to review.');preview(draft)}
function confirmControl(id,status){const verb={active:'Resume',paused:'Pause',ended:'End'}[status];modal(verb+' monitoring?',`<p>The protocol will be marked ${h(status)} for this patient.</p>${btn(verb+' monitoring','commitControl',id+'|'+status,'button')}`)}
function dashboardLanguage(){
  const fallback=s.session.role==='patient'?(patientLanguage||s.data.patients[0]?.language||'en'):'en';
  return preferredTalkLanguage(fallback,s.session.scope);
}
async function sayReply(message,language){
  if(!message)return;
  toast(message);
  try{await speak(message,language);}
  catch(e){if(e.name!=='AbortError')toast(message+' · '+e.message);}
}
function openCheckin(language){
  if(!s.checkin)chooseLanguage(language);
  go('My care');
  const p=s.data.patients[0];
  if(!p?.consent.monitoring)return go('Consent');
  if(!s.data.protocols.some(x=>x.patientId===p.id&&x.status==='active'&&Date.parse(x.endsAt)>Date.now()))return toast('No active check-in is scheduled.');
  if(s.checkin&&!s.checkin.restored)return renderQuestion();
  return startIntro();
}
let conversationPatientId=null;
const care=careConversation({state:s,act,language:dashboardLanguage,spoken:()=>spokenFeedbackEnabled(s.session.scope),talk,checkin:openCheckin});
async function interpretTask(text,context){
 // Explicit enrollment is unambiguous even when the same sentence asks for a dashboard or calls.
 // Start the missing-details interview rather than making a model reinterpret this supported entry point.
 if(context.role==='doctor')try{const entry=resolveTalk(text,context);if(entry.type==='enroll')return entry}catch{}
 // Common read-only routes work without spending an AI request.
 const changes=/\b(?:make|create|draft|prepare|change|update|record|add|new)\b|बन|जोड़|बदल|तैयार|লিখ|তৈরি|বদল/i.test(text);
 if(!changes){
  try{
   const quick=roleIntent(text,context)||resolveTalk(text,context);
   if(['home','patient','patients','labs','report','read','reports','sharing','inventory','lowStock','daySchedule','cases','followups','askDoctor','checkin'].includes(quick.type))return quick;
  }catch{}
 }
 const history=(context.history||[]).reduce((pairs,turn,index,all)=>{
  if(turn.role==='user')pairs.push({text:turn.text,question:all[index+1]?.role==='assistant'?all[index+1].text:''});
  return pairs;
 },[]).slice(-4);
 return request('voice/interpret',{text,language:context.language,patientId:context.patientId,history},{},context.signal);
}
function talk(){
  const {role,scope}=s.session;
  const current=role==='patient'?s.data.patients[0]?.id:s.page==='Patient record'?s.patientId:conversationPatientId;
  return openTalk({role,scope,roleIntent,voiceProvider:s.session.voiceProvider,voiceHosted:s.session.voiceHosted,patients:s.data.patients,patientId:current,language:dashboardLanguage(),interpret:s.session.taskPlanner?interpretTask:undefined,onNext:()=>{if(s.session.scope===scope && s.session.role===role && !document.hidden)talk();},onIntent:async ({type,patientId,text,language})=>{
    if(s.session.scope!==scope || s.session.role!==role)return;
    if(patientId)conversationPatientId=patientId;
    if(role==='patient')chooseLanguage(language);
    render();
    if(type==='draftNote')return noteDraft(patientId,text,language);
    if(type==='draftLab')return labDraft(patientId,text);
    if(await care.dispatch({type,patientId,text,language}))return;
    const navigate=async()=>{
    const patient=s.data.patients.find(p=>p.id===patientId);
    if(type==='enroll'&&role==='doctor'){
      const details=parseIntake(text);
      if(details.name&&details.age&&details.condition&&details.language&&details.instruction)return intakeModal(text);
      return startGuidedIntake(text,language);
    }
    if((type==='inventory'||type==='lowStock')&&role==='pharma'){stockFilter(type==='lowStock'?'low':'all');return go('Inventory')}
    if(type==='labs'&&patient){s.patientId=patient.id;return go(role==='patient'?'My measurements':'Patient measurements')}
    if(type==='home')return go(menu[role][0][0]);
    if(type==='help')return guide();
    if(type==='account')return account();
    if(type==='patients'&&role==='doctor')return go('Patients');
    if(type==='patient'&&role==='doctor'&&patient){s.patientId=patient.id;return go('Patient record');}
    if(type==='plans')return go(role==='doctor'?'Monitoring agents':'My care');
    if((type==='command'||type==='plan')&&role==='doctor'){
      commandModal(patient?.id||'',text);
      if(!patient)document.querySelector('#cmdPatient').selectedIndex=-1;
      return;
    }
    if(type==='sharing'&&role==='patient')return go('Consent');
    if(type==='checkin'&&role==='patient')return openCheckin(language);
    if(type==='cases'||type==='followups'){
      if(role==='doctor'&&patient)return casePicker(patient.id,text);
      return go(role==='doctor'?'Concerns':role==='patient'?'Follow-ups':'Programme cases');
    }
    if(type==='reports'&&role==='doctor')return go('Weekly briefings');
    if(type==='report'||type==='read'){
      const id=role==='patient'?s.data.patients[0]?.id:patient?.id;
      const r=id?s.data.reports.find(r=>r.patientId===id):s.data.briefing;
      if(!r)return toast('No report is available yet.');
      const summary=reportSpeech(s.data,r,language,id);
      showReport({...r,text:summary},id?(getPatient(id)?.name||'Patient')+' · Weekly report':role==='pharma'?'Weekly support update':'Your weekly report',id||'');
      if(type==='read'||spokenFeedbackEnabled(scope))try{await speak(summary,language);}catch(e){if(e.name!=='AbortError')fail(e.message);}
      return;
    }
    throw new Error('That option is unavailable for this account.');
    };
    await navigate();
    if(s.session.scope===scope && !['enroll','report','read','checkin'].includes(type) && spokenFeedbackEnabled(scope)){
      const name=s.data.patients.find(p=>p.id===patientId)?.name;
      await sayReply(navigationReply(type,language,name),language);
    }
  }});
}
async function phonePreferences(){
 if(s.session.role!=='patient'||!s.session.telephoneEligible)throw new Error('Telephone check-ins are unavailable for this account.');
 const p=await request('calls/preferences');
 modal('Telephone preferences',kv('Verified test number',p.maskedNumber||'Unavailable')+kv('Preference',p.enabled?'Previously opted in':'Off')+
     (p.enabled?btn('Turn off previous test calls','savePhone','off','linebtn'):'<p>Current check-ins use voice inside the app.</p>'));
}
const handlers={
 ...care.handlers, talk,phonePrefs:phonePreferences,
 async savePhone(){await request('calls/preferences',{enabled:false});await phonePreferences();toast('Telephone preference updated.')},

 viewLabs(id){if(!getPatient(id))return;s.patientId=id;go(s.session.role==='patient'?'My measurements':'Patient measurements')},
 enroll:()=>intakeModal(),guidedIntake:()=>{close();startGuidedIntake('',dashboardLanguage());},intakeExample:()=>intakeModal(intakeExample),editProfile:id=>editProfile(getPatient(id)),newLab:labModal,correctLab:correction,newReading:id=>readingForm(getPatient(id)),
 stockFilter(v){stockFilter(v);render()},stock:stockModal,newStock,
 async demoPatient(id){if(s.session.mode!=='demo'||s.session.role!=='doctor'||!getPatient(id))throw new Error('The patient workspace is unavailable.');await changeRole('patient',id)},
 async activation(id){const p=getPatient(id);if(!p||s.session.mode!=='supabase')return;const result=await request('enrollment',{patientId:id});modal('Patient activation code',`<p>Give this one-time code to ${h(p.name)} through your approved private channel.</p><p class="activation-code">${h(result.code)}</p><p class="context">Expires ${h(new Date(result.expiresAt).toLocaleString())}.</p>`)},

 menu(){s.mobile=!s.mobile;render()},close,nav:go,account,guide,switch:role=>{
   const patientId=role==='patient' && s.session.role==='doctor' && s.patientId && getPatient(s.patientId)?s.patientId:undefined;
   return changeRole(role,patientId,role==='patient' && s.session.role==='doctor' && !patientId?'sunita':undefined);
 },demoSunita:()=>changeRole('patient',undefined,'sunita'),
 async logout(){clearDrafts();close();s.checkin=null;s.data=null;await request('logout',{});await loadRole()},
 patient(id){s.patientId=id;go('Patient record')},command:id=>commandModal(id),example(){document.querySelector('#instruction').value=sample;document.querySelector('#instruction').focus()},phrase(t){document.querySelector('#instruction').value=t;document.querySelector('#instruction').focus()},interpret,details,source,
 preview(id){preview(s.data.protocols.find(p=>p.id===id))},revise(id){const p=s.data.protocols.find(p=>p.id===id);commandModal(p.patientId,p.scheduleInstruction||p.instruction)},
 async approve(id){await act({type:'approve',protocolId:id});go('Monitoring agents');toast('Monitoring protocol approved.')},
 pause:id=>confirmControl(id,'paused'),resume:id=>confirmControl(id,'active'),end:id=>confirmControl(id,'ended'),async commitControl(ref){const [protocolId,status]=ref.split('|');await act({type:'control',protocolId,status});close();toast('Monitoring status updated.')},
 briefing(){showReport(s.data.briefing,'Portfolio briefing')},report(id){const r=s.data.reports.find(x=>x.patientId===id);showReport(r,getPatient(id)?.name+' · Weekly report',id)},
 async speakReport(id){const r=id?s.data.reports.find(x=>x.patientId===id):s.data.briefing;const language=dashboardLanguage();const message=reportSpeech(s.data,r,language,id||undefined);const displayed=dialog.querySelector('.reporttext');if(displayed)displayed.textContent=message;await speak(message,language)},stop:stopVoice,
 filter(value){s.filter=value;render()},case:showCase,caseStep(status){stepModal(document.querySelector('#caseID').dataset.id,status)},
 async commitStep(status){const id=document.querySelector('#caseID').dataset.id,note=document.querySelector('#caseNote').value.trim();await act({type:'transition',concernId:id,status,note});showCase(id);toast('Case history updated.')},
 startShare(id){const c=s.data.concerns.find(x=>x.id===id);modal('Authorize case sharing',`<p>Share this selected concern and its patient statement with the medicine access team.</p>${kv('Case type',kinds[c.kind])}<blockquote class="quote">${h(c.evidence)}</blockquote><p class="aside-note">Patient sharing consent is granted. The programme can review this case and record its outcome.</p><div class="dialog-actions">${btn('Cancel','case',id,'linebtn')}${btn('Authorize and assign','assign',id,'button','check')}</div>`)},
 async assign(id){await act({type:'assign',concernId:id});showCase(id);toast('Case assigned to the support programme.')},
 dictateInstruction(){return captureField(document.getElementById('instruction'),{scope:s.session.scope,provider:s.session.voiceProvider,enabled:s.session.voiceHosted,lang:dashboardLanguage(),button:document.querySelector('[data-act=dictateInstruction]'),onStatus:toast});},
 patientstart(){if(s.checkin&&!s.checkin.restored)renderQuestion();else startIntro()},discardDraft(){s.checkin=null;clearDrafts();close();render()},startsession:newCheckin,playQ:playQuestion,focusAnswer,nextQuestion:()=>nextQuestion(false),skipQuestion:()=>nextQuestion(true),
 editAnswer(index){s.checkin.position=Number(index);s.checkin.review=false;renderQuestion()},async submitVisit(){await act(visitAction());clearDrafts();s.checkin=null;close();toast('Check-in saved with source evidence.')}
};
document.addEventListener('click',async ev=>{const target=ev.target.closest('[data-act]');if(!target||target.disabled)return;const name=target.dataset.act,fn=handlers[name];if(!fn)return;const lock=['interpret','approve','submitVisit','assign','commitControl','commitStep','switch','logout','activation','demoPatient','savePhone','submitStockInquiry','sendDiscussion','ackSupport','answerSupport','demoSunita'].includes(name);if(lock)target.disabled=true;try{await fn(target.dataset.ref||'')}catch(e){if(e.name!=='AbortError')fail(e.message)}finally{if(lock&&target.isConnected)target.disabled=false}});
document.addEventListener('submit',async ev=>{
 ev.preventDefault();
 const form=ev.target,button=ev.submitter||form.querySelector('button[type="submit"],button:not([type])');
 if(!button||button.disabled)return;
 button.disabled=true;
 try {
  switch(form.id){
   case 'loginform':
    await request('login',{email:document.querySelector('#email').value,password:document.querySelector('#password').value});await loadRole();break;
   case 'redeemform':
    await request('redeem',{code:document.getElementById('redeemCode').value.trim()});await loadRole();toast('Care record connected.');break;
   case 'consentform':{
    const p=s.data.patients[0];await act({type:'consent',patientId:p.id,monitoring:document.querySelector('#monitoring').checked,sharing:document.querySelector('#sharing').checked});clearDrafts();s.checkin=null;toast('Consent preferences saved.');break}
   case 'intakeform':{
    const ids=new Set(s.data.patients.map(p=>p.id));const payload=enrollAction();
    await act(payload);
    const added=s.data.patients.find(p=>!ids.has(p.id)&&p.name===payload.name);
    if(!added){close();go('Patients');toast('Patient saved.');break}
    s.patientId=added.id;go('Patient record');toast('Patient saved.'+(payload.instruction?' Care plan awaits consent and clinician approval.':''));break}
   case 'clinicianNoteForm':{
    const patientId=form.dataset.patient;await act(noteAction(form));close();s.patientId=patientId;go('Patient record');toast('Reviewed report saved.');break;
   }
   case 'profileform':
    await act(editAction(form.dataset.id));close();toast('Patient details updated.');break;
   case 'labform':case 'readingform':{
    const payload=labAction(form.dataset.id);
    if(form.id==='readingform'){payload.type='reading';delete payload.name}
    await act(payload);close();toast('Measurement saved.');break}
   case 'correctform':
    await act(correctAction(form.dataset.id));close();toast('Correction recorded. Previous entries are retained.');break;
   case 'stockitemform':case 'stockmoveform':case 'stockreorderform':
    await act(stockAction(form));if(form.dataset.id)stockModal(form.dataset.id);else close();toast('Inventory updated.');break;
  }
 }catch(e){fail(e.message)}
 finally{if(button.isConnected)button.disabled=false}
});
let intakeTimer;
document.addEventListener('input',ev=>{if(ev.target.id==='newPlan'){clearTimeout(intakeTimer);intakeTimer=setTimeout(updateIntakePreview,250)}if(ev.target.id==='patientsearch')searchPatients(ev.target.value);if(ev.target.id==='answer'&&s.checkin){stopVoice();s.checkin.answers[s.checkin.position]=ev.target.value;persistDraft(s.session,s.checkin)}});
document.addEventListener('change',ev=>{if(ev.target.id==='lang'){clearDrafts();stopVoice();s.checkin=null;chooseLanguage(ev.target.value);setTalkLanguage(ev.target.value,s.session.scope);render()}});
dialog.addEventListener('close',()=>{if(!dialog.open){stopVoice();if(s.checkin&&s.session?.role==='patient'){persistDraft(s.session,s.checkin);render()}}});window.addEventListener('pagehide',stopVoice);
try{s.session=await request('session');if(s.session.mode==='demo'&&!s.session.role)await request('login',{role:'doctor'});await loadRole()}catch(e){stage.innerHTML='<main class="login" id="main">'+brand+'<h1>Workspace unavailable</h1><p class="context">'+h(e.message)+'</p><a href="/" class="textbtn">Retry connection</a></main>'}
