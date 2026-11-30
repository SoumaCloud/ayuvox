import {captureField,flowWords} from './input-method.mjs';
import {localizeView} from './locale.mjs';
import {icon} from './icons.mjs';
export {icon};
export const appState={session:null,data:null,page:'Overview',patientId:null,filter:'all',mobile:false,checkin:null,speaking:false};
export const h=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const date=(value,full=false)=>{const d=new Date(value);return Number.isFinite(+d)?d.toLocaleDateString((document.documentElement.lang||'en')+'-IN',{day:'numeric',month:full?'long':'short',...(full?{year:'numeric'}:{})}):'—'};
export const lang=value=>({en:'English',hi:'हिन्दी',bn:'বাংলা'}[value]||value||'English');
export const tag=(text,tone='')=>`<span class="tag ${tone}">${h(text)}</span>`;
export const btn=(text,act,ref='',kind='button',sym='')=>`<button type="button" class="${kind}" data-act="${h(act)}" data-ref="${h(ref)}">${sym?icon(sym,16):''}${h(text)}</button>`;
export const actions=(...buttons)=>`<div class="dialog-actions">${buttons.join('')}</div>`;
export const box=(title,content,extra='',hint='')=>`<section class="panel"><div class="panelhead"><div><h2>${h(title)}</h2>${hint?`<p>${h(hint)}</p>`:''}</div>${extra}</div><div class="panelbody">${content}</div></section>`;
export const empty=text=>`<p class="empty">${h(text)}</p>`;
export const kv=(key,val)=>`<div class="kv"><span>${h(key)}</span><strong>${h(val)}</strong></div>`;
export const list=(items,display,hint='Nothing to show yet.')=>items.length?items.map(display).join(''):empty(hint);
export const avatar=(p,index=0)=>`<span aria-hidden="true" class="avatar av${index%4}">${h(p?.initials||'AX')}</span>`;
export const heading=(title,summary='',action='')=>`<header class="page-heading"><div><h1>${h(title)}</h1>${summary?`<p>${h(summary)}</p>`:''}</div>${action}</header>`;
export const statusName=value=>({in_review:'In review',verification_pending:'Awaiting verification',reported:'Reported',assigned:'Assigned',acknowledged:'Acknowledged',resolved:'Resolved',active:'Active',paused:'Paused',draft:'Draft',superseded:'Superseded',ended:'Ended'}[value]||value);
export const kinds={affordability:'Medication access',safety:'Safety case draft',clinical:'Clinical review'};
export const getPatient=id=>appState.data.patients.find(p=>p.id===id);
export const activeProtocol=id=>appState.data.protocols.find(p=>p.patientId===id&&p.status==='active');
export const patientOptions=selected=>appState.data.patients.map(p=>`<option value="${h(p.id)}" ${selected===p.id?'selected':''}>${h(p.name)}</option>`).join('');
export const sorted=items=>[...items].sort((a,b)=>String(b.at).localeCompare(String(a.at)));
export function toast(message){const el=document.querySelector('#notice');el.textContent=message;clearTimeout(toast.timer);toast.timer=setTimeout(()=>{el.textContent=''},4500)}
export const dialog=document.querySelector('#dialog');
export function modal(title,content){dialog.innerHTML=`<div class="dialog-inner"><header class="dialogtop"><h2>${h(title)}</h2>${btn('','close','','closebtn','close').replace('type="button"','type="button" aria-label="Close dialog"')}</header><div id="dialogcontent">${content}</div></div>`;dialog.setAttribute('aria-label',title);localizeView(dialog,document.documentElement.lang||'en');if(!dialog.open)dialog.showModal();
 if(appState.session?.voiceHosted)for(const field of dialog.querySelectorAll('textarea')){
  if(field.id==='answer'||field.id==='instruction')continue;
  const button=document.createElement('button');button.type='button';button.className='linebtn field-voice';button.innerHTML=icon('mic',16);button.append(' '+flowWords(document.documentElement.lang).focus);
  const status=document.createElement('p');status.className='tiny';status.setAttribute('role','status');
  field.after(button,status);button.addEventListener('click',()=>captureField(field,{scope:appState.session.scope,provider:appState.session.voiceProvider,enabled:true,lang:document.documentElement.lang,button,onStatus:text=>{status.textContent=text}}));
 }
}
export function fail(msg){const el=document.createElement('p');el.className='error';el.setAttribute('role','alert');el.textContent=msg;if(dialog.open){dialog.querySelector('.error')?.remove();dialog.querySelector('#dialogcontent').prepend(el)}else{document.querySelector('.content .error')?.remove();document.querySelector('.content,.login,#app').prepend(el)}}
export function tone(status){return status==='resolved'||status==='active'?'dot':status==='reported'||status==='verification_pending'?'warn':'neutral'}
// Fine contours describe a folded ribbon of sound on the briefing cover.
export function waveform(){
 const curves=[];
 for(let layer=0;layer<38;layer++){
  const t=layer/37, points=[];
  for(let j=0;j<=96;j++){
   const a=2*Math.PI*j/96;
   const radial=1+.20*Math.cos(2*a-.8)+.065*Math.sin(3*a+.8*t);
   const x=(38+32*t)*Math.cos(a)*radial;
   const y=(68-32*t)*Math.sin(a)*radial;
   const twist=-1.19+t*.94;
   const px=81+115*t+x*Math.cos(twist)-y*Math.sin(twist);
   const py=106-33*t+19*Math.sin(t*Math.PI)+x*Math.sin(twist)+y*Math.cos(twist);
   points.push((j?'L':'M')+px.toFixed(2)+' '+py.toFixed(2));
  }
  curves.push(`<path d="${points.join('')}Z" stroke="${layer<15?'#9fcab8':layer<27?'#d9eee0':'#73ad8e'}"/>`);
 }
 return `<svg class="wave-art" viewBox="0 0 275 195" fill="none" stroke-width="1" aria-hidden="true" focusable="false">${curves.join('')}</svg>`;
}
