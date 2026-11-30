// Only explicit UI actions start playback or capture.
import {playHostedText,canPlayHosted} from './output.mjs';
import {languageCode, languageName, locale} from './languages.mjs';
import {realtimeTurn} from './realtime.mjs';
import {captureTurn,supportsHostedCapture} from './capture.mjs';
export {languageName, questionFor} from './languages.mjs';

let active;
let outputConfig=null;
const failedScopes=new Map();
const outputHoldMs=10*60*1000;
const sourceText={
 en:{device:'Device voice',openai:'OpenAI voice',failed:'OpenAI voice is unavailable. Using an installed device voice.',unavailable:'OpenAI voice is unavailable and this device has no matching installed voice. You can read the reply on screen.'},
 hi:{device:'डिवाइस की आवाज़',openai:'OpenAI की आवाज़',failed:'OpenAI की आवाज़ उपलब्ध नहीं है। इस डिवाइस की स्थापित आवाज़ इस्तेमाल हो रही है।',unavailable:'OpenAI की आवाज़ और इस भाषा की स्थापित डिवाइस आवाज़ उपलब्ध नहीं हैं। स्क्रीन पर जवाब पढ़ें।'},
 bn:{device:'ডিভাইসের কণ্ঠস্বর',openai:'OpenAI কণ্ঠস্বর',failed:'OpenAI কণ্ঠস্বর অনুপলব্ধ। ডিভাইসে ইনস্টল করা কণ্ঠস্বর ব্যবহার হচ্ছে।',unavailable:'OpenAI কণ্ঠস্বর ও এই ভাষার ইনস্টল করা কণ্ঠস্বর পাওয়া যাচ্ছে না। স্ক্রিনে উত্তর পড়ুন।'}
};
function providerOnHold(scope){
 scope=scope+':'+(outputConfig?.provider||'openai');
 if(!scope)return false;
 let until=failedScopes.get(scope)||0;
 try{until=Math.max(until,Number(globalThis.sessionStorage?.getItem('ayuvox:output-retry:'+scope))||0)}catch{}
 return until>Date.now();
}
function holdProvider(scope){
 scope=scope+':'+(outputConfig?.provider||'openai');
 const until=Date.now()+outputHoldMs;
 failedScopes.set(scope,until);
 try{globalThis.sessionStorage?.setItem('ayuvox:output-retry:'+scope,String(until))}catch{}
}
function hostedEligible(){return outputConfig?.enabled && !!outputConfig.scope && canPlayHosted() && !providerOnHold(outputConfig.scope)}
export function voiceOutputStatus(lang='en'){
 const copy=sourceText[languageCode(lang)],provider=hostedEligible()?(outputConfig?.provider||'openai'):'device';
 return {provider,label:provider==='gemini'?'Gemini voice':copy[provider],reason:provider==='device'?copy.failed.replaceAll('OpenAI',outputConfig?.provider==='gemini'?'Gemini':'OpenAI'):''};
}
function showOutputSource(lang,device){
 const copy=sourceText[languageCode(lang)],doc=globalThis.document;
 if(!doc?.body)return;
 const prior=doc.getElementById?.('ayuvox-output-source');
 if(!device){prior?.remove();return}
 const activeDialog=Array.from(doc.querySelectorAll?.('dialog[open]')||[]).at(-1);
 const host=activeDialog?.querySelector('.talk-body,.guided-body,.dialog-inner')||activeDialog||doc.querySelector?.('.top-right')||doc.body;
 const badge=prior||doc.createElement('span');
 badge.id='ayuvox-output-source';badge.className='synlabel';badge.textContent=copy.device;badge.title=copy.failed.replaceAll('OpenAI',outputConfig?.provider==='gemini'?'Gemini':'OpenAI');
 badge.setAttribute('role','status');badge.setAttribute('aria-label',copy.failed.replaceAll('OpenAI',outputConfig?.provider==='gemini'?'Gemini':'OpenAI'));
 if(badge.parentElement!==host)host.append(badge);
 const EventType=doc.defaultView?.CustomEvent||globalThis.CustomEvent;
 if(typeof EventType==='function')doc.dispatchEvent?.(new EventType('ayuvox:voice-output',{detail:voiceOutputStatus(lang)}));
}
export function configureVoiceOutput({enabled=false,scope,provider='openai'}={}){
 const next={provider,enabled:enabled===true,scope:typeof scope==='string'?scope:''};
 if(next.enabled!==outputConfig?.enabled||next.scope!==outputConfig?.scope||next.provider!==outputConfig?.provider){stopVoice();globalThis.document?.getElementById?.('ayuvox-output-source')?.remove()}
 outputConfig=next;
}
const speechAPI = () => globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

