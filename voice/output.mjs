// Send only the current synthetic text after the listener opts in. Audio stays in memory.
const grants=new Set();
const labels={
 en:{title:'Enable AI-generated voice?',description:'Ayuvox will send the text of the reports, questions, and replies you listen to in this workspace to OpenAI. The voice you hear is AI-generated. If OpenAI is unavailable, Ayuvox can read the reply using an installed device voice. Your choice applies to this tab.',allow:'Allow voice playback',cancel:'Use text',play:'Play audio',resume:'Tap Play to hear this AI-generated response.',setup:'OpenAI voice playback is not configured. You can read the response on screen.',unavailable:'Audio playback is unavailable in this browser. You can read the text on screen.',failed:'The spoken response could not be loaded. Please try again.'},
 hi:{title:'एआई द्वारा बनाई आवाज़ चालू करें?',description:'इस कार्यक्षेत्र में आप जो रिपोर्ट, सवाल और जवाब सुनेंगे, उनका पाठ आयुवॉक्स OpenAI को भेजेगा। आवाज़ एआई द्वारा बनाई जाती है। OpenAI उपलब्ध न हो तो डिवाइस की स्थापित आवाज़ जवाब पढ़ सकती है। यह अनुमति इसी टैब के लिए है।',allow:'आवाज़ चलाने की अनुमति दें',cancel:'पाठ पढ़ें',play:'आवाज़ चलाएँ',resume:'एआई द्वारा बनाया जवाब सुनने के लिए टैप करें।',setup:'OpenAI आवाज़ सेवा कॉन्फ़िगर नहीं है। आप स्क्रीन पर जवाब पढ़ सकते हैं।',unavailable:'इस ब्राउज़र में ऑडियो चलाना उपलब्ध नहीं है। आप स्क्रीन पर पाठ पढ़ सकते हैं।',failed:'जवाब की आवाज़ लोड नहीं हुई। फिर कोशिश करें।'},
 bn:{title:'এআই-তৈরি কণ্ঠস্বর চালু করবেন?',description:'এই কর্মক্ষেত্রে যে রিপোর্ট, প্রশ্ন ও উত্তর শুনবেন, সেগুলির পাঠ্য আয়ুভক্স OpenAI-কে পাঠাবে। কণ্ঠস্বরটি এআই দিয়ে তৈরি। OpenAI অনুপলব্ধ হলে ডিভাইসে ইনস্টল করা কণ্ঠস্বর উত্তরটি পড়তে পারে। এই অনুমতি শুধু এই ট্যাবে প্রযোজ্য।',allow:'কণ্ঠস্বর চালানোর অনুমতি দিন',cancel:'লেখা পড়ুন',play:'অডিও চালান',resume:'এআই-তৈরি উত্তর শুনতে অডিও চালান।',setup:'OpenAI কণ্ঠস্বর পরিষেবা কনফিগার করা নেই। স্ক্রিনে উত্তরটি পড়তে পারেন।',unavailable:'এই ব্রাউজারে অডিও চালানো যাচ্ছে না। স্ক্রিনে লেখাটি পড়তে পারেন।',failed:'উত্তরের অডিও লোড করা যায়নি। আবার চেষ্টা করুন।'}
};
const abortError=()=>new DOMException('Playback stopped.','AbortError');
export const speechSetupMessage=lang=>(labels[lang]||labels.en).setup;
export const canPlayHosted=()=>typeof globalThis.Audio==='function'&&typeof globalThis.URL?.createObjectURL==='function'&&typeof globalThis.fetch==='function';
export function chunkSpeechText(value,limit=3000){
 const chunks=[];
 let rest=String(value||'').trim();
 while(rest.length>limit){
  let cut=limit;
  if(/[\uD800-\uDBFF]/.test(rest[cut-1]))cut--;
  const prefix=rest.slice(0,cut);
  const boundary=[...prefix.matchAll(/[.!?।。](?=\s)|\n/gu)].at(-1)?.index;
  const space=prefix.search(/\s+\S*$/u);
  if(boundary!==undefined&&boundary>=limit/2)cut=boundary+1;
  else if(space>=limit/2)cut=space;
  chunks.push(rest.slice(0,cut).trim());rest=rest.slice(cut).trimStart();
 }
 if(rest)chunks.push(rest);
 return chunks;
}
function hasGrant(scope){
 try{return grants.has(scope)||globalThis.sessionStorage?.getItem('ayuvox:speech-output:'+scope)==='on'}catch{return grants.has(scope)}
}
function remember(scope){
 grants.add(scope);
 try{globalThis.sessionStorage?.setItem('ayuvox:speech-output:'+scope,'on')}catch{}
}
export function grantHostedSpeech(scope,provider='gemini'){if(scope)remember(scope+':'+provider)}
function ask(copy,lang,signal,resume=false,onAllow){
 if(signal.aborted)return Promise.reject(abortError());
 const doc=globalThis.document;
 if(!doc?.body)return Promise.reject(new Error(copy.unavailable));
 return new Promise((resolve,reject)=>{
  const dialog=doc.createElement('dialog');dialog.lang=lang;dialog.id='ayuvoxSpeechConsent';
  dialog.className='speech-output-dialog';dialog.setAttribute('aria-labelledby','output-title');
  const body=doc.createElement('div'),title=doc.createElement('h2'),message=doc.createElement('p'),actions=doc.createElement('div');
  body.className='dialog-inner';actions.className='dialog-actions';
  title.id='output-title';title.textContent=resume?copy.play:copy.title;message.textContent=resume?copy.resume:copy.description;
  const allow=doc.createElement('button'),cancel=doc.createElement('button');
  allow.type=cancel.type='button';allow.className='button';cancel.className='linebtn';
  allow.dataset.output=resume?'play':'allow';cancel.dataset.output='cancel';
  allow.textContent=resume?copy.play:copy.allow;cancel.textContent=copy.cancel;
  let closed=false;
  const settle=(ok,next)=>{if(closed)return;closed=true;signal.removeEventListener('abort',stop);dialog.remove();ok?resolve(next):reject(abortError())};
  const stop=()=>settle(false);
  allow.addEventListener('click',()=>{if(!closed)settle(true,onAllow?.())});cancel.addEventListener('click',stop);dialog.addEventListener('cancel',ev=>{ev.preventDefault();stop()});
  dialog.addEventListener('close',stop);signal.addEventListener('abort',stop,{once:true});
  actions.append(cancel,allow);body.append(title,message,actions);dialog.append(body);doc.body.append(dialog);
  try{dialog.showModal()}catch{stop()}
 });
}
async function fetchAudio(text,language,signal,copy){
 if(signal.aborted)throw abortError();
 const controller=new AbortController(),abort=()=>controller.abort();
 signal.addEventListener('abort',abort,{once:true});
 let timedOut=false;
 const timer=setTimeout(()=>{timedOut=true;controller.abort()},45000);
 try{
  const res=await fetch('/api/voice/speak',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json',Accept:'audio/mpeg'},body:JSON.stringify({text,language,consent:true}),signal:controller.signal});
  if(!res.ok){
   const e=await res.json().catch(()=>({}));
   const error=new Error(typeof e.error==='string'?e.error:copy.failed);
   error.httpStatus=res.status;throw error;
  }
  if(!/^audio\/(?:mpeg|mp3|wav)(?:;|$)/i.test(res.headers.get('content-type')||''))throw new Error(copy.failed);
  const blob=await res.blob();if(!blob.size)throw new Error(copy.failed);
  if(signal.aborted)throw abortError();
  return blob;
 }catch(e){if(signal.aborted)throw abortError();if(timedOut)throw new Error(copy.failed);throw e}
 finally{clearTimeout(timer);signal.removeEventListener('abort',abort)}
}
function playAudio(audio,blob,lang,signal,copy){
 if(signal.aborted)return Promise.reject(abortError());
 return new Promise((resolve,reject)=>{
  const uri=URL.createObjectURL(blob);
  const ui=new AbortController();
  let done=false;
  function finish(error){
   if(done)return;done=true;ui.abort();signal.removeEventListener('abort',stop);
   audio.onended=null;audio.onerror=null;audio.pause();audio.removeAttribute('src');audio.load?.();URL.revokeObjectURL(uri);
   error?reject(error):resolve();
  }
  const stop=()=>finish(abortError());
  signal.addEventListener('abort',stop,{once:true});
  audio.onended=()=>finish();audio.onerror=()=>finish(new Error(copy.failed));
  audio.src=uri;
  async function start(){
   try{await audio.play()}
   catch(e){
    if(done)return;
    if(e.name!=='NotAllowedError'){finish(new Error(copy.failed));return}
    try{await ask(copy,lang,ui.signal,true,()=>audio.play())}
    catch(err){if(!done)finish(err.name==='AbortError'?abortError():new Error(copy.unavailable))}
   }
  }
  void start();
 });
}
export async function playHostedText(text,language,scope,signal,provider='openai'){
 const copy=Object.fromEntries(Object.entries(labels[language]||labels.en).map(([key,value])=>[key,value.replaceAll('OpenAI',provider==='gemini'?'Google Gemini':'OpenAI')]));
 if(!scope)throw new Error(copy.setup);
 if(!canPlayHosted())throw new Error(copy.unavailable);
 const chunks=chunkSpeechText(text);
 if(!chunks.length)throw new Error('There is no text to play.');
 if(!hasGrant(scope)){await ask(copy,language,signal);if(signal.aborted)throw abortError();remember(scope)}
 const audio=new Audio();
 for(let i=0;i<chunks.length;i++){
  if(signal.aborted)throw abortError();
  try{
   const blob=await fetchAudio(chunks[i],language,signal,copy);
   await playAudio(audio,blob,language,signal,copy);
  }catch(error){
   if(signal.aborted||error.name==='AbortError')throw abortError();
   const status=error.httpStatus;
   if(!status || status>=500 || [402,408,429].includes(status)){
    error.fallbackText=chunks.slice(i).join(' ');
   }
   throw error;
  }
 }
}
