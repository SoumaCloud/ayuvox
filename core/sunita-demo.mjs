import {questions} from './protocol.mjs';

// Add the interactive Hindi example only to private demo clinics. Earlier records keep their identity and timestamps.
export function addSunitaDemo(state,asOf=Date.now()) {
  if(!state.synthetic || state.demoScenarios?.includes('sunita-v1') || state.patients.some(p=>p.id==='p4'))return false;
  const day=86400000,at=new Date(asOf-day).toISOString(),medical='Sample medicine D',patientId='p4';
  const planId='plan-p4',conversationId='visit-sunita-access',observationId='obs-sunita-access',caseId='case-sunita-support';
  state.patients.push({id:patientId,name:'Sunita Devi',initials:'SD',age:54,language:'hi',medications:[medical],
    condition:'Diabetes follow-up (synthetic clinician record)',synthetic:true,consent:{monitoring:true,sharing:true}});
  state.protocols.push({id:planId,patientId,objective:'Daily glucose and medicine access check-in',questions:['glucose','adherence','affordability'].map(topic=>({topic,text:questions[topic]})),
    time:'18:00',duration:30,language:'hi',escalation:'Flag medication access concerns for clinician review',version:1,status:'active',missing:[],
    at,startsAt:at,approvedAt:at,endsAt:new Date(asOf+29*day).toISOString(),approvedBy:'synthetic-referring-clinician',instruction:'Synthetic Hindi monitoring protocol.',
    schedule:'daily',timezone:'Asia/Kolkata',reportingFrequency:'weekly',policy:'clinician-review-v1',synthetic:true});
  const quote='मेरी दवा इस बार दुकान पर नहीं मिली।';
  state.conversations.push({id:conversationId,at,patientId,language:'hi',protocolId:planId,protocolVersion:1,
    turns:[{question:questions.affordability,answer:quote,topic:'affordability'}],unanswered:[questions.glucose,questions.adherence],synthetic:true});
  state.observations.push({id:observationId,patientId,at,recordedAt:at,topic:'affordability',quote,conversationId,protocolId:planId,protocolVersion:1,verification:'patient-reported',synthetic:true});
  state.concerns.push({id:caseId,patientId,kind:'affordability',status:'assigned',summary:'Medication availability enquiry',at,evidence:quote,observationId,
    medication:medical,assignee:'Support programme',priority:'review',synthetic:true,history:[
      {at,status:'reported',note:'Synthetic patient reported difficulty locating medication.',actor:'patient'},
      {at,status:'assigned',note:'Referring clinician authorized the programme to review the access concern.',actor:'doctor'}]});
  (state.supportRequests??=[]).push({id:'sunita-case-discussion',patientId,caseId,at,kind:'discussion',direction:'doctor_to_pharma',requestedByName:'Dr Ramesh',
    topic:'Discuss availability of '+medical,status:'requested',history:[{at,role:'doctor',status:'requested',note:'Dr Ramesh requested a medicine availability discussion.'}],synthetic:true});
  state.inventory??=[];
  if(!state.inventory.some(x=>x.name.toLowerCase()===medical.toLowerCase()))state.inventory.push({id:'stock-sunita-medicine-d',name:medical,unit:'packs',quantity:8,reorderPoint:3,createdAt:at,
    movements:[{id:'sunita-opening-stock',at,delta:8,balance:8,note:'Synthetic opening stock',actorId:'synthetic-programme'}]});
  (state.demoScenarios??=[]).push('sunita-v1');
  return true;
}
