import {voiceProvider,geminiTranscription} from './gemini.mjs';
import {problem} from './supabase.mjs';

const MAX_AUDIO=4*1024*1024;
const MAX_BODY=MAX_AUDIO+16384;
const containers=new Map([
  ['audio/webm','webm'],['audio/mp4','m4a'],['audio/x-m4a','m4a'],['audio/m4a','m4a'],
  ['audio/ogg','ogg'],['audio/wav','wav'],['audio/x-wav','wav'],['audio/wave','wav'],['audio/mpeg','mp3']
]);
export function hostedDictationConfigured(env,live) {
  return Boolean((voiceProvider(env)==='gemini'?env.GEMINI_API_KEY:env.OPENAI_API_KEY)?.trim()) && (live || env.AYUVOX_DEMO_HOSTED_STT==='true');
}

async function boundedForm(req) {
  const contentType=req.headers.get('content-type')||'';
  if(!/^multipart\/form-data\s*;/i.test(contentType))throw problem(415,'Send a recorded audio clip as multipart form data.');
  if(Number(req.headers.get('content-length'))>MAX_BODY)throw problem(413,'Use a recording smaller than 4 MiB.');
  const reader=req.body?.getReader();
  if(!reader)throw problem(400,'Record an answer before sending.');
  const chunks=[];let bytes=0;
  while(true){
    const {done,value}=await reader.read();
    if(done)break;
    bytes+=value.byteLength;
    if(bytes>MAX_BODY){await reader.cancel();throw problem(413,'Use a recording smaller than 4 MiB.');}
    chunks.push(value);
  }
  try {
    return await new Response(new Blob(chunks),{headers:{'Content-Type':contentType}}).formData();
  } catch {throw problem(400,'The audio form could not be read.');}
}
export async function transcribeRecording(req,env,authorizeUpload) {
  const form=await boundedForm(req);
  if(form.getAll('consent').length!==1||form.get('consent')!=='true')throw problem(403,'Allow the voice service to transcribe this recording.');
  const language=form.get('language'),audio=form.get('audio');
  if(form.getAll('language').length!==1||!['en','hi','bn'].includes(language))throw problem(400,'Choose English, Hindi or Bengali.');
  if(form.getAll('audio').length!==1||!(audio instanceof Blob)||!audio.size)throw problem(400,'Record a single audio clip.');
  if(audio.size>MAX_AUDIO)throw problem(413,'Use a recording smaller than 4 MiB.');
  const suffix=containers.get(audio.type.split(';')[0].trim().toLowerCase());
  if(!suffix)throw problem(415,'Use WebM, M4A, Ogg, MP3 or WAV audio.');
  await authorizeUpload();
  if(voiceProvider(env)==='gemini')return geminiTranscription(audio,language,env,req.signal);
  const upload=new FormData();
  upload.set('file',audio,'dictation.'+suffix);
  upload.set('model','gpt-transcribe');
  upload.set('languages[]',language);
  let provider;
  try{
    const timeout=AbortSignal.timeout(30000);
    const signal=typeof AbortSignal.any==='function'?AbortSignal.any([req.signal,timeout]):timeout;
    provider=await fetch('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY},body:upload,signal,redirect:'error'});
  }catch{throw problem(503,'Transcription could not finish. Retry or type your answer.');}
  if(!provider.ok){
    const detail=await provider.json().catch(()=>({}));
    if(['credit_balance_exhausted','insufficient_quota'].includes(detail.error?.code))throw problem(402,'Voice transcription needs OpenAI API credits. Your recording was released. Add credits, then try again.');
    throw problem(provider.status===429?429:503,'Voice transcription could not connect. Tap the microphone to try again.');
  }
  let result;
  try{result=await provider.json();}catch{throw problem(503,'The transcription provider returned an unreadable response.');}
  if(typeof result.text!=='string'||!result.text.trim())throw problem(422,'No speech was recognized. Try again or type your answer.');
  return {text:result.text.trim(),language};
}
