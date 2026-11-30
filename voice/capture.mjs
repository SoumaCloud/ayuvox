// One consented recording is kept in memory for one transcription request.
const codecs=[
 ['audio/webm;codecs=opus','webm'],['audio/mp4','m4a'],['audio/webm','webm'],['audio/ogg;codecs=opus','ogg']
];
const limit=4*1024*1024;
function format(){
 const Recorder=globalThis.MediaRecorder;
 if(!Recorder || typeof Recorder.isTypeSupported!=='function')return null;
 return codecs.find(([mime])=>Recorder.isTypeSupported(mime))||null;
}
export function supportsHostedCapture(){
 return !!(globalThis.isSecureContext&&globalThis.navigator?.mediaDevices?.getUserMedia&&format());
}
const stopped=()=>new DOMException('Recording stopped.','AbortError');
const release=stream=>stream?.getTracks?.().forEach(track=>track.stop());
export function captureTurn(op,lang,{consent=false,onReady,onProcessing}={}){
 if(!consent)return Promise.reject(new Error('Confirm that the selected voice service may process this recording.'));
 if(!supportsHostedCapture())return Promise.reject(new Error('This browser cannot record a supported audio format. Use browser dictation or type.'));
 const [mime,extension]=format();
 return new Promise((resolve,reject)=>{
  let stream,recorder,timer,meterTimer,audioContext,source,total=0,done=false,finishing=false;
  const chunks=[],upload=new AbortController();
  function deadline(ms,fn){clearTimeout(timer);timer=setTimeout(fn,ms)}
  function settle(error,result){
   if(done)return;done=true;clearTimeout(timer);op.finish=null;
   op.signal.removeEventListener('abort',aborted);
   if(recorder){
    recorder.ondataavailable=recorder.onstop=recorder.onerror=null;
    if(recorder.state!=='inactive')try{recorder.stop()}catch{}
   }
   clearInterval(meterTimer);try{source?.disconnect();audioContext?.close()?.catch(()=>{})}catch{}
   release(stream);stream=null;upload.abort();chunks.length=0;
   if(error)reject(error);else resolve(result);
  }
  function aborted(){settle(stopped())}
  op.signal.addEventListener('abort',aborted,{once:true});
  if(op.signal.aborted){aborted();return}
  deadline(30000,()=>settle(new Error('Microphone permission timed out. Tap the microphone to try again.')));
  function finish(){
   if(finishing||done||!recorder||recorder.state!=='recording')return;
   finishing=true;op.finish=null;clearInterval(meterTimer);
   deadline(5000,()=>settle(new Error('The recorder did not finish. Try a shorter answer.')));
   try{recorder.stop()}catch{settle(new Error('The recording was interrupted. Please try again.'))}
  }
  async function send(){
   if(done)return;
   release(stream);stream=null;
   if(!finishing||!total){settle(new Error('No complete recording was available. Try again or type.'));return}
   deadline(30000,()=>settle(new Error('Transcription timed out. Try browser dictation or enter text.')));
   try{
    onProcessing?.();
    if(done)return;
    const file=new Blob(chunks,{type:mime.split(';')[0]});chunks.length=0;
    const form=new FormData();
    form.append('audio',file,'answer.'+extension);form.append('language',lang);form.append('consent','true');
    const res=await fetch('/api/voice/transcribe',{method:'POST',body:form,credentials:'same-origin',signal:upload.signal,redirect:'error'});
    if(!res.ok){const body=await res.json().catch(()=>({}));throw new Error(typeof body.error==='string'?body.error:'Transcription could not complete. Try browser dictation or type.')}
    const data=await res.json();
    if(typeof data.text!=='string'||!data.text.trim()||data.language!==lang)throw new Error('No usable transcript was returned. Please record again.');
    settle(null,data.text.trim());
   }catch(error){if(!done)settle(error)}
  }
  async function begin(){
   try{
    const acquired=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,channelCount:1},video:false});
    if(done){release(acquired);return}
    stream=acquired;
    if(!stream.getAudioTracks().length)throw new Error('No microphone was available.');
    recorder=new MediaRecorder(stream,{mimeType:mime,audioBitsPerSecond:64000});
    recorder.ondataavailable=event=>{
     if(done||!event.data?.size)return;
     total+=event.data.size;
     if(total>limit){settle(new Error('The recording is too large. Please use a shorter answer.'));return}
     chunks.push(event.data);
    };
    recorder.onerror=()=>settle(new Error('The microphone recording was interrupted.'));
    recorder.onstop=()=>void send();
    recorder.start(500);op.finish=finish;
    deadline(60000,finish);
    // Local amplitude detection only: no custom speech recognition. Always retain Finish.
    const AudioContext=globalThis.AudioContext||globalThis.webkitAudioContext;
    if(AudioContext)try{
     audioContext=new AudioContext();source=audioContext.createMediaStreamSource(stream);
     const analyser=audioContext.createAnalyser();analyser.fftSize=2048;source.connect(analyser);
     const samples=new Uint8Array(analyser.fftSize);let speechAt=0,voiced=0;const started=Date.now();
     void audioContext.resume()?.catch(()=>{});
     meterTimer=setInterval(()=>{
      if(done||finishing||audioContext.state!=='running')return;
      analyser.getByteTimeDomainData(samples);
      let energy=0;for(const value of samples)energy+=((value-128)/128)**2;
      if(Math.sqrt(energy/samples.length)>.018){voiced+=100;speechAt=Date.now()}
      if(voiced>=300&&Date.now()-speechAt>1800)finish();
      else if(!speechAt&&Date.now()-started>15000)settle(new Error('No speech was heard. Tap the microphone to try again.'));
     },100);
    }catch{}
    onReady?.();
   }catch(e){
    if(done)return;
    const message=e.name==='NotAllowedError'?'Microphone access was denied. Allow it in this browser or type your answer.':e.message;
    settle(new Error(message||'Unable to start the microphone. Use browser dictation or type.'));
   }
  }
  void begin();
 });
}
