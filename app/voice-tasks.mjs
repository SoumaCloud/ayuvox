import {appState as s,h,btn,modal,list,box,date,kv} from './ui.mjs';
import {focusFlow,flowWords} from './input-method.mjs';
import {labModal,readingForm} from './records.mjs';

const copy=(lang,en,hi,bn)=>lang==='hi'?hi:lang==='bn'?bn:en;
export function noteDraft(patientId,sourceText,language){
 const patient=s.data.patients.find(p=>p.id===patientId);
 if(s.session.role!=='doctor'||!patient)throw new Error('Select an assigned patient first.');
 modal(copy(language,'Review patient report','मरीज़ की रिपोर्ट जाँचें','রোগীর রিপোর্ট দেখুন'),kv(copy(language,'Patient','मरीज़','রোগী'),patient.name)+
  '<form id="clinicianNoteForm" data-patient="'+h(patientId)+'"><details><summary>'+copy(language,'Original dictation','आपके बोले हुए शब्द','আপনার বলা কথা')+'</summary><blockquote class="quote" id="noteOriginal">'+h(sourceText)+'</blockquote></details>'+
  '<label class="fieldlabel">'+copy(language,'Report wording','रिपोर्ट का विवरण','রিপোর্টের বিবরণ')+'<textarea class="field" id="noteText" required maxlength="4000">'+h(sourceText)+'</textarea></label>'+
  '<p class="tiny">'+h(flowWords(language).hint)+'</p><label class="checklabel"><input id="noteReviewed" type="checkbox" required> '+copy(language,'I have reviewed this report','मैंने यह रिपोर्ट जाँच ली है','আমি এই রিপোর্ট যাচাই করেছি')+'</label>'+
  '<div class="dialog-actions"><button class="button" type="submit">'+copy(language,'Save report','रिपोर्ट सहेजें','রিপোর্ট সংরক্ষণ করুন')+'</button></div></form>');
 focusFlow(document.getElementById('noteText'));
}
export function noteAction(form){
 return {type:'saveClinicianNote',patientId:form.dataset.patient,sourceText:document.getElementById('noteOriginal').textContent,
 text:document.getElementById('noteText').value,reviewed:document.getElementById('noteReviewed').checked};
}
export function reviewedNotes(patientId){
 const rows=(s.data.clinicianNotes||[]).filter(n=>n.patientId===patientId);
 if(!rows.length)return '';
 const lang=document.documentElement.lang||'en';
 return box(copy(lang,'Doctor’s reports','डॉक्टर की रिपोर्ट','ডাক্তারের রিপোর্ট'),list(rows,n=>'<article class="entry"><span class="tiny">'+h(date(n.at,true))+'</span><p class="reporttext">'+h(n.text)+'</p>'+
  (s.session.role==='doctor'?'<details><summary>'+copy(lang,'Original dictation','मूल शब्द','মূল কথা')+'</summary><blockquote class="quote">'+h(n.sourceText)+'</blockquote></details>':'')+
  (n.observationIds||[]).map(id=>btn(copy(lang,'View source','मूल बातचीत देखें','মূল কথা দেখুন'),'source',id,'textbtn')).join('')+'</article>'));
}
export function labDraft(patientId,text){
 const patient=s.data.patients.find(p=>p.id===patientId);
 if(!patient)throw new Error('Select a patient first.');
 if(s.session.role==='patient')readingForm(patient);else labModal(patientId);
 const fields=document.getElementById('dialogcontent');
 const quote=document.createElement('blockquote');quote.className='quote';quote.textContent=text;fields.prepend(quote);
 focusFlow(document.getElementById('labValue'));
}