function matchingVoice(lang,localOnly=false) {
  const voices = globalThis.speechSynthesis?.getVoices() || [];
  const norm = code => code.toLowerCase().replaceAll('_', '-');
  const candidates = voices.filter(v => norm(v.lang).split('-')[0] === languageCode(lang) && (!localOnly||v.localService===true));
  // Prefer the natural-sounding Premium/Enhanced system voices when the device has them installed.
  const quality = v => /premium/i.test(v.name) ? 2 : /enhanced|siri/i.test(v.name) ? 1 : 0;
  const best = list => list.sort((a,b) => quality(b) - quality(a))[0];
  return best(candidates.filter(v => norm(v.lang) === norm(locale(lang)) && v.localService)) ||
    best(candidates.filter(v => v.localService)) || candidates[0];
}

export function voiceCapabilities(lang = 'en') {
  return {
    hosted: supportsHostedCapture(),
    recognition: globalThis.isSecureContext !== false && !!speechAPI(),
    realtime: !!(globalThis.isSecureContext && globalThis.RTCPeerConnection && globalThis.navigator?.mediaDevices?.getUserMedia),
    outputProvider:hostedEligible()?(outputConfig?.provider||'openai'):'device',
    synthesis: Boolean(hostedEligible()||(globalThis.speechSynthesis&&globalThis.SpeechSynthesisUtterance)),
    voiceReady: Boolean(hostedEligible()||matchingVoice(lang,!!outputConfig))
  };
}

export function stopVoice() { active?.controller.abort(); }
export function finishListening() { active?.finish?.(); }

async function voiceOperation(signal, fn) {
  stopVoice();
  if (signal?.aborted) throw new DOMException('Stopped.', 'AbortError');
  const controller = new AbortController();
  const op = {controller, signal: controller.signal};
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, {once:true});
  active = op;
  try { return await fn(op); }
  finally {
    signal?.removeEventListener('abort', cancel);
    if (active === op) active = undefined;
  }
}

function runUntilEvent(signal, waitMs, setup) {
  return new Promise((resolve, reject) => {
    let done = false;
    const dispose = [];
    function settle(err, value) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      for (const fn of dispose.reverse()) { try { fn(); } catch {} }
      if (err) reject(err); else resolve(value);
    }
    const cancel = () => settle(new DOMException('Stopped.', 'AbortError'));
    const timer = setTimeout(() => settle(new Error('Voice timed out. Try again or use the text field.')), waitMs);
    if (signal.aborted) return cancel();
    signal.addEventListener('abort', cancel, {once:true});
    try { setup(settle, fn => dispose.push(fn)); } catch (e) { settle(e); }
  });
}

