import {h,btn,kv,list,modal,date} from './ui.mjs';
import {listen,speak,finishListening,voiceCapabilities} from '../voice/browser.mjs';

const copy=(lang,en,hi,bn)=>lang==='hi'?hi:lang==='bn'?bn:en;
const unresolved=r=>['requested','acknowledged'].includes(r.status);
const names={hi:{Sunita:'सुनीता',Ananya:'अनन्या',Ravi:'रवि',Mira:'मीरा'},bn:{Sunita:'সুনীতা',Ananya:'অনন্যা',Ravi:'রবি',Mira:'মীরা'}};
export function roleGreeting(view,session,lang){
  const role=session.role, person=view.patients?.[0], intro=role==='doctor'&&session.mode==='demo'?' Sanmay':'';
  if(role==='doctor')return copy(lang,
    'Hello, Doctor'+intro+'. Would you like to add a patient, hear a report, check a medicine or review today’s check-ins?',
    'नमस्ते डॉक्टर'+(intro?' सन्मय':'')+'। आज किस काम से शुरू करें? मरीज़ की जानकारी, रिपोर्ट या दवा की उपलब्धता?',
    'নমস্কার ডাক্তার'+(intro?' সন্ময়':'')+'! আপনার দিন কেমন যাচ্ছে? নতুন রোগী, রিপোর্ট, ওষুধের খোঁজ বা আজকের চেক-ইন নিয়ে সাহায্য করব?');
  if(role==='patient'){
    const first=String(person?.name||'').split(' ')[0],local=names[lang]?.[first]||first;
    const sunita=first==='Sunita';
    return copy(lang,'Hello'+(local?', '+local:'')+'. How are you feeling? Did you take your medicine today? You can request an appointment, hear your report or share an update.',
      'नमस्ते '+(local?local+' जी, ':'')+(sunita?'कैसी हैं आप?':'आप कैसे हैं?')+' आज आपने अपनी दवा ली? अपनी तबीयत बताइए। चाहें तो रिपोर्ट सुन सकते हैं या डॉक्टर से मिलने का समय माँग सकते हैं।',
      'নমস্কার '+local+'। আজ কেমন আছেন? ওষুধ খেয়েছেন? শরীরের খবর বলুন। চাইলে রিপোর্ট শুনতে পারেন বা ডাক্তারের সঙ্গে দেখা করার সময় চাইতে পারেন।');
  }
  const invitation=view.supportRequests?.find(r=>r.direction==='doctor_to_pharma'&&unresolved(r));
  if(invitation) {
    const who=invitation.requestedByName||'The referring doctor',topic=invitation.topic;
    return copy(lang,'Hello! '+who+' has a question about your authorized case'+(topic?' — '+topic:'')+'. Would you like to open the discussion?',
      'नमस्ते! '+who.replace('Dr Ramesh','डॉक्टर रमेश')+' दवा के बारे में बात करना चाहते हैं। उनका संदेश खोलें?',
      'নমস্কার। '+who.replace('Dr Ramesh','ডাক্তার রমেশ')+' ওষুধের বিষয়ে কথা বলতে চান। বার্তাটি খুলব?');
  }
  return copy(lang,'Hello! Would you like to review a support request, discuss a medicine with the care team, or check inventory?',
    'नमस्ते! क्या आप सहायता का अनुरोध देखना, देखभाल टीम से दवा पर चर्चा करना या स्टॉक जाँचना चाहेंगे?',
    'নমস্কার! সহায়তার অনুরোধ দেখবেন, চিকিৎসা দলের সঙ্গে ওষুধ নিয়ে আলোচনা করবেন, না মজুত দেখবেন?');
}

