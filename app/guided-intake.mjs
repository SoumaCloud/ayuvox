import {inputLabels} from './input-method.mjs';
import {locales,languageTag,localAnswer,spokenSkip} from './guided-language.mjs';
import {speak,listen,finishListening,voiceCapabilities} from '/voice/browser.mjs';
import {intakeModal,parseIntake} from './records.mjs';
import {appState,h,icon} from './ui.mjs';

const steps=[
 {field:'name',label:'Patient name',prompt:'What is the patient’s name?'},
 {field:'age',label:'Age',prompt:'How old is the patient, in years?'},
 {field:'condition',label:'Reason for follow-up',prompt:'What condition or concern are you following up on?'},
 {field:'language',label:'Preferred language',prompt:'Which language does the patient prefer: English, Hindi, or Bengali?'},
 {field:'questions',label:'Care questions',prompt:'What should the daily check-in ask about? Say skip for no care plan.'},
 {field:'time',label:'Daily time',prompt:'At what time should the patient check in each day, in India time?'},
 {field:'duration',label:'Monitoring period',prompt:'For how many days or weeks should the check-ins continue?'},
 {field:'escalation',label:'Clinician review',prompt:'When should a patient response be flagged for clinician review?'}
];
const names={en:'English',hi:'Hindi',bn:'Bengali'};
const digits={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
export function ageFromSpeech(value){
 const t=String(value).toLowerCase().replace(/^(?:(?:he|she|the patient) is |(?:his|her|their) age is |aged? )/,'').replace(/[.!?,]+$/,'').replace(/\s+(?:years?(?: old| of age)?|yrs?)$/,'').replace(/-/g,' ').trim();
 if(/^\d{1,3}$/.test(t))return Number(t)<=125?Number(t):null;
 if(!t)return null;
 const parts=t.split(/\s+/);
 let base=0;
 if(parts[0]==='one'&&parts[1]==='hundred'){parts.splice(0,2);base=100;if(parts[0]==='and')parts.shift()}
 if(!parts.length)return base||null;
 if(!parts.every(p=>Object.hasOwn(digits,p)))return null;
 if(parts.length===1){const answer=base+digits[parts[0]];return answer<=125?answer:null;}
 const [tens,ones]=parts.map(p=>digits[p]);
 return parts.length===2&&tens>=20&&tens%10===0&&ones>0&&ones<10&&base+tens+ones<=125?base+tens+ones:null;
}
function answerFor(field,input){
 const text=input.trim().replace(/[.!?]+$/,'').trim();
 if(!text)throw new Error('Give an answer, or use Skip to clarify it during review.');
 if(field==='name')return text.replace(/^(?:the patient(?:’s|'s) name is|(?:his|her|their) name is|the name is|it is)\s+/i,'').replace(/^(?:miss|ms|mr|mrs)\.?\s+/i,'').slice(0,100);
 if(field==='age'){const age=ageFromSpeech(text);if(age===null)throw new Error('Give a single age in years, for example “forty two”.');return String(age)}
 if(field==='language'){const found=Object.entries({en:/\benglish\b/i,hi:/\bhindi\b/i,bn:/\b(?:bengali|bangla)\b/i}).filter(([,rx])=>rx.test(text));if(found.length!==1)throw new Error('Choose English, Hindi, or Bengali.');return found[0][0]}
 if(field==='duration'&&!/\b(?:days?|weeks?)\b/i.test(text)){const days=ageFromSpeech(text);if(days!==null)return days+' days';}
 return text;
}
function plannedInstruction(a){
 if(!a.questions)return '';
 const terms=a.questions.replace(/^(?:ask\s+)?(?:(?:him|her|them|the patient)\s+)?(?:about\s+)?/i,'');
 const time=(a.time||'').replace(/^(?:every day |daily )?(?:at )?/i,'');
 let rule=(a.escalation||'').trim();
 if(rule && !/\b(?:flag|escalat\w*|alert|notify|review)\b/i.test(rule))rule='Flag '+rule+' for clinician review';
 return [`Ask about ${terms}`,a.time?`Check in daily at ${time}`:'Check in daily',a.duration?'Monitor for '+a.duration:'',a.language?'Use '+names[a.language]:'',rule].filter(Boolean).join('. ')+'.';
}
let currentGuide=null;
export function startGuidedIntake(initialUtterance='',language='en'){
 const lang=languageTag(language),copy=locales[lang];
 const hostedAvailable=Boolean(appState.session.voiceProvider==='gemini'&&appState.session.voiceHosted&&voiceCapabilities(lang).hosted);
 let provider=hostedAvailable?'hosted':'browser',hostedConsent=false;
 const service=inputLabels(lang,appState.session.voiceProvider);
 const answer=(field,value)=>lang==='en'?answerFor(field,value):localAnswer(field,value,lang);
 const promptText=i=>copy.prompts?.[i]||steps[i].prompt;
 if(appState.session?.role!=='doctor')throw new Error('Open a doctor workspace to add a patient.');
 currentGuide?.();
 const parsed=parseIntake(initialUtterance),answers={};
 const raw={};
 for(const key of ['name','age','condition','language'])if(parsed[key])answers[key]=parsed[key];
 const node=document.createElement('dialog');
 node.lang=lang;node.className='guided-sheet';node.setAttribute('aria-labelledby','guidedTitle');
 node.innerHTML=`<div id="guidedIntake" class="guided-body">
 <div class="row spread"><span class="guided-emblem">${icon('wave',21)}</span><button type="button" data-guided="cancel" class="closebtn" aria-label="Close guided intake">${icon('close',16)}</button></div>
 <h2 id="guidedTitle">Add a patient by voice</h2><p class="context">Answer after each question, or edit your words before saving.</p>
 ${hostedAvailable?`<div id="guidedService"><p class="context">${h(service.guided)}</p><div class="row"><button type="button" class="linebtn" data-guided="allowHosted">${h(service.allow)}</button><button type="button" class="textbtn" data-guided="native">${h(service.native)}</button></div></div>`:''}
 <div class="guided-progress" id="guidedProgress"></div><h3 id="guidedQuestion"></h3>
 <label class="fieldlabel">Your answer<input id="guidedAnswer" class="field" type="text" maxlength="1200" autocomplete="off"></label>
 <p id="guidedStatus" aria-live="polite" role="status"></p><div class="row guided-tools">
 <button class="linebtn" data-guided="listen">Listen for answer</button><button class="linebtn" data-guided="finish">Finish recording</button>
 <button class="linebtn" data-guided="pause">Pause voice</button><button class="textbtn" data-guided="repeat">Repeat question</button></div>
 <div class="dialog-actions"><button class="textbtn" data-guided="back">Back</button><button class="textbtn" data-guided="skip">Skip</button><button class="button" data-guided="next">Continue</button></div>
 <hr class="rule"><button data-guided="manual" class="textbtn">Continue in the form</button></div>`;
 node.querySelector('#guidedTitle').textContent=copy.title;
 node.querySelector('.context').textContent=hostedAvailable?service.method+' · '+service.hosted:copy.intro;
 node.querySelector('.fieldlabel').firstChild.textContent=copy.answer;
 const controls=['listen','finish','pause','repeat','back','skip','next','manual','cancel'];
 controls.forEach((name,i)=>{const b=node.querySelector('[data-guided="'+name+'"]');if(name==='cancel')b.setAttribute('aria-label',copy.buttons[i]);else b.textContent=copy.buttons[i]});
 document.body.append(node);node.showModal();
 const el=id=>node.querySelector('#'+id);
 const button=act=>node.querySelector('[data-guided="'+act+'"]');
 let index=steps.findIndex(x=>!Object.hasOwn(answers,x.field));if(index<0)index=0;
 let epoch=0,controller=null,closed=false,phase='idle';
 function buttons(){button('finish').hidden=phase!=='listening';button('pause').hidden=!['listening','speaking','connecting'].includes(phase);button('listen').hidden=phase==='listening';button('listen').disabled=provider==='hosted'?!hostedConsent:!voiceCapabilities(lang).recognition;button('back').disabled=index===0}
 function status(text,newPhase){phase=newPhase;el('guidedStatus').textContent=text;buttons()}
 function halt(){epoch++;controller?.abort();controller=null;phase='idle';}
 function cleanup(){if(closed)return;closed=true;halt();if(currentGuide===cancel)currentGuide=null;window.removeEventListener('pagehide',cancel);document.removeEventListener('visibilitychange',visibility);node.remove()}
 function cancel(){if(closed)return;cleanup()}
 function visibility(){if(document.visibilityState==='hidden'){halt();status(copy.paused,'paused')}}
 function review(includeCurrent=false){
  if(includeCurrent){const v=el('guidedAnswer').value.trim();if(v){try{answers[steps[index].field]=answer(steps[index].field,v);raw[steps[index].field]=v}catch{delete answers[steps[index].field];raw[steps[index].field]=v}}}
  cleanup();
  const transcript=[initialUtterance,...steps.filter(x=>raw[x.field]||answers[x.field]).map(x=>x.label+': '+(raw[x.field]||answers[x.field]))].filter(Boolean).join('\n');
  intakeModal(transcript,{name:answers.name||'',age:answers.age??'',condition:answers.condition||'',language:answers.language||'',medications:parsed.medications||'',instruction:plannedInstruction(answers)||parsed.instruction||''});
 }
 function complete(value,skip=false){
  halt();const field=steps[index].field;
  if(skip){delete answers[field];delete raw[field];}
  else {try{raw[field]=value;answers[field]=answer(field,value)}catch(e){delete answers[field];status(e.message,'paused');return}}
  if((skip&&field==='questions')||index===steps.length-1){review();return}
  index++;draw();void prompt();
 }
 async function record(){
  halt();const op=epoch;controller=new AbortController();
  if(provider==='hosted'&&!hostedConsent){status(service.guided,'paused');return}
  if(provider==='browser'&&!voiceCapabilities(lang).recognition){status(copy.unavailable,'paused');return}
  status(copy.connecting,'connecting');
  try{
   const answer=await listen(lang,{provider,consent:hostedConsent,onProcessing:()=>{if(epoch===op&&!closed)status(service.processing,'connecting')},signal:controller.signal,onReady:()=>{if(epoch===op&&!closed)status(copy.listening,'listening')},onInterim:t=>{if(epoch===op&&!closed)el('guidedStatus').textContent=t||copy.listening}});
   if(closed||epoch!==op)return;
   el('guidedAnswer').value=answer;const skip=spokenSkip(answer);
   complete(answer,skip);
  }catch(e){if(!closed&&epoch===op)status(e.name==='AbortError'?copy.paused:e.message,'paused')}
 }
 async function prompt(){
  halt();const op=epoch;controller=new AbortController();
  status(copy.speaking,'speaking');
  try{
   await speak(promptText(index),lang,{signal:controller.signal});
   if(!closed&&epoch===op)await record();
  }catch(e){if(!closed&&epoch===op)status(e.name==='AbortError'?copy.paused:copy.read,'paused')}
 }
 function draw(){
  const step=steps[index];el('guidedProgress').textContent=copy.question+' '+(index+1)+' / '+steps.length;
  el('guidedQuestion').textContent=promptText(index);el('guidedQuestion').dataset.field=step.field;
  el('guidedAnswer').value=raw[step.field]||answers[step.field]||'';button('next').textContent=index===steps.length-1?copy.review:copy.buttons[6];buttons();
 }
 node.addEventListener('click',ev=>{
  const action=ev.target.closest('[data-guided]')?.dataset.guided;
  if(action==='allowHosted'){halt();provider='hosted';hostedConsent=true;button('allowHosted').hidden=true;node.querySelector('.context').textContent=service.method+' · '+service.hosted;void prompt()}
  if(action==='native'){halt();provider='browser';hostedConsent=false;button('allowHosted').hidden=false;node.querySelector('.context').textContent=copy.intro;void prompt()}
  if(action==='cancel')cancel();if(action==='manual')review(true);
  if(action==='skip')complete('',true);if(action==='next')complete(el('guidedAnswer').value);
  if(action==='repeat')void prompt();if(action==='listen')void record();if(action==='finish')finishListening();
  if(action==='pause'){halt();status(copy.paused,'paused')}
  if(action==='back'&&index>0){halt();index--;draw();void prompt()}
 });
 el('guidedAnswer').addEventListener('input',()=>{if(['speaking','listening','connecting'].includes(phase)){halt();status(copy.typed,'paused')}});
 el('guidedAnswer').addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();complete(el('guidedAnswer').value)}});
 node.addEventListener('cancel',ev=>{ev.preventDefault();cancel()});node.addEventListener('close',cleanup);
 window.addEventListener('pagehide',cancel);document.addEventListener('visibilitychange',visibility);
 currentGuide=cancel;draw();void prompt();
}
