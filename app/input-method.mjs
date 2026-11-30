// Shared in-app voice input. Device dictation and typing remain optional.
import {listen,finishListening,stopVoice,voiceCapabilities} from '../voice/browser.mjs';
import {grantHostedSpeech} from '../voice/output.mjs';
const phrases={
 en:{hint:'Tap the microphone and speak. You can edit your words before saving.',focus:'Speak',answer:'Your answer',command:'Your words',submit:'Continue',verify:'Review your answer, then continue.',consent:'I agree to process my speech and save my reviewed answers in this fictional patient record.',language:'Conversation language',output:'Spoken replies',examples:'Hear examples',question:'Hear question',entered:'Ready to review.',listening:'Listening… pause when you’re done, or tap Finish.',processing:'Writing what you said…',finish:'Finish',title:'Use voice in Ayuvox?',privacy:'Your recordings and the text of spoken replies are processed by PROVIDER. Voice is AI-generated. Microphone access stops after each turn. You can always type instead.',allow:'Enable voice',cancel:'Type instead'},
 hi:{hint:'माइक पर टैप करके बोलें। सहेजने से पहले अपनी बात बदल सकते हैं।',focus:'बोलें',answer:'आपका जवाब',command:'आपकी बात',submit:'आगे बढ़ें',verify:'अपना उत्तर जाँचें, फिर आगे बढ़ें।',consent:'मैं अपनी आवाज़ से जवाब लिखने और जाँचे हुए उत्तर इस काल्पनिक मरीज़ के रिकॉर्ड में सहेजने की अनुमति देता/देती हूँ।',language:'बातचीत की भाषा',output:'जवाब सुनें',examples:'उदाहरण सुनें',question:'सवाल सुनें',entered:'अब लिखा हुआ जाँचें।',listening:'सुन रहा हूँ… बात पूरी होने पर रुकें या पूरा करें दबाएँ।',processing:'आपकी बात लिख रहा हूँ…',finish:'पूरा करें',title:'आयुवॉक्स में आवाज़ इस्तेमाल करें?',privacy:'आपकी रिकॉर्डिंग और बोले जाने वाले जवाबों का पाठ PROVIDER द्वारा संसाधित होता है। आवाज़ एआई से बनाई जाती है। हर जवाब के बाद माइक बंद हो जाता है। आप लिख भी सकते हैं।',allow:'आवाज़ चालू करें',cancel:'लिखकर बताएँ'},
 bn:{hint:'মাইকে ট্যাপ করে বলুন। সংরক্ষণের আগে কথাগুলি বদলাতে পারবেন।',focus:'বলুন',answer:'আপনার উত্তর',command:'আপনার কথা',submit:'এগিয়ে যান',verify:'আপনার উত্তর যাচাই করে এগিয়ে যান।',consent:'আমার কথা লিখতে এবং যাচাই করা উত্তর এই কাল্পনিক রোগীর নথিতে সংরক্ষণে আমি সম্মত।',language:'কথোপকথনের ভাষা',output:'উত্তর শুনুন',examples:'উদাহরণ শুনুন',question:'প্রশ্ন শুনুন',entered:'লেখাটি যাচাই করুন।',listening:'শুনছি… বলা শেষ হলে থামুন বা শেষ করুন চাপুন।',processing:'আপনার কথা লিখছি…',finish:'শেষ করুন',title:'আয়ুভক্সে কথা বলবেন?',privacy:'আপনার রেকর্ডিং এবং শোনানো উত্তরের লেখা PROVIDER প্রক্রিয়া করে। কণ্ঠস্বর এআই দিয়ে তৈরি। প্রতিটি কথার পরে মাইক বন্ধ হয়। চাইলে লিখেও জানাতে পারেন।',allow:'কণ্ঠস্বর চালু করুন',cancel:'লিখে জানান'}
};
export const flowWords=lang=>phrases[lang]||phrases.en;
const grants=new Set();
const key=(scope,provider)=>'ayuvox:voice-input:'+scope+':'+provider;
export function voiceInputAllowed(scope,provider){return grants.has(key(scope,provider));}
export function requestVoiceConsent(scope,provider='gemini',lang='en',signal){
 if(signal?.aborted)return Promise.resolve(false);
 if(voiceInputAllowed(scope,provider))return Promise.resolve(true);
 const w=flowWords(lang);
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');dialog.className='speech-output-dialog';dialog.lang=lang;
  const body=document.createElement('div');body.className='dialog-inner';
  const title=document.createElement('h2');title.textContent=w.title;
  const copy=document.createElement('p');copy.textContent=w.privacy.replace('PROVIDER',provider==='gemini'?'Google Gemini':'OpenAI');
  const actions=document.createElement('div');actions.className='dialog-actions';
  const cancel=document.createElement('button'),allow=document.createElement('button');cancel.type=allow.type='button';
  cancel.className='linebtn';allow.className='button';cancel.textContent=w.cancel;allow.textContent=w.allow;allow.dataset.voice='allow';cancel.dataset.voice='cancel';
  let settled=false;
  const finish=ok=>{if(settled)return;settled=true;signal?.removeEventListener('abort',abort);dialog.remove();if(ok){grants.add(key(scope,provider));grantHostedSpeech(scope,provider)}resolve(ok)};
  const abort=()=>finish(false);
  cancel.onclick=()=>finish(false);allow.onclick=()=>finish(true);
  dialog.addEventListener('cancel',ev=>{ev.preventDefault();finish(false)});dialog.addEventListener('close',()=>finish(false));signal?.addEventListener('abort',abort,{once:true});
  actions.append(cancel,allow);body.append(title,copy,actions);dialog.append(body);document.body.append(dialog);dialog.showModal();
 });
}
let fieldTurn;
export async function captureField(field,{scope,provider='gemini',enabled=false,lang='en',button,onText,onStatus}={}){
 if(fieldTurn?.field===field){finishListening();return;}
 fieldTurn?.controller.abort();stopVoice();
 if(!field?.isConnected)return;
 const w=flowWords(lang);
 if(!enabled||!voiceCapabilities(lang).hosted){focusFlow(field);onStatus?.('Voice recording is unavailable here. You can type your answer.');return;}
 const controller=new AbortController(),turn={field,controller};fieldTurn=turn;
 const before=button?.textContent;
 const observer=new field.ownerDocument.defaultView.MutationObserver(()=>{if(!field.isConnected||field.closest('dialog')?.open===false)controller.abort()});observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
 const visibility=()=>{if(document.hidden)controller.abort()};
 const typed=()=>controller.abort();
 document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',typed);field.addEventListener('input',typed);
 try{
  if(!await requestVoiceConsent(scope,provider,lang,controller.signal))return;
  if(controller.signal.aborted||!field.isConnected)return;
  const text=await listen(lang,{provider:'hosted',consent:true,signal:controller.signal,onReady:()=>{if(button)button.textContent=w.finish;onStatus?.(w.listening)},onProcessing:()=>{if(button)button.disabled=true;onStatus?.(w.processing)}});
  if(!field.isConnected||controller.signal.aborted)return;
  field.removeEventListener('input',typed);field.value=text;field.dispatchEvent(new field.ownerDocument.defaultView.Event('input',{bubbles:true}));focusFlow(field);onStatus?.(w.verify);await onText?.(text);
 }catch(e){if(e.name!=='AbortError')onStatus?.(e.message)}
 finally{observer.disconnect();document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',typed);field.removeEventListener('input',typed);if(button?.isConnected){button.textContent=before;button.disabled=false}if(fieldTurn===turn)fieldTurn=null;}
}
export function focusFlow(field){
  if(!field?.isConnected || field.disabled || field.readOnly)return;
  field.focus({preventScroll:true});
  if(typeof field.setSelectionRange==='function'&&(!field.type||['text','search','tel','url','password'].includes(field.type)))field.setSelectionRange(field.value.length,field.value.length);
}