export function roleIntent(text,context){
  const t=text.toLowerCase().replace(/[’']/g,'').replace(/[-–]/g,' ');
  const role=context.role;
  const result=type=>({type,text,language:context.language});
  if(role==='doctor' && /today.?s? (check.?ins?|schedule|appointments?|patients)|who.*(?:coming|due|scheduled) today|check.?ins? (?:due |scheduled )?today|आज के चेक|আজকের চেক/.test(t))return result('daySchedule');
  if(role==='pharma' && /discuss|discussion|ramesh|रमेश|चर्चा|রমেশ|আলোচনা|^(?:yes|हाँ|হ্যাঁ)[.! ]*$/.test(t))return result('discussionInbox');
  if(role!=='pharma' && !/\b(?:monitor|protocol|agent|care plan|register|enroll)\b/.test(t) && /stock|availab|medicine check|check (?:a |my |the )?(?:medicine|medication)|can i get.*medicine|दवा.*(?:मिल|उपलब्ध|स्टॉक)|(?:ওষুধ|ওষুধটি).*(?:পাব|পাওয়া|মজুত)/.test(t))return result('stockInquiry');
  if(role==='patient' && /appoint|book a visit|(?:talk|speak|discuss|meet|consult).*doctor|डॉक्टर.*(?:बात|मिल)|अपॉइंटमेंट|अपॉइंटमेन्ट|অ্যাপয়েন্টমেন্ট|ডাক্তার.*(?:কথা|দেখা|সাক্ষাৎ)/.test(t))return result('askDoctor');
  if(role==='patient' && /^(?:yes|no|हाँ|हां|नहीं|জি|হ্যাঁ|না)[!?.। ]*$|share (?:my |an? )?update|health update|update (?:my )?doctor|(?:took|missed).*medic|दवा (?:ले ली|ली|नहीं ली)|तबीयत|दवाई.*ली|दवा.*खा ली|दवाई.*खा ली|हाल बता|খবর জান|ওষুধ খে|ওষুধ খাইনি/.test(t))return result('patientUpdate');
  if(/^(?:(?:i am|im|doing|feeling|thanks im|i feel) (?:fine|good|well|great)|hello|hi|ठीक हूँ|मैं ठीक हूँ|ভালো আছি|ভাল আছি)[.! ]*$/.test(t))return result('greeting');
  return null;
}
const pendingAction=(request,role)=>unresolved(request) && (
  request.kind==='stock'?role==='pharma':
  request.direction==='doctor_to_pharma'?role==='pharma':role==='doctor'
);

export function conversationPanel(view,session,lang){
  const speech=roleGreeting(view,session,lang),requests=view.supportRequests||[];
  const label=copy(lang,'Care conversation','बातचीत','যত্ন নিয়ে কথা');
  return '<section class="panel" id="care-conversation" aria-label="'+h(label)+'"><div class="panelbody"><h2>'+h(label)+'</h2><p id="roleGreeting" lang="'+h(lang)+'">'+h(speech)+'</p><div class="row">'+

    btn(copy(lang,'Hear greeting','सुनें','শুনুন'),'hearGreeting','','linebtn','play')+
    (requests.length?btn(copy(lang,'Requests and replies','संदेश और जवाब','বার্তা ও উত্তর')+' ('+requests.length+')','supportInbox','','textbtn','inbox'):'')+
    '</div><p id="greetingStatus" role="status" class="tiny"></p></div></section>';
}

function showScopedRequests(view,role,lang,discussionOnly=false){
  const rows=(view.supportRequests||[]).filter(r=>!discussionOnly || r.kind==='discussion');
  const title=copy(lang,'Requests and replies','संदेश और जवाब','বার্তা ও উত্তর');
  modal(title,list(rows,r=>'<div class="entry"><strong>'+h(r.topic||r.medication||r.kind)+'</strong><p>'+h(r.requestedByName||'')+' · '+h(r.status)+' · '+h(date(r.at))+'</p>'+
    (r.answer?'<p>'+h(r.answer)+'</p>':'')+(pendingAction(r,role)?btn(copy(lang,'Review and reply','देखें और जवाब दें','দেখুন ও উত্তর দিন'),'reviewSupport',r.id,'linebtn','msg'):'')+'</div>',
    copy(lang,'No matching requests.','कोई अनुरोध नहीं है।','কোনো অনুরোধ নেই।'))+
    (role==='pharma'&&view.concerns.length?btn(copy(lang,'Request a discussion','चर्चा का अनुरोध','আলোচনার অনুরোধ'),'newDiscussion','','textbtn','plus'):''));
  return rows;
}

export async function playGreeting(view,session,lang,{thenListen,automatic=false}={}){
  const node=document.querySelector('#roleGreeting'),status=document.querySelector('#greetingStatus');
  const text=roleGreeting(view,session,lang);
  if(node)node.textContent=text;
  if(automatic && !globalThis.navigator?.userActivation?.hasBeenActive)return;
  try{await speak(text,lang);}
  catch(error){
    if(error.name==='AbortError')return;
    if(status?.isConnected)status.textContent=error.message;
  }
  if(node?.isConnected && !document.hidden && thenListen)thenListen();
}

function medicationOptions(person){
  return (person?.medications||[]).map(m=>'<option>'+h(m)+'</option>').join('');
}
function requestStock(view,role,lang,transcript,selected){
  const options=view.patients||[];
  const normalized=transcript.toLowerCase();
  const named=options.filter(p=>normalized.includes(p.name.toLowerCase())||normalized.includes(p.name.split(' ')[0].toLowerCase()));
  const initial=role==='patient'?options[0]:named.length===1?named[0]:options.find(p=>p.id===selected);
  const who=role==='doctor'?'<label class="fieldlabel">Patient<select class="field" id="stockPatient" required><option value="">Choose patient</option>'+
    options.map(p=>'<option value="'+h(p.id)+'" '+(p.id===initial?.id?'selected':'')+'>'+h(p.name)+'</option>').join('')+'</select></label>':'';
  const prompt=copy(lang,'Choose a medicine from the patient record. Confirm to ask the authorized support programme about its stock.',
    'मरीज़ के रिकॉर्ड से दवा चुनें। उपलब्धता पूछने के लिए अधिकृत सहायता कार्यक्रम को अनुरोध भेजने की पुष्टि करें।',
    'রোগীর নথি থেকে ওষুধ বেছে নিন। মজুত জানতে অনুমোদিত সহায়তা কর্মসূচিতে অনুরোধ পাঠানোর আগে নিশ্চিত করুন।');
  modal(copy(lang,'Check medicine availability','दवा की उपलब्धता','ওষুধের খোঁজ'),'<p>'+h(prompt)+'</p>'+who+
    '<label class="fieldlabel">'+h(copy(lang,'Medicine','दवा','ওষুধ'))+'<select class="field" id="stockMedicine">'+medicationOptions(initial)+'</select></label>'+
    btn(copy(lang,'Confirm stock enquiry','उपलब्धता का अनुरोध भेजें','মজুত জানতে অনুরোধ পাঠান'),'submitStockInquiry','','button','check')+
    '<p class="tiny">'+h(copy(lang,'Patient sharing permission is required. Stock information is a snapshot.','जानकारी साझा करने की सहमति आवश्यक है।','তথ্য ভাগ করার অনুমতি প্রয়োজন।'))+'</p>');
  const chooser=document.querySelector('#stockPatient');
  chooser?.addEventListener('change',()=>{document.querySelector('#stockMedicine').innerHTML=medicationOptions(options.find(p=>p.id===chooser.value));});
  return prompt;
}

function noteConsent(available,lang,provider){
  if(!available || !voiceCapabilities(lang).hosted)return '';
  return '<label class="checklabel"><input id="noteHostedConsent" type="checkbox"> '+h(copy(lang,'Send this message recording to OpenAI for transcription.','इस काल्पनिक संदेश की रिकॉर्डिंग लिखित रूप में बदलने के लिए OpenAI को भेजें।','এই বার্তার রেকর্ডিং লিখিত রূপে পেতে OpenAI-তে পাঠান।').replaceAll('OpenAI',provider==='gemini'?'Google Gemini':'OpenAI'))+'</label>';
}
function discussionDraft(view,role,lang,text='',hosted=false,provider='openai'){
  const cases=role==='pharma'?view.concerns.filter(c=>c.status!=='resolved'):[];
  const choose=role==='pharma'?'<label class="fieldlabel">Authorized case<select class="field" id="discussionCase"><option value="">Select a case</option>'+cases.map(c=>'<option value="'+h(c.id)+'">'+h(c.id)+' · '+h(c.medication||c.kind)+'</option>').join('')+'</select></label>':'';
  const label=copy(lang,'Message for the doctor','डॉक्टर के लिए संदेश','ডাক্তারের জন্য বার্তা');
  const prompt=copy(lang,'Review your message, then send the request to the care team. An appointment time requires confirmation.',
    'संदेश जाँचें, फिर देखभाल टीम को अनुरोध भेजें। मुलाकात का समय टीम तय करेगी।','বার্তা যাচাই করে চিকিৎসা দলকে অনুরোধ পাঠান। সাক্ষাতের সময় দলের নিশ্চিত করা প্রয়োজন।');
  modal(label,'<p>'+h(prompt)+'</p>'+choose+'<label class="fieldlabel">'+h(label)+'<textarea class="field" id="supportNote" maxlength="280">'+h(text)+'</textarea></label>'+
    noteConsent(hosted,lang,provider)+'<div class="row">'+btn(copy(lang,'Dictate message','संदेश बोलें','বার্তা বলুন'),'dictateNote','','linebtn','mic')+btn(copy(lang,'Send request','अनुरोध भेजें','অনুরোধ পাঠান'),'sendDiscussion','','button','check')+'</div><p id="noteStatus" role="status"></p>');
  return prompt;
}

async function dictateNote(lang){
  const field=document.querySelector('#supportNote'),status=document.querySelector('#noteStatus');
  if(!field||!status)return;
  if(status.dataset.recording==='yes'){finishListening();return;}
  const hosted=Boolean(document.querySelector('#noteHostedConsent')?.checked);
  if(!hosted && !voiceCapabilities(lang).recognition){field.focus();status.textContent=copy(lang,'Use your device dictation or type your message.','डिवाइस डिक्टेशन इस्तेमाल करें या संदेश लिखें।','ডিভাইসের ডিক্টেশন ব্যবহার করুন বা বার্তা লিখুন।');return;}
  const anchor=field.value;
  status.textContent=copy(lang,'Listening…','सुन रहा हूँ…','শুনছি…');
  const button=dialogButton(field);
  const original=button?.textContent || '';
  status.dataset.recording='yes';
  try {
    const answer=await listen(lang,{provider:hosted?'hosted':'browser',consent:hosted,onReady(){if(button?.isConnected)button.textContent=copy(lang,'Finish recording','रिकॉर्डिंग पूरी करें','রেকর্ডিং শেষ করুন');},onInterim:value=>{if(status.isConnected)status.textContent=value;}});
    if(field.isConnected && anchor===field.value){field.value=answer;field.focus();status.textContent=copy(lang,'Review before sending.','भेजने से पहले जाँचें।','পাঠানোর আগে যাচাই করুন।');}
  } finally {status.dataset.recording='no';if(button?.isConnected)button.textContent=original;}
}
function dialogButton(field){
  return field.closest('dialog')?.querySelector('[data-act="dictateNote"]');
}

export function careConversation({state,act,language,spoken,talk,checkin}){
  const reply=async text=>{if(text&&spoken())try{await speak(text,language());}catch(e){if(e.name!=='AbortError')document.querySelector('#notice').textContent=e.message;}};
  const showInbox=only=>showScopedRequests(state.data,state.session.role,language(),only);
  const handlers={
    hearGreeting:()=>playGreeting(state.data,state.session,language()),
    startConversation:talk,
    supportInbox:()=>showInbox(false),
    newDiscussion:()=>discussionDraft(state.data,state.session.role,language(),'',state.session.voiceHosted,state.session.voiceProvider),
    dictateNote:()=>dictateNote(language()),
    reviewSupport(id){
      const r=state.data.supportRequests?.find(r=>r.id===id);
      if(!r||!pendingAction(r,state.session.role))throw new Error('This request is unavailable.');
      modal('Reply to request',kv('Topic',r.topic||r.medication)+kv('Status',r.status)+
        '<label class="fieldlabel">Your response<textarea id="supportNote" class="field" maxlength="500"></textarea></label><p id="noteStatus" role="status"></p>'+
        noteConsent(state.session.voiceHosted,language(),state.session.voiceProvider)+'<div class="row">'+btn('Dictate response','dictateNote','','linebtn','mic')+(r.status==='requested'?btn('Acknowledge','ackSupport',id,'linebtn'):'')+btn('Send response','answerSupport',id,'button','check')+'</div>');
    },
    async ackSupport(id){
      const note=document.querySelector('#supportNote')?.value.trim()||'Received for review.';
      await act({type:'supportReply',requestId:id,status:'acknowledged',note});showInbox(false);
    },
    async answerSupport(id){
      const note=document.querySelector('#supportNote')?.value.trim();if(!note)throw new Error('Add a response before sending.');
      await act({type:'supportReply',requestId:id,status:'answered',note});showInbox(false);
    },
    async submitStockInquiry(){
      const id=state.session.role==='patient'?state.data.patients[0]?.id:document.querySelector('#stockPatient')?.value;
      const p=state.data.patients.find(p=>p.id===id),medication=document.querySelector('#stockMedicine')?.value;
      if(!p?.consent.sharing)throw new Error('Patient sharing consent is required before requesting availability.');
      if(!p?.medications?.includes(medication))throw new Error('Select a medicine listed in the patient record.');
      await act({type:'stockEnquiry',patientId:id,medication});
      const r=state.data.supportRequests?.find(r=>r.patientId===id&&r.medication===medication&&r.kind==='stock');
      showInbox(false);
      let response = r?.answer || copy(language(),'Your enquiry is recorded.','आपका अनुरोध दर्ज हो गया है।','আপনার অনুরোধ নথিভুক্ত হয়েছে।');
      if (r?.stockSnapshot) {
        const qty=r.stockSnapshot.quantity,unit=r.stockSnapshot.unit;
        const hiUnit=unit==='packs'?'पैक':unit, bnUnit=unit==='packs'?'প্যাক':unit;
        response=copy(language(),response,medication+' के '+qty+' '+hiUnit+' काल्पनिक कार्यक्रम के स्टॉक में हैं।',
          'কাল্পনিক কর্মসূচির মজুতে '+medication+' রয়েছে '+qty+' '+bnUnit+'।');
      }
      const result=document.createElement('p');result.lang=language();result.textContent=response;
      document.querySelector('#dialogcontent')?.prepend(result);
      await reply(response);
    },
    async sendDiscussion(){
      const role=state.session.role, caseId=document.querySelector('#discussionCase')?.value;
      const id=role==='patient'?state.data.patients[0]?.id:state.data.concerns.find(c=>c.id===caseId)?.patientId;
      const topic=document.querySelector('#supportNote')?.value.trim();
      if(!id||!topic)throw new Error('Select an authorized case if shown and enter a message.');
      await act({type:'discussionRequest',patientId:id,topic,...(caseId?{caseId}:{})});showInbox(false);
      await reply(copy(language(),'Your request was sent to the care team.','आपका अनुरोध देखभाल टीम को भेजा गया है।','আপনার অনুরোধ চিকিৎসা দলকে পাঠানো হয়েছে।'));
    }
  };
  async function dispatch(intent){
    const {type,text}=intent,lang=intent.language,view=state.data,role=state.session.role;
    switch(type){
      case 'greeting':{const prompt=roleGreeting(view,state.session,lang);modal(copy(lang,'Talk with Ayuvox','आयुवॉक्स से बात करें','আয়ুভক্সের সঙ্গে কথা বলুন'),'<p>'+h(prompt)+'</p>'+btn(copy(lang,'Reply by voice','बोलकर जवाब दें','কথায় উত্তর দিন'),'talk','','button','mic'));await reply(prompt);break;}
      case 'stockInquiry':await reply(requestStock(view,role,lang,text,state.page==='Patient record'?state.patientId:null));break;
      case 'askDoctor':await reply(discussionDraft(view,role,lang,text,state.session.voiceHosted,state.session.voiceProvider));break;
      case 'patientUpdate':checkin(lang);break;
      case 'discussionInbox':{
        const rows=showInbox(true),r=rows.find(r=>unresolved(r));
        const answer=r?copy(lang,'Discussion request: ','चर्चा का अनुरोध: ','আলোচনার অনুরোধ: ')+(r.topic||'')+'. '+copy(lang,'Select review and reply to respond.','जवाब देने के लिए अनुरोध खोलें।','উত্তর দিতে অনুরোধটি খুলুন।'):copy(lang,'No open discussion requests.','चर्चा का कोई खुला अनुरोध नहीं है।','আলোচনার কোনো খোলা অনুরোধ নেই।');await reply(answer);break;
      }
      case 'daySchedule':{
        const rows=view.protocols.filter(p=>p.status==='active');
        const due=rows.filter(p=>['due','overdue'].includes(p.checkInStatus));
        const answer=copy(lang,'There are '+rows.length+' active monitoring plans; '+due.length+' check-ins are due or overdue.','निगरानी की '+rows.length+' सक्रिय योजनाएँ हैं। '+due.length+' चेक-इन अभी बाकी हैं।','পর্যবেক্ষণের '+rows.length+'টি সক্রিয় পরিকল্পনা রয়েছে। '+due.length+'টি চেক-ইন এখন বাকি আছে।');
        modal(copy(lang,'Today’s check-ins','आज के चेक-इन','আজকের চেক-ইন'),'<p>'+h(answer)+'</p>'+list(rows,p=>'<div class="entry"><strong>'+h(view.patients.find(x=>x.id===p.patientId)?.name)+'</strong><p>'+h(p.time)+' IST · '+h(p.checkInStatus)+'</p></div>'));await reply(answer);break;
      }
      default:return false;
    }
    return true;
  }
  return {handlers,dispatch};
}