export function speak(text, lang = 'en', {signal} = {}) {
  return voiceOperation(signal, async op => {
    const language=languageCode(lang),localOnly=Boolean(outputConfig);
    let content=String(text||'').trim(),providerError;
    if(!content)throw new Error('There is no text to play.');
    if(hostedEligible()){
      showOutputSource(language,false);
      try{return await playHostedText(content,language,outputConfig.scope+':'+outputConfig.provider,op.signal,outputConfig.provider)}
      catch(error){
        if(op.signal.aborted||error.name==='AbortError'||!error.fallbackText)throw error;
        holdProvider(outputConfig.scope);
        // A long report may have already played earlier hosted chunks.
        content=error.fallbackText;providerError=error;
      }
    }
    const synth=globalThis.speechSynthesis;
    if(!synth||!globalThis.SpeechSynthesisUtterance){
      throw new Error(providerError?.message||(localOnly?sourceText[language].unavailable:'Spoken playback is unavailable on this device. The transcript is shown.'));
    }
    if (!synth.getVoices().length) {
      await runUntilEvent(op.signal, 1800, (end, cleanup) => {
        const loaded = () => end(null);
        synth.addEventListener('voiceschanged', loaded);
        cleanup(() => synth.removeEventListener('voiceschanged', loaded));
        const timeout = setTimeout(loaded, 1000);
        cleanup(() => clearTimeout(timeout));
      });
    }
    const voice = matchingVoice(lang,localOnly);
    if(!voice && localOnly)throw new Error(sourceText[language].unavailable);
    if (!voice) throw new Error('No ' + languageName(lang) + ' voice is installed. Read the transcript or install a matching system voice.');
    if(localOnly)showOutputSource(language,true);
    // Short utterances also work around browsers stopping long utterances.
    const chunks = content.match(/.{1,180}(?:\s+|$)|.{1,180}/gs) || [content];
    for (const chunk of chunks) {
      await runUntilEvent(op.signal, 60000, (end, cleanup) => {
        const utterance = new SpeechSynthesisUtterance(chunk.trim());
        utterance.lang = voice.lang;
        utterance.voice = voice;
        utterance.onend = () => end(null);
        utterance.onerror = () => end(new Error('Playback was interrupted. You can read the transcript or try again.'));
        cleanup(() => { utterance.onend = utterance.onerror = null; synth.cancel(); });
        synth.speak(utterance);
      });
    }
  });
}

const recognitionErrors = {
  'not-allowed': 'Microphone access was denied. Allow it in your browser or type your answer.',
  'service-not-allowed': 'Browser speech recognition is disabled. Type your answer or use device dictation.',
  'audio-capture': 'No microphone is available. Check the input device or type your answer.',
  'no-speech': 'No speech was heard. Try again or type your answer.',
  'network': 'The browser speech service could not connect. Try again or type your answer.',
  'language-not-supported': 'Recognition for this language is unavailable. Type your answer or use device dictation.'
};

export function listen(lang = 'en', {provider = 'browser', consent=false, onProcessing, onInterim, onReady, signal} = {}) {
  return voiceOperation(signal, op => {
    languageCode(lang);
    if (provider === 'hosted') return captureTurn(op, languageCode(lang), {consent:consent===true,onReady,onProcessing});
    if (provider === 'realtime') return realtimeTurn(op, languageCode(lang), {onReady, onInterim});
    if (provider !== 'browser') throw new Error('Unrecognized voice provider.');
    if (!voiceCapabilities(lang).recognition) throw new Error('Browser recognition is unavailable. Use device dictation or type your answer.');
    return runUntilEvent(op.signal, 90000, (end, cleanup) => {
      const Recognition = speechAPI();
      const recognition = new Recognition();
      recognition.lang = locale(lang);
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.onstart = () => {
        op.finish = () => recognition.stop();
        onReady?.();
      };
      recognition.onresult = event => {
        const finals = [], interim = [];
        for (const result of Array.from(event.results)) {
          (result.isFinal ? finals : interim).push(result[0]?.transcript || '');
        }
        const text = finals.join(' ').trim();
        if (text) end(null, text); else onInterim?.(interim.join(' ').trim());
      };
      recognition.onerror = e => {const error=new Error(recognitionErrors[e.error] || 'Recognition stopped. Try again or type your answer.');error.code=e.error;end(error);};
      recognition.onend = () => end(new Error('No final transcript was received. Try again or type your answer.'));
      cleanup(() => {
        recognition.onstart = recognition.onresult = recognition.onerror = recognition.onend = null;
        op.finish = null;
        recognition.abort();
      });
      recognition.start();
    });
  });
}

globalThis.addEventListener?.('pagehide', stopVoice);
globalThis.document?.addEventListener('visibilitychange', () => {
  if (document.hidden) stopVoice();
});
