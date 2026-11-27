import {icon} from './icons.mjs';
export {icon};
export const appState={session:null,data:null,page:'Overview',patientId:null,filter:'all',mobile:false,checkin:null,speaking:false};
export const h=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const date=(value,full=false)=>{const d=new Date(value);return Number.isFinite(+d)?d.toLocaleDateString('en-IN',{day:'numeric',month:full?'long':'short',...(full?{year:'numeric'}:{})}):'—'};
export const lang=value=>({en:'English',hi:'हिन्दी',bn:'বাংলা'}[value]||value||'English');
export const tag=(text,tone='')=>`<span class="tag ${tone}">${h(text)}</span>`;
export const btn=(text,act,ref='',kind='button',sym='')=>`<button type="button" class="${kind}" data-act="${h(act)}" data-ref="${h(ref)}">${sym?icon(sym,16):''}${h(text)}</button>`;
export const actions=(...buttons)=>`<div class="dialog-actions">${buttons.join('')}</div>`;
export const box=(title,content,extra='',hint='')=>`<section class="panel"><div class="panelhead"><div><h2>${h(title)}</h2>${hint?`<p>${h(hint)}</p>`:''}</div>${extra}</div><div class="panelbody">${content}</div></section>`;
export const empty=text=>`<p class="empty">${h(text)}</p>`;
export const kv=(key,val)=>`<div class="kv"><span>${h(key)}</span><strong>${h(val)}</strong></div>`;
export const list=(items,display,hint='Nothing to show yet.')=>items.length?items.map(display).join(''):empty(hint);
export const avatar=(p,index=0)=>`<span aria-hidden="true" class="avatar av${index%4}">${h(p?.initials||'AX')}</span>`;
export const heading=(title,summary='',action='')=>`<div class="page-heading"><div><div class="kicker">${h(({doctor:'Clinician workspace',patient:'Patient workspace',pharma:'Pharmaceutical workspace'})[appState.session.role])}</div><h1>${h(title)}</h1>${summary?`<p>${h(summary)}</p>`:''}</div>${action}</div>`;
export const statusName=value=>({in_review:'In review',verification_pending:'Awaiting verification',reported:'Reported',assigned:'Assigned',acknowledged:'Acknowledged',resolved:'Resolved',active:'Active',paused:'Paused',draft:'Draft',superseded:'Superseded',ended:'Ended'}[value]||value);
export const kinds={affordability:'Medication access',safety:'Safety case draft',clinical:'Clinical review'};
export const getPatient=id=>appState.data.patients.find(p=>p.id===id);
export const activeProtocol=id=>appState.data.protocols.find(p=>p.patientId===id&&p.status==='active');
export const patientOptions=selected=>appState.data.patients.map(p=>`<option value="${h(p.id)}" ${selected===p.id?'selected':''}>${h(p.name)}</option>`).join('');
export const sorted=items=>[...items].sort((a,b)=>String(b.at).localeCompare(String(a.at)));
export function toast(message){const el=document.querySelector('#notice');el.textContent=message;clearTimeout(toast.timer);toast.timer=setTimeout(()=>{el.textContent=''},4500)}
export const dialog=document.querySelector('#dialog');
export function modal(title,content){dialog.innerHTML=`<div class="dialog-inner"><header class="dialogtop"><h2>${h(title)}</h2>${btn('','close','','closebtn','close').replace('type="button"','type="button" aria-label="Close dialog"')}</header><div id="dialogcontent">${content}</div></div>`;dialog.setAttribute('aria-label',title);if(!dialog.open)dialog.showModal()}
export function fail(msg){const el=document.createElement('p');el.className='error';el.setAttribute('role','alert');el.textContent=msg;if(dialog.open){dialog.querySelector('.error')?.remove();dialog.querySelector('#dialogcontent').prepend(el)}else{document.querySelector('.content .error')?.remove();document.querySelector('.content,.login,#app').prepend(el)}}
export function tone(status){return status==='resolved'||status==='active'?'dot':status==='reported'||status==='verification_pending'?'warn':'neutral'}
export const waveform=()=>{const lines=[];for(let k=0;k<30;k++){const points=[];for(let i=0;i<=150;i++){const x=i*2,y=103+(k-15)*2.3+Math.sin(i/16+k/15)*Math.sin(i/30-.65)*60+Math.cos(i/25+.7*k/30)*Math.sin(i/25)*26;points.push(i?'L':'M',x.toFixed(1),' ',y.toFixed(1))}lines.push(`<path d="${points.join('')}" stroke="${k%4?'#bad899':'#e4ecbe'}" stroke-width=".8"/>`)}return `<svg class="wave-art" width="300" height="210" viewBox="0 0 300 210" preserveAspectRatio="none" fill="none" aria-hidden="true">${lines.join('')}</svg>`};
