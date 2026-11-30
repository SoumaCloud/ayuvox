import {voiceProvider,geminiSpeech} from './gemini.mjs';
import {problem} from './supabase.mjs';

export function speechConfigured(env,live) {
  return Boolean((voiceProvider(env)==='gemini'?env.GEMINI_API_KEY:env.OPENAI_API_KEY)?.trim()) && (live || env.AYUVOX_DEMO_OPENAI_SPEECH==='true');
}

export async function renderSpeech(body,env,signal) {
  if(body.consent!==true)throw problem(403,'Allow the voice service to generate the spoken reply.');
  if(!['en','hi','bn'].includes(body.language))throw problem(400,'Choose English, Hindi or Bengali.');
  if(typeof body.text!=='string'||!body.text.trim()||body.text.length>3000)throw problem(400,'Use between 1 and 3,000 characters.');
  if(voiceProvider(env)==='gemini')return geminiSpeech(body,env,signal);
  const names={en:'English',hi:'Hindi',bn:'Bengali'};
  let result;
  try {
    result=await fetch('https://api.openai.com/v1/audio/speech',{
      method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},
      signal:AbortSignal.any([signal,AbortSignal.timeout(30000)]),
      body:JSON.stringify({model:'gpt-4o-mini-tts',voice:'marin',input:body.text,
        instructions:'Read the supplied text faithfully in '+names[body.language]+'. Use a calm, warm, clear voice. Preserve names, numbers and medication names. Add no advice or other words.',
        response_format:'mp3'})
    });
  } catch {throw problem(503,'OpenAI speech is unavailable. Try playback again.');}
  if(!result.ok)throw problem(503,'OpenAI speech is unavailable. Check the server configuration.');
  if(!/^audio\//.test(result.headers.get('content-type')||''))throw problem(503,'OpenAI returned an invalid audio response.');
  return new Response(result.body,{headers:{'Content-Type':'audio/mpeg','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
}
