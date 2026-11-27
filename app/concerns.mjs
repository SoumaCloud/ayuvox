import {appState as s,h,icon,btn,box,kv,list,date,tag,heading,getPatient,modal,kinds,statusName,tone} from './ui.mjs';
export function concerns(){
 const all=s.data.concerns,tab=s.filter;
 const roles={pharma:'Support requests',patient:'Your follow-ups',doctor:'Patient follow-ups'};
 const filters={all:'All',open:'Open',resolved:'Resolved',affordability:'Medication access',safety:'Safety review'};
 const rows=all.filter(c=>tab==='all'||(tab==='open'?c.status!=='resolved':tab==='resolved'?c.status==='resolved':c.kind===tab));
 const intro=s.session.role==='pharma'?'Cases shared with your programme by a clinician.':'';
 return heading(roles[s.session.role],intro)+`<div class="tabs" aria-label="Filter follow-ups">${Object.entries(filters).map(([key,label])=>btn(label,'filter',key,key===tab?'active':'')).join('')}</div>`+
  `<section class="panel case-list">${list(rows,c=>`<button type="button" class="case-row" data-act="case" data-ref="${h(c.id)}">
  <span class="follow-icon">${icon(c.kind==='affordability'?'inbox':'flag',18)}</span><span class="follow-copy"><strong>${h(c.summary)}</strong><small>${h(getPatient(c.patientId)?.name||'Shared case')} · ${h(date(c.at))}</small></span>${tag(statusName(c.status),tone(c.status))}${icon('right',16)}</button>`,'No matching cases.')}</section>`;
}
const pharmaStatus={assigned:['acknowledged','Acknowledge case'],acknowledged:['in_review','Begin review'],in_review:['verification_pending','Request patient verification']};
export function showCase(id){const c=s.data.concerns.find(x=>x.id===id);if(!c)throw new Error('Case unavailable.');const role=s.session.role,p=getPatient(c.patientId);let action='';
 if(role==='doctor'&&c.status==='reported'){if(c.kind==='clinical')action=btn('Record clinician review','caseStep','verification_pending','button');else if(p?.consent.sharing)action=btn('Review sharing request','startShare',id,'button','hub');else action='<p class="aside-note">Programme sharing consent is withheld.</p>'}
 if(role==='pharma'&&pharmaStatus[c.status])action=btn(pharmaStatus[c.status][1],'caseStep',pharmaStatus[c.status][0],'button');
 if(role==='patient'&&c.status==='verification_pending')action=btn('Still unresolved','caseStep','reported','linebtn')+btn('Verify resolution','caseStep','resolved','button','check');
 modal(kinds[c.kind]||'Concern',`<div id="caseID" data-id="${h(id)}">${tag(statusName(c.status),tone(c.status))}<p>${h(c.summary)}</p>${kv('Responsible party',c.assignee||'Care team')}${kv('Medication',c.medication||'Unconfirmed')}<p class="tiny">Evidence · Patient statement</p><blockquote class="quote">${h(c.evidence)}</blockquote>${c.safetyDraft?kv('Reporter',c.safetyDraft.reporter)+kv('Recorded',date(c.safetyDraft.recordedAt,true))+kv('Causality',c.safetyDraft.causality)+kv('Information to verify',c.safetyDraft.missing.join(', '))+'<p class="aside-note">This case is a draft for human review.</p>':''}<h3>Case history</h3>${list(c.history,x=>`<div class="entry"><div class="tiny">${h(date(x.at))} · ${h(statusName(x.status))}</div><p>${h(x.note)}</p></div>`)}<div class="dialog-actions">${action}</div></div>`)}
export function stepModal(id,status){const c=s.data.concerns.find(x=>x.id===id);modal(statusName(status),`<p>${h(c.summary)}</p><label class="fieldlabel">Review or verification note<textarea id="caseNote" class="field" maxlength="600"></textarea></label><p class="context">This note will be added to the case history.</p><div id="caseID" data-id="${h(id)}" class="dialog-actions">${btn('Save '+statusName(status).toLowerCase(),'commitStep',status,'button','check')}</div>`)}
