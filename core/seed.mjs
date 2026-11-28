import {questions} from './protocol.mjs';
import {concernLabel} from './observations.mjs';

export const DAY = 86400000;
export function seed(now = Date.now()) {
  const anchor = new Date(now).getTime();
  const at = days => new Date(anchor - days*DAY).toISOString();
  const patients = [
    ['p1','Ananya Sen','AS',42,'bn','Sample medicine A'],
    ['p2','Ravi Mehta','RM',58,'hi','Sample medicine B'],
    ['p3','Mira Das','MD',37,'en','Sample medicine C']
  ].map(([id,name,initials,age,language,medicine])=>({id,name,initials,age,language,medications:[medicine],synthetic:true,consent:{monitoring:true,sharing:id!=='p3'}}));
  patients[1].condition='Type 2 diabetes (synthetic clinician record)';
  const state = {schemaVersion:2,synthetic:true,patients,protocols:[],conversations:[],observations:[],concerns:[],measurements:[],inventory:[{id:'stock-test-strips',name:'Demonstration glucose test strips',unit:'boxes',quantity:12,reorderPoint:5,movements:[{id:'opening-stock-1',at:at(6),delta:12,balance:12,note:'Synthetic opening stock',actorId:'synthetic-programme'}]}]};
  const reports = [
    ['I managed a short walk today.','My refill was available.','I slept through most of the night.'],
    ['I walked around the house.','I picked up the refill.','I woke once during the night.'],
    ['I walked to the gate.','I have enough tablets for now.','I slept well.']
  ];
  patients.forEach((patient,i)=>{
    const id=patient.id;
    const topics=i===1?['mobility','affordability','sleep','glucose']:['mobility','affordability','sleep'];
    const plan={id:'plan-'+id,patientId:id,objective:'Follow recovery and medication access',questions:topics.map(topic=>({topic,text:questions[topic]})),
      time:'18:00',duration:60,language:'en',escalation:'Flag medication access concerns for clinician review',version:1,status:'active',missing:[],
      approvedAt:at(29),startsAt:at(29),endsAt:at(-31),approvedBy:'synthetic-clinician',at:at(29),instruction:'Daily synthetic recovery check-in.',
      schedule:'daily',timezone:'Asia/Kolkata',reportingFrequency:'weekly',policy:'clinician-review-v1',synthetic:true};
    state.protocols.push(plan);
    for(let day=29;day>=0;day--){
      if (i>0 && day%3!==i) continue;
      const cid='visit-'+id+'-'+(30-day);
      const turns = topics.map((topic,j)=>({question:questions[topic],answer:topic==='glucose'?(118+day%9)+' mg/dL':reports[(day+i)%reports.length][j]}));
      if ((i===0 && (day===2||day===17)) || (i===1 && day===4)) turns[1].answer='I could not afford the refill this week.';
      state.conversations.unshift({id:cid,patientId:id,at:at(day),language:'en',protocolId:plan.id,protocolVersion:1,turns,synthetic:true,unanswered:[]});
      turns.forEach((turn,j)=>{
        const observation={id:'obs-'+cid+'-'+j,patientId:id,at:at(day),recordedAt:at(day),topic:topics[j],quote:turn.answer,conversationId:cid,protocolId:plan.id,protocolVersion:1,verification:'patient-reported',synthetic:true};
        state.observations.unshift(observation);
        if(topics[j]==='glucose') state.measurements.unshift({id:'reading-'+cid,patientId:id,name:'Blood glucose',value:118+day%9,unit:'mg/dL',source:turn.answer,measuredAt:at(day),recordedAt:at(day),timeBasis:'reported-at-check-in',verification:'patient-reported',observationId:observation.id,conversationId:cid,synthetic:true});
        if (turn.answer.includes('could not afford')) {
          const statuses=day===17?['reported','assigned','acknowledged','in_review','verification_pending','resolved']:i===1?['reported','assigned']:['reported'];
          const notes=['Synthetic patient reported a refill barrier.','Clinician shared this statement with the support programme.','Support desk acknowledged the case.','Support desk reviewed eligibility.','A sample support voucher was arranged.','Synthetic patient confirmed the refill was obtained.'];
          state.concerns.unshift({id:'case-'+cid,patientId:id,at:at(day),kind:'affordability',status:statuses.at(-1),summary:concernLabel.affordability,evidence:turn.answer,
            observationId:observation.id,medication:patient.medications[0],assignee:statuses.length>1?'Support programme':'Clinician',synthetic:true,priority:'review',
            history:statuses.map((status,k)=>({status,at:new Date(anchor-day*DAY+k*60000).toISOString(),note:notes[k],actor:['patient','doctor','pharma','pharma','pharma','patient'][k]}))});
        }
      });
    }
  });
  return state;
}
