// Only explicit UI actions start playback or capture.
import {playHostedText,canPlayHosted,speechSetupMessage} from './output.mjs';
import {languageCode, languageName, locale} from './languages.mjs';
import {realtimeTurn} from './realtime.mjs';
import {captureTurn,supportsHostedCapture} from './capture.mjs';
export {languageName, questionFor} from './languages.mjs';

let active;
let outputConfig=null;
export function configureVoiceOutput({enabled=false,scope}={}){
 const next={enabled:enabled===true,scope:typeof scope==='string'?scope:''};
 if(next.enabled!==outputConfig?.enabled||next.scope!==outputConfig?.scope)stopVoice();
 outputConfig=next;
}
const speechAPI = () => globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

function matchingVoice(lang) {
  const voices = globalThis.speechSynthesis?.getVoices() || [];
  const norm = code => code.toLowerCase().replaceAll('_', '-');
  const candidates = voices.filter(v => norm(v.lang).split('-')[0] === languageCode(lang));
  return candidates.find(v => norm(v.lang) === norm(locale(lang)) && v.localService) ||
    candidates.find(v => v.localService) || candidates[0];
}

export function voiceCapabilities(lang = 'en') {
  return {
    hosted: supportsHostedCapture(),
    recognition: globalThis.isSecureContext !== false && !!speechAPI(),
    realtime: !!(globalThis.isSecureContext && globalThis.RTCPeerConnection && globalThis.navigator?.mediaDevices?.getUserMedia),
    synthesis: outputConfig?outputConfig.enabled&&!!outputConfig.scope&&canPlayHosted():!!(globalThis.speechSynthesis && globalThis.SpeechSynthesisUtterance),
    voiceReady: outputConfig?outputConfig.enabled&&!!outputConfig.scope&&canPlayHosted():!!matchingVoice(lang)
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
    if(outputConfig){
      const language=languageCode(lang);
      if(!outputConfig.enabled)throw new Error(speechSetupMessage(language));
      return playHostedText(text,language,outputConfig.scope,op.signal);
    }
    const synth = globalThis.speechSynthesis;
    if (!voiceCapabilities(lang).synthesis) throw new Error('Spoken playback is unavailable on this device. The transcript is shown.');
    const content = String(text || '').trim();
    if (!content) throw new Error('There is no text to play.');
    if (!synth.getVoices().length) {
      await runUntilEvent(op.signal, 1800, (end, cleanup) => {
        const loaded = () => end(null);
        synth.addEventListener('voiceschanged', loaded);
        cleanup(() => synth.removeEventListener('voiceschanged', loaded));
        const timeout = setTimeout(loaded, 1000);
        cleanup(() => clearTimeout(timeout));
      });
    }
    const voice = matchingVoice(lang);
    if (!voice) throw new Error('No ' + languageName(lang) + ' voice is installed. Read the transcript or install a matching system voice.');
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
      recognition.onerror = e => end(new Error(recognitionErrors[e.error] || 'Recognition stopped. Try again or type your answer.'));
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
