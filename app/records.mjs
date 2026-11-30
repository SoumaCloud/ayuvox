import {appState as s,h,btn,kv,tag,box,empty,list,date,modal,heading,lang,getPatient,icon} from './ui.mjs';
let previewRequest=0;

export const intakeExample='New patient Miss Smira, age 42, has type 2 diabetes. Ask her about blood sugar and sleep daily at six PM for thirty days in English. Flag concerns for clinician review.';
const languageNames={en:'English',hi:'Hindi',bn:'Bengali'};
const langOptions=chosen=>Object.entries(languageNames).map(([k,name])=>`<option value="${k}" ${k===chosen?'selected':''}>${h(name)}</option>`).join('');
const input=(id,label,value='',type='text',attrs='')=>`<label class="fieldlabel" for="${id}">${h(label)}<input class="field" id="${id}" type="${type}" value="${h(value)}" ${attrs}></label>`;
const textarea=(id,label,value='',attrs='')=>`<label class="fieldlabel" for="${id}">${h(label)}<textarea id="${id}" class="field" ${attrs}>${h(value)}</textarea></label>`;
const val=id=>document.getElementById(id).value.trim();
export function parseIntake(instruction){
 const normalized=instruction.trim();
 const careAt=normalized.search(/\b(?:ask (?:him |her |them |the patient )?(?:about|whether|if|how|what|when|which|questions?\b|ques\b)|monitor\b|check in\b|schedule (?:a |the )?(?:daily )?check|call (?:him|her|them)\b)/i);
 const detail=careAt>=0?normalized.slice(0,careAt):normalized;
 const prefix=detail.match(/\b(?:new patient|(?:add|register|create|enroll|enrol)\s+(?:(?:a|new|a new)\s+)?patient|my patient(?: is)?)\b\s*(?:named\s+|called\s+|is\s+)?[,:]?\s*/i);
 const nameText=prefix?detail.slice(prefix.index+prefix[0].length):'';
 let name=nameText.replace(/^(?:mr|mrs|ms|miss|dr)\.?\s+/i,'').split(/[,.;!?\n]|\s+\b(?:aged?|has|is|with|who|speaks|diagnosed|taking|medication)\b|\s+\d+\b/i)[0].trim();
 if(/^(?:there\b|here\b|a patient\b|someone\b|make\b|create\b|please\b|schedule\b|dashboard\b|need\b|we have\b)/i.test(name))name='';
 const age=detail.match(/\b(?:age[d]?\s*(?:is\s+)?|is\s+)(\d{1,3})\b|\b(\d{1,3})[ -]*(?:years? old|years? of age|y\/o)\b/i);
 const condition=detail.match(/\b(?:has(?: been diagnosed with)?|diagnosed with|condition(?: is)?|with a diagnosis of|presenting with)\s+([^,.;!?\n]+)/i)?.[1]?.split(/\s+and\s+(?:takes|is taking|speaks)/i)[0]?.trim()||'';
 const medication=detail.match(/\b(?:currently takes|takes|is taking|medications? (?:are|is|include))\s+([^.;!?\n]+)/i)?.[1]||'';
 const preferred=Object.entries(languageNames).filter(([,label])=>new RegExp('\\b'+label+'\\b','i').test(normalized));
 return {name,age:age?.[1]||age?.[2]||'',condition,language:preferred.length===1?preferred[0][0]:'',medications:medication,instruction:careAt>=0?normalized.slice(careAt):''};
}
export function intakeModal(utterance='',fields=null){
 const p=fields?{...parseIntake(''),...fields}:parseIntake(utterance);
 modal('New patient',`<p class="context">Review the patient details and care instructions before saving.</p>
 ${utterance?`<details><summary>Original instruction</summary><p class="context">${h(utterance)}</p></details>`:'<div class="row">'+btn('Answer by voice','guidedIntake','','linebtn','mic')+btn('Use spoken example','intakeExample','','textbtn','wave')+'</div>'}
 <form id="intakeform"><div class="field-pair">${input('newName','Patient name',p.name,'text','required maxlength="100"')}${input('newAge','Age in years',p.age,'number','required min="0" max="125" step="1"')}</div>
 ${input('newCondition','Condition / reason for follow-up',p.condition,'text','maxlength="480"')}
 <div class="field-pair"><label class="fieldlabel">Preferred language<select class="field" id="newLang" required><option value="">Choose a language</option>${langOptions(p.language)}</select></label>${input('newMedications','Current medications (optional)',p.medications,'text','maxlength="500" placeholder="Separate medicines with commas"')}</div>
 ${textarea('newPlan','Care instructions (optional)',p.instruction,'maxlength="3000" placeholder="Ask about blood sugar daily at six PM for thirty days in English… "')}
 <div id="intakePreview" aria-live="polite"></div>
 <p class="aside-note">The patient grants monitoring consent in their own workspace. The doctor then approves the care plan.</p>
 <div class="dialog-actions"><button class="button" type="submit">Save patient and draft</button></div></form>`);
 updateIntakePreview();
}
export async function updateIntakePreview(){
 const token=++previewRequest;
 const target=document.querySelector('#intakePreview');if(!target)return;
 const source=val('newPlan');
 if(!source){target.innerHTML=empty('You can add a care plan later.');return}
 target.textContent='Checking care instructions…';
 let result;
 try{const response=await fetch('/api/preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({instruction:source}),credentials:'same-origin',cache:'no-store'});result=await response.json();if(!response.ok)throw new Error(result.error||'Could not check the instructions.');}
 catch(error){if(token===previewRequest&&target.isConnected)target.textContent=error.message;return}
 if(token!==previewRequest||!target.isConnected||source!==val('newPlan'))return;
 target.innerHTML=`<div class="compiled-card"><h3>Plan preview</h3>${kv('Check-in time',result.time?result.time+' IST':'Time needed')}${kv('Monitoring period',result.duration?result.duration+' days':'Duration needed')}${kv('Language',result.language?languageNames[result.language]:'Language needed')}
 <p class="tiny">Questions</p>${list(result.questions,q=>`<p class="question-preview">${h(q.text)}</p>`,'Specify what you want to ask.')}
 ${result.escalation?kv('Review rule',result.escalation):''}${result.missing.length?`<p class="aside-note">Draft needs clarification. ${h(result.missing.join(' '))}</p>`:''}</div>`;
}
export function enrollAction(){return {type:'enroll',name:val('newName'),age:Number(val('newAge')),condition:val('newCondition'),language:val('newLang'),medications:val('newMedications').split(',').map(x=>x.trim()).filter(Boolean),...(val('newPlan')?{instruction:val('newPlan')}:{})}}
const timeValue=t=>new Date(t).getTime();
const labRows=(id)=>[...(s.data.measurements||[])].filter(r=>r.patientId===id).sort((a,b)=>timeValue(b.measuredAt)-timeValue(a.measuredAt));
function graph(rows,unit){
 const values=[...rows].reverse();
 if(values.length<2)return '';
 const min=Math.min(...values.map(r=>r.value)),max=Math.max(...values.map(r=>r.value)),start=timeValue(values[0].measuredAt),last=timeValue(values.at(-1).measuredAt);
 if(start===last)return '';
 const points=values.map(r=>({x:12+276*(timeValue(r.measuredAt)-start)/(last-start),y:max===min?38:65-53*(r.value-min)/(max-min)}));
 const label=values.length+' blood glucose readings, from '+values[0].value+' to '+values.at(-1).value+' '+unit+'.';
 return `<svg class="lab-chart" role="img" aria-label="${h(label)}" viewBox="0 0 300 77" preserveAspectRatio="none"><path d="M8 66H293" fill="none" stroke="#dae5da"/><polyline points="${points.map(p=>p.x.toFixed(1)+','+p.y.toFixed(1)).join(' ')}" fill="none" stroke="#42725b" stroke-width="2.4" stroke-linejoin="round"/>${points.map(p=>`<circle cx="${p.x}" cy="${p.y}" r="3" fill="#42725b"/>`).join('')}</svg>`;
}
export function labs(p){
 if(!p)return empty('Select a patient first.');
 const rows=labRows(p.id);
 const glucose=rows.filter(r=>/glucose|blood sugar/i.test(r.name));
 const byUnit=[...new Map(glucose.map(r=>[JSON.stringify([r.name,r.unit]),[r.name,r.unit]])).values()];
 const series=byUnit.map(([name,unit])=>{const items=glucose.filter(r=>r.unit===unit&&r.name===name).slice(0,14),latest=items[0];return `<div class="glucose-series"><span class="tiny">${h(name)}</span><div class="row spread"><div><strong class="reading">${h(latest.value)}</strong> <span>${h(unit)}</span></div><span class="tiny">${h(date(latest.measuredAt,true))}</span></div>${graph(items,unit)}<p class="tiny">Latest of ${items.length} reading${items.length===1?'':'s'} · ${h(latest.source)} · ${h(latest.verification)}</p></div>`}).join('');
 return box('Blood glucose',series||empty('No glucose readings recorded.'))+
 box('Measurements',list(rows,r=>`<div class="entry"><div class="row spread"><strong>${h(r.name)}</strong><strong>${h(r.value)} ${h(r.unit)}</strong></div><p>${h(date(r.measuredAt,true))} · ${h(r.source)} · ${h(r.verification)}</p>${r.observationId?btn('View source statement','source',r.observationId,'textbtn','file'):''}
 ${r.reason?`<p>Correction reason · ${h(r.reason)}</p>`:''}
 ${r.revisions?.length?`<details><summary>Correction history</summary>${r.revisions.map(v=>`<div class="entry"><strong>${h(v.value)} ${h(v.unit)}</strong><p>${h(v.source)} · ${h(date(v.measuredAt,true))}</p><p>${h(v.reason||'Original entry')}</p></div>`).join('')}</details>`:''}
 ${r.canCorrect?btn('Correct entry','correctLab',r.id,'textbtn'):''}</div>`,'No measurements recorded.'),s.session.role==='doctor'?btn('Add result','newLab',p.id,'linebtn','plus'):(p.consent.monitoring?btn('Add reading','newReading',p.id,'linebtn','plus'):btn('Review consent','nav','Consent','textbtn')));
}
export function clinicalRecord(p){return kv('Reason for follow-up',p.condition||'Not recorded')+kv('Current medications',(p.medications||[]).join(' · ')||'None recorded')}
export function labModal(id){
 const p=getPatient(id);if(!p)throw new Error('Patient record unavailable.');
 const now=new Date(),local=new Date(+now-now.getTimezoneOffset()*60000).toISOString().slice(0,16);
 modal('Add a measurement',`<p class="context">${h(p.name)} · Clinician entry</p><form id="labform" data-id="${h(p.id)}">${input('labName','Measurement','Blood glucose','text','required maxlength="80"')}<div class="field-pair">${input('labValue','Value','','text','inputmode="decimal" required')}${input('labUnit','Unit','mg/dL','text','required maxlength="32"')}</div>
 ${input('labDate','Measured at (local time)',local,'datetime-local','required')}${input('labSource','Source document or device','','text','required maxlength="200" placeholder="e.g. Laboratory report #7"')}
 <div class="dialog-actions"><button class="button" type="submit">Save measurement</button></div></form>`);
}
export function labAction(patientId){return {type:'lab',patientId,name:document.querySelector('#labName')?.value.trim()||'Blood glucose',value:Number(val('labValue').replace(/[०-९০-৯]/g,c=>String(c>='०'&&c<='९'?c.charCodeAt(0)-0x0966:c.charCodeAt(0)-0x09e6))),unit:val('labUnit'),source:val('labSource'),measuredAt:new Date(val('labDate')).toISOString()}}
export function linkPanel(p){const doctor=s.session.role==='doctor';if(!doctor)return '';return box('Patient access',`<p>Check-ins take place in the patient’s browser. Eligible test accounts can also opt into English telephone check-ins in their own sharing settings.</p>`+(s.session.mode==='demo'?btn('Open patient workspace','demoPatient',p.id,'linebtn','users'):btn('Create activation code','activation',p.id,'linebtn','lock')))}
export function redeemPanel(){return heading('Connect your care record')+box('Activation code',`<p>Enter the one-time code your clinician shared with you.</p><form id="redeemform">${input('redeemCode','Activation code','','text','required autocomplete="off" maxlength="160"')}<button class="button" type="submit">Connect my record</button></form>`)}
export function editProfile(p){
 modal('Edit patient details',`<form id="profileform" data-id="${h(p.id)}"><div class="field-pair">${input('newName','Patient name',p.name,'text','required maxlength="100"')}${input('newAge','Age in years',p.age,'number','min="0" max="125" required step="1"')}</div>${input('newCondition','Condition / reason for follow-up',p.condition||'','text','maxlength="480"')}<label class="fieldlabel">Preferred language<select class="field" id="newLang">${langOptions(p.language)}</select></label>${input('newMedications','Current medications (separate with commas)',p.medications.join(', '),'text','maxlength="500"')}<div class="dialog-actions"><button type="submit" class="button">Save changes</button></div></form>`);
}
export function editAction(id){return {type:'editPatient',patientId:id,name:val('newName'),age:Number(val('newAge')),condition:val('newCondition'),language:val('newLang'),medications:val('newMedications').split(',').map(x=>x.trim()).filter(Boolean)}}
const timeInput=iso=>{const d=new Date(iso);return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
export function correction(id){
 const r=(s.data.measurements||[]).find(x=>x.id===id);
 if(!r||!r.canCorrect)throw new Error('This result cannot be corrected by this account.');
 modal('Correct a measurement',`<p class="context">${h(r.name)} · Original entries remain in the history.</p><form id="correctform" data-id="${h(id)}" data-revision="${h(r.revision||1)}"><div class="field-pair">${input('labValue','Corrected value',r.value,'text','inputmode="decimal" required')}${input('labUnit','Unit',r.unit,'text','required maxlength="32"')}</div>${input('labDate','Measured at (local time)',timeInput(r.measuredAt),'datetime-local','required')}${input('labSource','Source document or device',r.source,'text','required maxlength="200"')}${textarea('labReason','Reason for correction','','required maxlength="300"')}<div class="dialog-actions"><button class="button" type="submit">Save correction</button></div></form>`)
}
export function correctAction(id){const {value,unit,source,measuredAt}=labAction('');return {type:'correctMeasurement',measurementId:id,expectedRevision:Number(document.getElementById('correctform').dataset.revision),value,unit,source,measuredAt,reason:val('labReason')}}
export function readingForm(p){const measured=timeInput(new Date());modal('Record blood glucose',`<form id="readingform" data-id="${h(p.id)}"><div class="field-pair">${input('labValue','Meter reading','','text','inputmode="decimal" required')}<label class="fieldlabel">Unit<select id="labUnit" class="field"><option>mg/dL</option><option>mmol/L</option></select></label></div>${input('labDate','Measured at (local time)',measured,'datetime-local','required')}${input('labSource','Reading source','Patient meter','text','required maxlength="200"')}<div class="dialog-actions"><button type="submit" class="button">Save reading</button></div></form>`)}
