// Conversational task executor: transcript -> interpretation -> pending task -> spoken readback -> approved domain action.
// The model (optional) only proposes fields; this module validates them and runs existing engine actions.
import {execute,project} from '../core/engine.mjs';
import {compile} from '../core/protocol.mjs';
import {generateGemini} from './gemini.mjs';
import {problem} from './supabase.mjs';

const LANGS=['en','hi','bn'];
// Nukta letters (ज़, য়) decompose under NFKC; patterns and input are both NFKC so either spelling matches.
const norm=text=>String(text).normalize('NFKC');
const R=rx=>new RegExp(norm(rx.source),rx.flags);
const mapValues=(o,f)=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,f(v)]));
const pick=(lang,en,hi,bn)=>lang==='hi'?hi:lang==='bn'?bn:en;
const fill=(text,vars)=>text.replace(/\{(\w+)\}/g,(_,k)=>vars[k]??'');
const say=(lang,key,vars={})=>fill(T[key][Math.max(0,LANGS.indexOf(lang))],vars);

const T={
  askNameAge:['Sure, I’ll set up a new patient. What is their name and age?','ठीक है, नया मरीज़ जोड़ता हूँ। उनका नाम और उम्र क्या है?','ঠিক আছে, নতুন রোগী যোগ করছি। তাঁর নাম আর বয়স কত?'],
  askName:['What is the patient’s name?','मरीज़ का नाम क्या है?','রোগীর নাম কী?'],
  askAge:['How old is {name}?','{name} की उम्र क्या है?','{name}-এর বয়স কত?'],
  confirmGuess:['I heard “{heard}”. Did you mean {guess}?','मैंने “{heard}” सुना। क्या आपका मतलब {guess} है?','আমি “{heard}” শুনলাম। আপনি কি {guess} বলতে চেয়েছেন?'],
  askCondition:['I heard “{heard}”. What condition should I record?','मैंने “{heard}” सुना। कौन सी बीमारी दर्ज करूँ?','আমি “{heard}” শুনলাম। কোন রোগ লিখব?'],
  askConditionPlain:['What condition should I record?','कौन सी बीमारी दर्ज करूँ?','কোন রোগ লিখব?'],
  askTime:['What time should the daily check-in be?','रोज़ का चेक-इन किस समय रखूँ?','প্রতিদিনের চেক-ইন কখন রাখব?'],
  askTimeOfDay:['What time in the {part}?','{part} कितने बजे?','{part} কটায়?'],
  askMeridiem:['{hour} in the morning or the evening?','{hour} बजे सुबह या शाम?','{hour}টা সকালে না সন্ধ্যায়?'],
  askDays:['For how many days should I run the check-ins?','चेक-इन कितने दिनों तक चलें?','চেক-ইন কত দিন চলবে?'],
  askPatient:['Which patient do you mean?','किस मरीज़ की बात कर रहे हैं?','কোন রোগীর কথা বলছেন?'],
  confirmPatient:['Did you mean {name}?','क्या आपका मतलब {name} है?','আপনি কি {name}-এর কথা বলছেন?'],
  askNote:['What should the report for {name} say?','{name} की रिपोर्ट में क्या लिखूँ?','{name}-এর রিপোর্টে কী লিখব?'],
  askReading:['What was your sugar reading?','आपकी शुगर रीडिंग कितनी थी?','আপনার সুগারের রিডিং কত ছিল?'],
  askUnit:['Is {value} in mg/dL or mmol/L?','{value} mg/dL में है या mmol/L में?','{value} mg/dL না mmol/L?'],
  askMessage:['What would you like me to tell your doctor?','डॉक्टर को क्या बताऊँ?','ডাক্তারকে কী জানাব?'],
  noCall:['I can’t place phone calls from this workspace, so I’ll use in-app check-ins instead.','इस कार्यक्षेत्र से फ़ोन कॉल नहीं हो सकती, इसलिए ऐप में चेक-इन रखूँगा।','এখান থেকে ফোন করা যায় না, তাই অ্যাপে চেক-ইন রাখব।'],
  phoneLimited:['Phone check-ins only run for the verified test number after the patient grants phone consent; I’ll set up the in-app plan.','फ़ोन चेक-इन केवल सत्यापित टेस्ट नंबर और मरीज़ की सहमति के बाद चलते हैं; मैं ऐप में योजना बनाता हूँ।','ফোন চেক-ইন শুধু যাচাই করা টেস্ট নম্বরে ও রোগীর সম্মতিতে চলে; আমি অ্যাপে পরিকল্পনা করছি।'],
  readPatient:['I have {name}, age {age}{condition}.','मरीज़: {name}, उम्र {age}{condition}।','রোগী: {name}, বয়স {age}{condition}।'],
  withCondition:[', with {condition}',', {condition}',', {condition}'],
  readPlan:[' I’ll prepare daily check-ins at {time} for {days} days in {language}, asking about {topics}.',' मैं {days} दिनों तक रोज़ {time} बजे {language} में चेक-इन रखूँगा, जिसमें {topics} के बारे में पूछा जाएगा।',' আমি {days} দিন ধরে প্রতিদিন {time}-এ {language}-য় চেক-ইন রাখব, যেখানে {topics} নিয়ে জিজ্ঞাসা করা হবে।'],
  planFor:['For {name}: daily check-ins at {time} for {days} days in {language}, asking about {topics}.','{name} के लिए: {days} दिनों तक रोज़ {time} बजे {language} में चेक-इन, {topics} के बारे में।','{name}-এর জন্য: {days} দিন প্রতিদিন {time}-এ {language}-য় চেক-ইন, {topics} নিয়ে।'],
  approve:[' Shall I save and approve this?',' क्या इसे सहेज कर स्वीकृत करूँ?',' এটি সংরক্ষণ করে অনুমোদন করব?'],
  readNote:['Report for {name}: “{text}”. Shall I save it as reviewed?','{name} की रिपोर्ट: “{text}”। क्या इसे जाँची हुई रिपोर्ट के रूप में सहेजूँ?','{name}-এর রিপোর্ট: “{text}”। যাচাই করা রিপোর্ট হিসেবে সংরক্ষণ করব?'],
  readReading:['I’ll record your blood sugar as {value} {unit}, measured now. Is that right?','आपकी शुगर {value} {unit} अभी के समय पर दर्ज करूँगा। सही है?','আপনার সুগার {value} {unit} এখনকার সময়ে লিখব। ঠিক আছে?'],
  readMessage:['I’ll send your doctor: “{text}”{report}. Send it?','डॉक्टर को भेजूँगा: “{text}”{report}। भेज दूँ?','ডাক্তারকে পাঠাব: “{text}”{report}। পাঠাব?'],
  withReport:[', with your latest report attached',', आपकी ताज़ा रिपोर्ट के साथ',', আপনার সাম্প্রতিক রিপোর্ট সহ'],
  readCase:['I’ll move the {summary} case from {from} to {to} with the note “{note}”. Confirm?','{summary} केस को {from} से {to} में, नोट “{note}” के साथ बदलूँगा। पक्का करें?','{summary} কেসটি {from} থেকে {to}-তে, নোট “{note}” সহ বদলাব। নিশ্চিত করবেন?'],
  askCaseNote:['What update should I record on the {summary} case?','{summary} केस पर क्या अपडेट दर्ज करूँ?','{summary} কেসে কী আপডেট লিখব?'],
  noCase:['There is no shared case waiting for your next review step.','आपकी अगली समीक्षा के लिए कोई साझा केस नहीं है।','আপনার পরবর্তী পর্যালোচনার জন্য কোনো শেয়ার করা কেস নেই।'],
  enrolled:['{name} is registered.','{name} का पंजीकरण हो गया।','{name}-এর নিবন্ধন হয়েছে।'],
  planActive:[' The check-in plan at {time} for {days} days is approved and active.',' {time} बजे का {days} दिनों का चेक-इन प्लान स्वीकृत और सक्रिय है।',' {time}-এর {days} দিনের চেক-ইন পরিকল্পনা অনুমোদিত ও সক্রিয়।'],
  planWaiting:[' You approved the check-in plan at {time} for {days} days; it starts when {name} grants monitoring consent in their app.',' {time} बजे का {days} दिनों का प्लान आपने स्वीकृत किया; {name} के ऐप में सहमति देने पर शुरू होगा।',' {time}-এর {days} দিনের পরিকল্পনা আপনি অনুমোদন করেছেন; {name} অ্যাপে সম্মতি দিলে শুরু হবে।'],
  noteSaved:['Saved the reviewed report for {name}. They can now hear it in their app.','{name} की जाँची हुई रिपोर्ट सहेज ली। अब वे इसे अपने ऐप में सुन सकते हैं।','{name}-এর যাচাই করা রিপোর্ট সংরক্ষিত। এখন তাঁরা অ্যাপে শুনতে পারবেন।'],
  readingSaved:['Recorded your blood sugar of {value} {unit}.','आपकी शुगर {value} {unit} दर्ज हो गई।','আপনার সুগার {value} {unit} লেখা হয়েছে।'],
  messageSent:['Your message was sent to your doctor.','आपका संदेश डॉक्टर को भेज दिया गया।','আপনার বার্তা ডাক্তারকে পাঠানো হয়েছে।'],
  caseSaved:['The case is now {to}, with your note recorded.','केस अब {to} है, आपका नोट दर्ज है।','কেসটি এখন {to}, আপনার নোট লেখা হয়েছে।'],
  failed:['I couldn’t complete that: {error}','यह पूरा नहीं हो सका: {error}','এটি করা গেল না: {error}'],
  cancelled:['Okay, I’ve discarded that.','ठीक है, वह रद्द कर दिया।','ঠিক আছে, ওটা বাতিল করলাম।'],
  nothing:['There’s nothing waiting for approval.','अभी स्वीकृति के लिए कुछ नहीं है।','এখন অনুমোদনের জন্য কিছু নেই।'],
  whatChange:['What should I change?','क्या बदलूँ?','কী বদলাব?'],
  unknownDoctor:['I didn’t catch the task. You can say “new patient”, “make a report for Ananya Sen”, or “show my patients”.','मैं काम समझ नहीं पाया। आप कह सकते हैं “नया मरीज़”, “अनन्या सेन की रिपोर्ट बनाओ” या “मेरे मरीज़ दिखाओ”।','কাজটা বুঝতে পারিনি। বলতে পারেন “নতুন রোগী”, “অনন্যা সেনের রিপোর্ট তৈরি করো” বা “আমার রোগীদের দেখাও”।'],
  unknownPatient:['I didn’t catch that. You can say “play my doctor’s report”, “my sugar is 140”, or “tell my doctor I feel dizzy”.','मैं समझ नहीं पाया। आप कह सकते हैं “डॉक्टर की रिपोर्ट सुनाओ”, “मेरी शुगर 140 है” या “डॉक्टर को बताओ मुझे चक्कर आ रहे हैं”।','বুঝতে পারিনি। বলতে পারেন “ডাক্তারের রিপোর্ট শোনাও”, “আমার সুগার 140” বা “ডাক্তারকে বলো মাথা ঘুরছে”।'],
  unknownPharma:['I didn’t catch that. You can say “show low stock”, “how many test strips do we have”, or “update the access case”.','मैं समझ नहीं पाया। आप कह सकते हैं “कम स्टॉक दिखाओ” या “केस अपडेट करो”।','বুঝতে পারিনি। বলতে পারেন “কম মজুত দেখাও” বা “কেস আপডেট করো”।'],
  doctorNote:['Your doctor’s report from {date}: {text}','{date} की डॉक्टर की रिपोर्ट: {text}','{date}-এর ডাক্তারের রিপোর্ট: {text}'],
  noDoctorNote:['Your doctor hasn’t shared a reviewed report yet. Here is your weekly summary.','डॉक्टर ने अभी कोई जाँची हुई रिपोर्ट साझा नहीं की है। यह आपका साप्ताहिक सारांश है।','ডাক্তার এখনও যাচাই করা রিপোর্ট দেননি। এটি আপনার সাপ্তাহিক সারাংশ।'],
  stockCount:['{name}: {quantity} {unit} in stock{low}.','{name}: {quantity} {unit} स्टॉक में{low}।','{name}: মজুত {quantity} {unit}{low}।'],
  belowReorder:[', at or below the reorder point',', पुनः ऑर्डर सीमा पर या नीचे',', পুনরায় অর্ডারের সীমায় বা নিচে'],
  readings:['Latest readings for {name}: {list}.','{name} की ताज़ा रीडिंग: {list}।','{name}-এর সাম্প্রতিক রিডিং: {list}।'],
  noReadings:['No readings are recorded for {name} yet.','{name} की कोई रीडिंग अभी दर्ज नहीं है।','{name}-এর কোনো রিডিং এখনও নেই।'],
  opened:['Opening {what}.','{what} खोल रहा हूँ।','{what} খুলছি।'],
  checkin:['Let’s start your check-in.','चलिए आपका चेक-इन शुरू करते हैं।','চলুন আপনার চেক-ইন শুরু করি।'],
  noCheckin:['You don’t have an active check-in plan yet. I can send a message to your doctor instead.','आपका अभी कोई सक्रिय चेक-इन प्लान नहीं है। मैं डॉक्टर को संदेश भेज सकता हूँ।','আপনার এখনও সক্রিয় চেক-ইন পরিকল্পনা নেই। আমি ডাক্তারকে বার্তা পাঠাতে পারি।'],
  clinical:['I can’t change medicines or doses. I can note it in a report or send it to the doctor for review.','मैं दवा या खुराक नहीं बदल सकता। इसे रिपोर्ट में लिख सकता हूँ या डॉक्टर को समीक्षा के लिए भेज सकता हूँ।','আমি ওষুধ বা ডোজ বদলাতে পারি না। রিপোর্টে লিখতে বা ডাক্তারকে পর্যালোচনার জন্য পাঠাতে পারি।']
};
const TOPICS={glucose:['blood sugar','शुगर','সুগার'],adherence:['taking medicines','दवाइयाँ लेना','ওষুধ খাওয়া'],pain:['pain','दर्द','ব্যথা'],sleep:['sleep','नींद','ঘুম'],appetite:['appetite','भूख','খিদে'],mobility:['walking','चलना-फिरना','হাঁটাচলা'],affordability:['medicine access','दवा की उपलब्धता','ওষুধ পাওয়া'],safety:['side effects','दुष्प्रभाव','পার্শ্বপ্রতিক্রিয়া'],recovery:['recovery','स्वास्थ्य में सुधार','সুস্থ হওয়া']};
// Phrases chosen so core/protocol.mjs compile() recognizes each topic.
const TOPIC_INSTRUCTION={glucose:'blood sugar',adherence:'taking their medicines',pain:'pain',sleep:'sleep',appetite:'appetite',mobility:'mobility',affordability:'medication access',safety:'side effects',recovery:'recovery'};
const TOPIC_RX={glucose:/ (?:sugar|glucose|शुगर|शक्कर|সুগার|গ্লুকোজ) /,adherence:/ (?:medicines?|medications?|meds|tablets?|pills?|दवा|दवाई|दवाइयाँ|दवाओं|ওষুধ|ঔষধ) /,pain:/ (?:pain|दर्द|ব্যথা) /,sleep:/ (?:sleep\w*|नींद|ঘুম) /,appetite:/ (?:appetite|eating|भूख|খিদে) /,mobility:/ (?:walking|mobility|चलना|হাঁটা\S*) /,affordability:/ (?:cost|afford\w*|price|खर्च|দাম) /,safety:/ (?:side effects?|reactions?|दुष्प्रभाव|পার্শ্বপ্রতিক্রিয়া) /,recovery:/ (?:recovery|healing) /};
const CONDITIONS={diabetes:['diabetes','diabetic','मधुमेह','डायबिटीज','डायबिटीज़','ডায়াবেটিস','মধুমেহ'],hypertension:['hypertension','high blood pressure','high bp','उच्च रक्तचाप','हाई बीपी','উচ্চ রক্তচাপ'],asthma:['asthma','दमा','হাঁপানি'],copd:['copd'],'heart failure':['heart failure'],thyroid:['thyroid','थायराइड','থাইরয়েড'],arthritis:['arthritis','गठिया'],'kidney disease':['kidney disease','ckd'],tuberculosis:['tuberculosis','टीबी'],anaemia:['anaemia','anemia']};
const CONDITION_TOPICS={diabetes:['glucose','adherence'],hypertension:['adherence','safety']};
const LANGUAGE_NAMES={en:['English','अंग्रेज़ी','ইংরেজি'],hi:['Hindi','हिंदी','হিন্দি'],bn:['Bengali','बंगाली','বাংলা']};
const PART={morning:['morning','सुबह','সকালে'],evening:['evening','शाम','সন্ধ্যায়']};
const STATUS={acknowledged:['acknowledged','स्वीकार','গ্রহণ করা'],in_review:['in review','समीक्षा में','পর্যালোচনায়'],verification_pending:['awaiting patient verification','मरीज़ की पुष्टि बाकी','রোগীর যাচাইয়ের অপেক্ষায়'],assigned:['assigned','सौंपा गया','বরাদ্দ']};
const NEXT={assigned:'acknowledged',acknowledged:'in_review',in_review:'verification_pending'};
const ALIASES={'ananya sen':['अनन्या सेन','অনন্যা সেন'],'ravi mehta':['रवि मेहता','রবি মেহতা'],'mira das':['मीरा दास','মীরা দাস'],'sunita devi':['सुनीता देवी','সুনীতা দেবী']};
for(const k in TOPIC_RX)TOPIC_RX[k]=R(TOPIC_RX[k]);
for(const k in CONDITIONS)CONDITIONS[k]=CONDITIONS[k].map(norm);
for(const k in ALIASES)ALIASES[k]=ALIASES[k].map(norm);
const label=(map,key,lang)=>map[key]?.[Math.max(0,LANGS.indexOf(lang))]??key;
const join=(items,lang)=>items.length<2?items.join(''):items.slice(0,-1).join(', ')+pick(lang,' and ',' और ',' আর ')+items.at(-1);

// ---------- text normalization ----------
const UNITS='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS={twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
export function digitize(text){
  return norm(text)
    .replace(/[०-९]/g,d=>d.charCodeAt(0)-0x966).replace(/[০-৯]/g,d=>d.charCodeAt(0)-0x9e6)
    .replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[\s-]+(one|two|three|four|five|six|seven|eight|nine))?\b/gi,(_,t,u)=>String(TENS[t.toLowerCase()]+(u?UNITS.indexOf(u.toLowerCase()):0)))
    .replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)\b/gi,w=>String(UNITS.indexOf(w.toLowerCase())))
    .replace(/\b(?:a|1)\s+hundred\b/gi,'1 hundred').replace(/\b(\d+)\s+hundred(?:\s+and)?\s+(\d+)\b/gi,(_,h,r)=>String(h*100+Number(r))).replace(/\b(\d+)\s+hundred\b/gi,(_,h)=>String(h*100));
}
const flat=text=>' '+digitize(text).toLowerCase().replace(/[’`]/g,"'").replace(/'s\b/g,'').replace(/(?<!\d):|:(?!\d)/g,' ').replace(/[^\p{L}\p{M}\p{N}:\/.]+/gu,' ').replace(/(?<!\d)\.|\.(?!\d)/g,' ').replace(/\s+/g,' ').trim()+' ';
function lev(a,b){
  const d=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){let prev=d[0];d[0]=i;for(let j=1;j<=b.length;j++){const t=d[j];d[j]=Math.min(d[j]+1,d[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=t;}}
  return d[b.length];
}
const close=(heard,target)=>heard.length>=4&&heard[0]===target[0]&&lev(heard,target)<=Math.ceil(target.length*0.4);
const title=name=>name.trim().split(/\s+/).slice(0,3).map(w=>w[0].toLocaleUpperCase()+w.slice(1)).join(' ');
const clock=time=>{const [h,m]=time.split(':').map(Number);return ((h%12)||12)+':'+String(m).padStart(2,'0')+(h<12?' AM':' PM');};

// ---------- rule interpreter ----------
const RX={
  yes:/^ (?:yes|yeah|yep|yup|sure|ok|okay|correct|right|confirm\w*|approve\w*|go ahead|do it|save it|send it|that right|that correct|sounds good|perfect|हाँ|हां|जी हाँ|जी|ठीक है|सही है|मंज़ूर|मंजूर|भेज दो|হ্যাঁ|ঠিক আছে|ঠিক|অনুমোদন\S*|পাঠাও) /,
  no:/^ (?:no|nope|not that|wrong|नहीं|ना|না|ভুল) /,
  cancel:/ (?:cancel|never mind|nevermind|forget it|discard|scrap that|रद्द|छोड़ो|रहने दो|বাতিল|থাক) /,
  enroll:/ (?:new (?:patient|pt)|register|admit|onboard|enrol\w*|add (?:a |another )?(?:new )?patient|(?:नया|नई|नए|नये) (?:मरीज़|मरीज|रोगी|patient)|(?:नवीन|नया) रोगी|নতুন (?:রোগী|পেশেন্ট|patient)) /,
  plan:/ (?:follow ?ups?|check ?ins?|monitor\w*|schedule\w*|every (?:morning|evening|day|night)|daily|each (?:morning|evening|day)|ask (?:about|her|him|them|ques\w*)|questions?|ques|remind\w*|रोज़|रोज|हर (?:सुबह|शाम|दिन)|पूछ\S*|প্রতিদিন|রোজ|জিজ্ঞাস\S*) /,
  setup:/ (?:set ?up|create|make|start|add|prepare|arrange|book|schedule|follow ?up|monitor|ask|remind|change|move|switch|बना\S*|शुरू|রাখো|তৈরি|শুরু|पूछ\S*|জিজ্ঞাস\S*|रखो|रखें) /,
  call:/ (?:call|calls|calling|phone|ring|dial|कॉल|फ़ोन|फोन|ফোন|কল) /,
  draft:/ (?:make|create|write|draft|prepare|dictate|add|new|generate) (?:a |an |the |her |his |their |my )?(?:\S+ )?(?:report|note)|(?:report|note) (?:saying|that says)|(?:रिपोर्ट|नोट) (?:बना|लिख|तैयार)\S*|(?:রিপোর্ট|নোট) (?:তৈরি|লেখ|লিখ)\S*/,
  read:/ (?:read|play|hear|listen|tell me|speak)\b.*(?:report|note|summary)|(?:report|note).* (?:aloud|out loud)|(?:रिपोर्ट|नोट).*(?:सुना|पढ़)\S*|(?:রিপোর্ট|নোট).*(?:শোনা|পড়)\S*/,
  report:/ (?:report|reports|note|notes|summary|briefing|रिपोर्ट|রিপোর্ট|প্রতিবেদন) /,
  patients:/ (?:patients|patient list|roster|everyone|मरीज़ों|मरीजों|রোগীদের) /,
  labs:/ (?:readings?|labs?|measurements?|results?|रीडिंग|রিডিং) /,
  followups:/ (?:follow ?ups?|concerns?|evidence|cases?|alerts?|flags?|फॉलो|चिंता|কেস|উদ্বেগ) /,
  inventory:/ (?:stock|inventory|supplies|strips?|how many|quantity|स्टॉक|भंडार|মজুত|স্টক) /,
  low:/ (?:low|below|reorder|running out|कम|কম) /,
  home:/ (?:home|dashboard|overview|होम|डैशबोर्ड|ড্যাশবোর্ড) /,
  feeling:/ (?:feel|feeling|felt|dizzy|tired|weak|sick|fever|vomit\S*|swelling|breathless|महसूस|लग रहा|चक्कर|बुखार|লাগছে|মাথা ঘুর\S*|জ্বর) /,
  checkin:/ (?:check ?in|answer (?:the |my )?questions|daily questions|चेक इन|चेकइन|চেক ইন) /,
  askDoctor:/ (?:(?:ask|tell|message|inform|let) (?:my |the )?doctor|doctor know|talk to (?:my |the )?doctor|speak to (?:my |the )?doctor|need (?:help|to see)|help from (?:my |the )?doctor|डॉक्टर (?:को|से)|ডাক্তার(?:কে|কে জানাও)) /,
  sharing:/ (?:consent|sharing|permissions?|privacy|सहमति|সম্মতি) /,
  update:/ (?:update|mark|move|record|log|note|acknowledge|review\w*|progress|advance|confirm) /,
  treatment:/ (?:prescribe|(?:double|increase|reduce|lower|raise|change|stop|start|halve) (?:\S+ ){0,3}(?:dose|dosage|insulin|metformin|medicine|medication|tablets?)|stop taking|start taking|खुराक|ডোজ) /,
  pronoun:/ (?:her|his|him|she|he|their|them|they|that patient|this patient|same patient|previous|उनकी|उसकी|उनका|उसका|उन्हें|তার|তাঁর|ওর) /,
  correction:/(?:^| )(?:actually|i meant|i mean|no it|make (?:it|that)|change (?:it|that) to|instead|not \S+ but|मतलब|नहीं बल्कि|আসলে|মানে) /
};
for(const k in RX)RX[k]=R(RX[k]);
// "जी नहीं" ("no, sir") and "yes, no wait" start like a yes but refuse; a refusal word anywhere wins.
const NEGATION=/ (?:no|not|don t|dont|wait|stop|नहीं|मत|না) /;
const NAME_STOP=new Set('mr mrs ms miss shri smt dr है हैं হয় আছে there here she he they who today with and has have is a the an patient new this that it her his their age aged years year old named called name follow ask keep make every for in at on of to'.split(' '));
function nameFrom(raw){
  const text=digitize(raw);
  const patterns=[R(/(?:^|[\s,])(?:named|called|name is|name's|नाम(?: है)?|নাম)\s*:?\s*([\p{L}\p{M}]+(?:\s+(?:[\p{Lu}]|[ऀ-৿])[\p{L}\p{M}]+)?)/u),
    /\b[Nn]ew [Pp]atient(?:\s+is)?[,:]?\s+(?:(?:Mr|Mrs|Ms|Miss|Shri|Smt|Dr)\.?\s+)?([\p{Lu}][\p{L}\p{M}]+(?:\s+[\p{Lu}][\p{L}\p{M}]+)?)/u,
    /\b(?:[Rr]egister|[Aa]dd|[Aa]dmit|[Ee]nrol\w*)\s+(?:(?:Mr|Mrs|Ms|Miss|Shri|Smt|Dr)\.?\s+)?([\p{Lu}][\p{L}\p{M}]+(?:\s+[\p{Lu}][\p{L}\p{M}]+)?)/u];
  for(const rx of patterns){
    const words=text.match(rx)?.[1]?.split(/\s+/).filter(w=>!NAME_STOP.has(w.toLowerCase()));
    if(words?.length)return words.join(' ');
  }
  return null;
}
function ageFrom(s,raw){
  const m=s.match(/ (?:age|aged|उम्र|বয়স)(?: is| है)? (\d{1,3}) /)||s.match(/ (\d{1,3}) (?:years?|yrs?|year old|y o|साल|বছর)/)||(raw&&digitize(raw).match(/\b[\p{Lu}][\p{L}\p{M}]+,\s*(\d{1,3})\b(?!\s*(?:days?|weeks?|months?|am|pm|:))/u));
  const n=m&&Number(m[1]);
  return Number.isInteger(n)&&n<=125?n:null;
}
function conditionFrom(s){
  for(const [canonical,words] of Object.entries(CONDITIONS))
    for(const w of words)if(s.includes(' '+w+' '))return {value:canonical,source:w};
  // "has <word>" with an unrecognized or misheard condition is surfaced, never guessed silently.
  const sov=s.match(/ (sugar|शुगर|সুগার) (?:है|hai|আছে) /);
  if(sov)return {uncertain:{field:'condition',heard:sov[1],guess:'diabetes'}};
  const heard=s.match(/ (?:has|have|with|suffering from|diagnosed with|got|है|আছে) (?:a |an |got )?(\S{4,}) /)?.[1];
  if(!heard||/^(?:been|the|that|this|some|any|no|pain|her|his)$/.test(heard))return null;
  if(['sugar','शुगर','সুগার'].includes(heard))return {uncertain:{field:'condition',heard,guess:'diabetes'}};
  for(const [canonical,words] of Object.entries(CONDITIONS))if(words.some(w=>!w.includes(' ')&&close(heard,w)))return {uncertain:{field:'condition',heard,guess:canonical}};
  return null;
}
function timeFrom(s,awaitingTime){
  const part=R(/ (?:morning|am|a m|सुबह|সকাল\S*) /).test(s)?'am':R(/ (?:evening|night|afternoon|pm|p m|tonight|शाम|रात|সন্ধ্যা\S*|রাত\S*|বিকেল\S*) /).test(s)?'pm':null;
  const m=s.match(/ (\d{1,2})(?::(\d{2}))? ?(am|pm|a m|p m|o clock|oclock|बजे|টায়|টা) /)||s.match(/ (?:at|@|by) (\d{1,2})(?::(\d{2}))? /)||s.match(/ (\d{1,2})(?::(\d{2}))? (?:in the )?(?:morning|evening|night|afternoon) /)||
    s.match(/ (?:सुबह|शाम|रात|সকাল\S*|সন্ধ্যা\S*) (\d{1,2})(?::(\d{2}))? /)||(awaitingTime?s.match(/^ (?:\S+ ){0,3}?(\d{1,2})(?::(\d{2}))? /):null);
  if(!m)return part?{part}:null;
  let hour=Number(m[1]);const minute=Number(m[2]||0);
  const meridiem=/^(?:am|a m)$/.test(m[3]||'')?'am':/^(?:pm|p m)$/.test(m[3]||'')?'pm':part;
  if(hour>23||minute>59)return null;
  if(meridiem==='pm'&&hour<12)hour+=12;
  if(meridiem==='am'&&hour===12)hour=0;
  if(!meridiem&&hour>=1&&hour<=11)return {hour,minute,part:null};
  return {time:String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0'),part:meridiem};
}
function daysFrom(s){
  const m=s.match(/ (\d{1,3}) (days?|weeks?|months?|दिन|हफ़्ते|हफ्ते|सप्ताह|महीने|দিন|সপ্তাহ|মাস) /);
  if(m)return Number(m[1])*(/^(?:week|हफ|सप्ताह|সপ্তাহ)/.test(m[2])?7:R(/^(?:month|महीने|মাস)/).test(m[2])?30:1);
  if(/ (?:a|one|1) month | (?:एक )?महीने | (?:এক )?মাস /.test(s))return 30;
  if(/ (?:a|one|1) week | (?:एक )?हफ़्ते /.test(s))return 7;
  if(/ (?:a )?fortnight /.test(s))return 14;
  return null;
}
function languageFrom(s){
  if(/ (?:in|into) hindi | hindi mein |हिंदी में|हिन्दी में|হিন্দিতে/.test(s))return 'hi';
  if(/ (?:in|into) (?:bengali|bangla) | bangla mein |बंगाली में|বাংলায়/.test(s))return 'bn';
  if(/ (?:in|into) english | english mein |अंग्रेज़ी में|अंग्रेजी में|ইংরেজিতে/.test(s))return 'en';
  return null;
}
function rosterMatch(s,roster){
  const exact=[],fuzzy=[];
  for(const p of roster){
    const full=p.name.toLowerCase(),names=[full,...(ALIASES[full]||[])];
    if(names.some(n=>s.includes(' '+n+' '))){exact.push(p.id);continue;}
    const parts=names.flatMap(n=>n.split(' ')).filter(w=>w.length>=3);
    if(parts.some(w=>s.includes(' '+w+' '))){exact.push(p.id);continue;}
    const heard=s.trim().split(' ').find(t=>t.length>=4&&!NAME_STOP.has(t)&&parts.some(w=>w.length>=4&&close(t,w)&&lev(t,w)<=2));
    if(heard)fuzzy.push({id:p.id,heard});
  }
  // A full-name hit wins over a shared first name.
  const full=exact.filter(id=>{const n=roster.find(p=>p.id===id).name.toLowerCase();return [n,...(ALIASES[n]||[])].some(x=>s.includes(' '+x+' '));});
  // "Sunita Devi" also contains the shorter name "Sunita": keep only the longest matched names.
  const label=id=>roster.find(p=>p.id===id).name.toLowerCase();
  const longest=full.filter(id=>!full.some(o=>o!==id&&label(o).length>label(id).length&&label(o).includes(label(id))));
  return {exact:longest.length===1?longest:exact,fuzzy};
}
function noteTextFrom(raw){
  const parts=raw.split(/(?<=[.!?।])\s+|\s+(?:saying|that says|stating|:)\s+|,\s*(?=(?:she|he|they|patient)\b)/i);
  const i=parts.findIndex(p=>/report|note|रिपोर्ट|রিপোর্ট/i.test(p));
  return i>=0?parts.slice(i+1).join(' ').trim():'';
}
function messageFrom(raw){
  const m=raw.match(/(?:tell|ask|message|inform|let)\s+(?:my |the )?doctor(?:\s+know)?\s*(?:that|about|:|,)?\s*(.+)/i)||raw.match(/(?:डॉक्टर (?:को|से)(?: बताओ| कहो| बोलो)?(?: कि)?)\s*(.+)/)||raw.match(/(?:ডাক্তারকে(?: বলো| জানাও)?)\s*(.+)/);
  const message=(m?.[1]||'').trim();
  // "I want to talk to my doctor" names no message yet; ask for it.
  return message.split(/\s+/).length<=4&&R(/^(?:talk|speak|to talk|बात|কথা)/i).test(message)?'':message;
}
function readingFrom(s){
  const m=s.match(/ (?:sugar|glucose|शुगर|সুগার|reading|रीडिंग|রিডিং)\D{0,25}?(\d{2,3}(?:\.\d)?) ?(mg\/dl|mg dl|mmol\/l|mmol l|mmol)? /)||s.match(/ (\d{2,3}(?:\.\d)?) ?(mg\/dl|mg dl|mmol\/l|mmol l|mmol)? (?:sugar|glucose)/);
  if(!m)return null;
  return {value:Number(m[1]),unit:m[2]?(m[2].startsWith('mg')?'mg/dL':'mmol/L'):null};
}

export function interpret(text,ctx){
  const raw=String(text).trim(),s=flat(raw),task=ctx.task,awaiting=task?.awaiting;
  const out={transcript:raw,intents:[],fields:{},sources:{},uncertain:[],yes:RX.yes.test(s)&&!NEGATION.test(s),no:RX.no.test(s)||(RX.yes.test(s)&&NEGATION.test(s)),cancel:RX.cancel.test(s),correction:RX.correction.test(s)};
  const set=(field,value,source)=>{if(value==null||value==='')return;out.fields[field]=value;out.sources[field]=source??raw;};
  const on=key=>RX[key].test(s);
  // Bare answers continue the pending question instead of starting a new task.
  if(awaiting==='name'&&!out.yes&&!out.no){
    const stripped=digitize(raw).replace(/^(?:(?:her|his|their|the patient'?s?|patient'?s?)\s+)?(?:name\s+is|name's|it's|it is|this is|नाम(?: है)?|ওর নাম|নাম)\s*/i,'').split(/[,.;।]|\d/)[0].replace(/[^\p{L}\p{M}\s]/gu,'').split(/\s+/).filter(w=>w&&!NAME_STOP.has(w.toLowerCase())).join(' ');
    if(stripped&&stripped.split(/\s+/).length<=3)set('name',title(stripped));
  }
  if(awaiting==='age'||awaiting==='name'){const n=s.match(/ (\d{1,3}) /);if(n&&Number(n[1])<=125)set('age',Number(n[1]));}
  if(awaiting==='value'){const n=s.match(/ (\d{2,3}(?:\.\d)?) /);if(n)set('value',Number(n[1]));if(/ mmol/.test(s))set('unit','mmol/L');else if(/ mg/.test(s))set('unit','mg/dL');}
  if(awaiting==='days'){const n=daysFrom(s)??Number(s.match(/ (\d{1,3}) /)?.[1]);if(n)set('days',n);}
  if(awaiting==='noteText'&&!out.yes&&!out.no)set('noteText',raw);
  if(awaiting==='message'&&!out.yes&&!out.no)set('message',raw);
  // Spoken edits to a report being read back: "add that ..." appends, "change it to ..." replaces.
  if(task?.kind==='note'&&['confirm','edit'].includes(awaiting)&&!out.yes&&!out.no){
    const add=raw.match(/^\s*(?:add|also)\s+(?:that\s+)?(.+)/i),change=raw.match(/^\s*(?:change|replace)\s+(?:it|the report|that)\s+(?:to|with)\s+(.+)/i);
    if(add)set('appendNote',add[1]);else if(change)set('noteText',change[1]);
  }
  if(awaiting==='caseNote'&&!out.yes&&!out.no)set('caseNote',raw);
  if(awaiting==='condition'&&!out.yes&&!out.no){const c=conditionFrom(s);if(c?.value)set('condition',c.value,c.source);else if(c?.uncertain)out.uncertain.push(c.uncertain);else set('condition',raw.replace(/[.!?।]+$/,'').slice(0,120));}
  if(awaiting==='unit'){if(/ mmol/.test(s))set('unit','mmol/L');else if(/ mg/.test(s))set('unit','mg/dL');}
  if(awaiting==='meridiem'){if(/ (?:morning|am|a m|सुबह|সকাল\S*) /.test(s))set('meridiem','am');else if(/ (?:evening|night|pm|p m|afternoon|शाम|रात|সন্ধ্যা\S*|রাত\S*) /.test(s))set('meridiem','pm');}
  // Content tasks: everything is captured verbatim once their text is pending.
  if(['noteText','message','caseNote'].includes(awaiting)&&out.fields[awaiting])return out;
  if(on('treatment'))out.intents.push('treatment');
  if(ctx.role==='doctor'){
    if(on('enroll'))out.intents.push('enroll');
    // Plain mentions ("today's check-ins") are views; a plan needs a setup verb or schedule details.
    if(on('plan')&&!on('draft')&&(on('setup')||on('enroll')||task?.kind==='plan'||task?.kind==='enroll'||/ (?:every|each|daily|रोज|हर|প্রতিদিন) /.test(s)))out.intents.push('plan');
    if(on('call'))out.intents.push('call');
    if(on('draft'))out.intents.push('note');
    else if(on('read'))out.intents.push('read');
    else if(on('report'))out.intents.push('report');
    if(!out.intents.length){if(on('labs'))out.intents.push('labs');else if(on('followups'))out.intents.push('followups');else if(on('patients'))out.intents.push('patients');else if(on('home'))out.intents.push('home');}
  }else if(ctx.role==='patient'){
    const reading=readingFrom(s);
    if(reading&&!on('report')){out.intents.push('reading');set('value',reading.value);if(reading.unit)set('unit',reading.unit);}
    else if(on('askDoctor')){out.intents.push('askDoctor');set('message',messageFrom(raw));}
    else if(on('read')||on('report'))out.intents.push('read');
    else if(on('feeling')){out.intents.push('askDoctor');set('message',raw);}
    else if(on('checkin'))out.intents.push('checkin');
    else if(on('labs'))out.intents.push('labs');
    else if(on('sharing'))out.intents.push('sharing');
    else if(on('followups'))out.intents.push('followups');
    else if(on('home'))out.intents.push('home');
  }else{
    if(on('followups')&&on('update'))out.intents.push('caseUpdate');
    else if(on('inventory'))out.intents.push(on('low')?'lowStock':'inventory');
    else if(on('read'))out.intents.push('read');
    else if(on('report'))out.intents.push('report');
    else if(on('followups'))out.intents.push('cases');
    else if(on('home'))out.intents.push('home');
    if(out.intents[0]==='caseUpdate'){const note=raw.split(/[:,.]\s+|\s+(?:saying|note|with note)\s+/i).slice(1).join(', ').trim();if(note)set('caseNote',note);}
  }
  // Slots shared by doctor tasks.
  if(ctx.role==='doctor'){
    const name=nameFrom(raw);if(name)set('name',title(name));
    const age=ageFrom(s,raw);if(age!=null)set('age',age);
    const cond=conditionFrom(s);if(cond?.value)set('condition',cond.value,cond.source);else if(cond?.uncertain)out.uncertain.push(cond.uncertain);
    const time=timeFrom(s,awaiting==='time');
    if(time?.time){set('time',time.time);if(time.part)set('part',time.part);}
    else if(time?.hour){set('hour',time.hour);}
    else if(time?.part)set('part',time.part);
    const days=daysFrom(s);if(days)set('days',days);
    const language=languageFrom(s);if(language)set('language',language);
    const topics=Object.keys(TOPIC_RX).filter(t=>TOPIC_RX[t].test(s));
    const removing=/ (?:don't|dont|do not|no more|remove|drop|stop asking|skip) /.test(s);
    if(topics.length&&(removing?true:on('plan')||/ (?:too|also|add|as well|भी|ও) /.test(s)||task?.kind==='plan'||task?.kind==='enroll'))set(removing?'removeTopics':'topics',topics);
    if(out.intents.includes('note'))set('noteText',noteTextFrom(raw));
  }
  if(ctx.role==='doctor'){
    const match=rosterMatch(s,ctx.roster);
    if(match.exact.length)out.patientIds=match.exact;
    else if(match.fuzzy.length===1&&!(task?.kind==='enroll'||out.intents.includes('enroll')))out.uncertain.push({field:'patient',heard:match.fuzzy[0].heard,guess:match.fuzzy[0].id});
    out.pronoun=RX.pronoun.test(s);
  }
  return out;
}

// ---------- optional model interpretation (only when rules found nothing) ----------
const INTENTS={doctor:['enroll','plan','call','note','read','report','labs','followups','patients','home','treatment'],patient:['reading','askDoctor','read','checkin','labs','sharing','followups','home','treatment'],pharma:['inventory','lowStock','cases','caseUpdate','home']};
const MODEL_INSTRUCTION=`You turn one transcribed utterance from a synthetic healthcare workspace into structured fields. The transcript may be informal, mis-transcribed, mixed English/Hindi/Bengali. Return only intents available for the role. Copy every extracted value's exact source words from the transcript into "sources" (field + words). Never invent names, ages, diagnoses, measurements, medications or times that are not spoken. If a word looks misheard (e.g. "daites"), put it in "uncertain" with your best guess instead of a field. Nothing is executed from your output; the server validates it.`;
function modelSchema(role){
  const S={type:'STRING'},I={type:'INTEGER'};
  return {type:'OBJECT',properties:{intents:{type:'ARRAY',items:{type:'STRING',enum:INTENTS[role]}},answer:{type:'STRING',enum:['yes','no','cancel','none']},
    patientName:S,name:S,age:I,condition:S,hour:I,minute:I,part:{type:'STRING',enum:['am','pm','none']},days:I,
    topics:{type:'ARRAY',items:{type:'STRING',enum:Object.keys(TOPICS)}},language:{type:'STRING',enum:['en','hi','bn','none']},noteText:S,message:S,value:{type:'NUMBER'},unit:S,
    sources:{type:'ARRAY',items:{type:'OBJECT',properties:{field:S,words:S},required:['field','words']}},
    uncertain:{type:'ARRAY',items:{type:'OBJECT',properties:{field:S,heard:S,guess:S},required:['field','heard','guess']}}},required:['intents','answer','sources','uncertain']};
}
// Accept a model value only when its quoted source words really occur in the transcript.
export function mergeModel(out,model,ctx){
  if(!model||typeof model!=='object')return out;
  const s=flat(out.transcript),said=words=>typeof words==='string'&&words.trim().length>0&&s.includes(' '+flat(words).trim()+' ');
  const source=field=>(Array.isArray(model.sources)?model.sources:[]).find(x=>x?.field===field)?.words;
  out.intents=[...new Set([...out.intents,...(Array.isArray(model.intents)?model.intents:[]).filter(i=>INTENTS[ctx.role].includes(i))])];
  if(model.answer==='yes')out.yes=true;if(model.answer==='no')out.no=true;if(model.answer==='cancel')out.cancel=true;
  // For a new person the model may label the spoken name as patientName.
  if(!model.name&&typeof model.patientName==='string'&&out.intents.includes('enroll'))model={...model,name:model.patientName,patientName:'',sources:(model.sources||[]).map(x=>x?.field==='patientName'?{...x,field:'name'}:x)};
  for(const field of ['name','condition','noteText','message']){
    const value=model[field];if(typeof value!=='string'||!value.trim()||out.fields[field])continue;
    // The value itself must occur in the transcript; quoted source words alone prove nothing.
    if(said(value))(out.fields[field]=field==='name'?title(value):value.trim().slice(0,field==='name'?100:4000),out.sources[field]=value);
    else out.uncertain.push({field,heard:String(source(field)||value).slice(0,60),guess:value.slice(0,120)});
  }
  for(const field of ['age','days','value']){const v=model[field];if(Number.isFinite(v)&&v>0&&out.fields[field]==null&&said(String(v)))(out.fields[field]=v,out.sources[field]=String(v));}
  if(Number.isInteger(model.hour)&&out.fields.time==null&&said(String(model.hour))){
    let h=model.hour;const p=model.part==='none'?null:model.part;if(p==='pm'&&h<12)h+=12;if(p==='am'&&h===12)h=0;
    if(h<=23){if(p||h>=12||h===0)out.fields.time=String(h).padStart(2,'0')+':'+String(model.minute||0).padStart(2,'0');else out.fields.hour=h;}
  }
  if(Array.isArray(model.topics)&&!out.fields.topics){const t=model.topics.filter(x=>TOPICS[x]);if(t.length)out.fields.topics=t;}
  if(LANGS.includes(model.language)&&!out.fields.language&&said(source('language')))out.fields.language=model.language;
  if(typeof model.patientName==='string'&&model.patientName&&!out.patientIds){
    const m=rosterMatch(flat(model.patientName),ctx.roster);
    if(m.exact.length===1&&said(model.patientName))out.patientIds=m.exact;
    else if(m.exact.length===1)out.uncertain.push({field:'patient',heard:model.patientName.slice(0,60),guess:m.exact[0]});
  }
  if(Array.isArray(model.uncertain))for(const u of model.uncertain.slice(0,3))if(typeof u?.heard==='string'&&typeof u?.guess==='string'&&['condition','name'].includes(u.field))out.uncertain.push({field:u.field,heard:u.heard.slice(0,60),guess:u.guess.slice(0,120)});
  return out;
}
async function askModel(env,text,ctx,signal){
  const payload=JSON.stringify({role:ctx.role,roster:ctx.roster.map(p=>p.name),pendingTask:ctx.task?{kind:ctx.task.kind,awaiting:ctx.task.awaiting}:null,utterance:text});
  const result=await generateGemini(env,env.GEMINI_TASK_MODEL||'gemini-3.5-flash-lite',{
    systemInstruction:{parts:[{text:MODEL_INSTRUCTION}]},contents:[{role:'user',parts:[{text:payload}]}],
    generationConfig:{temperature:0,maxOutputTokens:1024,responseMimeType:'application/json',responseSchema:modelSchema(ctx.role)}
  },signal);
  const raw=result.candidates?.[0]?.content?.parts?.filter(p=>typeof p.text==='string'&&!p.thought).map(p=>p.text).join('');
  try{return JSON.parse(raw);}catch{return null;}
}

export function context(state,session,selectedPatientId){
  const view=project(state,session),memory=state.assistant?.[session.userId]||{};
  return {role:session.role,roster:view.patients.map(({id,name})=>({id,name})),view,task:memory.task||null,
    lastPatientId:view.patients.some(p=>p.id===selectedPatientId)?selectedPatientId:memory.lastPatientId||null};
}
// Rules first; the model is consulted only for utterances the rules could not place, to save provider calls.
export async function understand(text,ctx,{env,signal,model}={}){
  const out=interpret(text,ctx);
  const progressed=out.intents.length||out.yes||out.no||out.cancel||Object.keys(out.fields).length||out.uncertain.length||out.patientIds;
  out.interpreter='rules';
  if(progressed||!model)return out;
  try{mergeModel(out,await model(env,text,ctx,signal),ctx);out.interpreter='gemini';}
  catch(e){if(e.name==='AbortError')throw e;out.interpreter='rules';out.providerError=e.status?e.message:'The language model is unavailable.';}
  return out;
}
export const geminiModel=askModel;

// ---------- task state machine ----------
const MAX_LOG=12;
function newTask(kind,lang){return {id:crypto.randomUUID(),kind,fields:{},sources:{},uncertain:[],transcripts:[],language:lang};}
function pendingQuestion(task,ctx,env,live){
  const f=task.fields,lang=task.language,u=task.uncertain[0];
  const named=()=>ctx.view.patients.find(p=>p.id===f.patientId)?.name||f.name||'';
  if(task.kind==='enroll'){
    const heardName=task.uncertain.findIndex(u=>u.field==='name');
    if(!f.name&&heardName>=0){task.uncertain.unshift(...task.uncertain.splice(heardName,1));task.awaiting='confirm:name';return say(lang,'confirmGuess',{heard:task.uncertain[0].heard,guess:task.uncertain[0].guess});}
    if(!f.name&&f.age==null){task.awaiting='name';return say(lang,'askNameAge');}
    if(!f.name){task.awaiting='name';return say(lang,'askName');}
    if(f.age==null){task.awaiting='age';return say(lang,'askAge',{name:f.name});}
  }
  if(u){task.awaiting='confirm:'+u.field;
    if(u.field==='patient')return say(lang,'confirmPatient',{name:ctx.view.patients.find(p=>p.id===u.guess)?.name||u.guess});
    if(u.guess)return say(lang,'confirmGuess',{heard:u.heard,guess:u.guess});
    task.awaiting='condition';return say(lang,'askCondition',{heard:u.heard});}
  if(['plan','note'].includes(task.kind)&&!f.patientId){task.awaiting='patient';return say(lang,'askPatient');}
  if(task.kind==='enroll'&&task.plan||task.kind==='plan'){
    const active=ctx.view.protocols.find(p=>p.patientId===f.patientId&&p.status==='active');
    f.topics??=active?.questions.map(q=>q.topic).filter(t=>TOPICS[t])||CONDITION_TOPICS[f.condition]||null;
    f.days??=active?Math.max(1,Math.round((Date.parse(active.endsAt)-Date.now())/86400000)):null;
    if(f.hour!=null&&!f.time){
      if(f.meridiem||f.part){let h=f.hour;if((f.meridiem||f.part)==='pm'&&h<12)h+=12;f.time=String(h).padStart(2,'0')+':00';delete f.hour;}
      else{task.awaiting='meridiem';return say(lang,'askMeridiem',{hour:f.hour});}
    }
    if(!f.time){
      if(active&&task.kind==='plan')f.time=active.time;
      else{task.awaiting='time';return f.part?say(lang,'askTimeOfDay',{part:label(PART,f.part==='am'?'morning':'evening',lang)}):say(lang,'askTime');}
    }
    if(!f.topics?.length){task.awaiting='topics';return pick(lang,'What should the check-ins ask about, for example sugar, medicines or sleep?','चेक-इन में क्या पूछूँ, जैसे शुगर, दवा या नींद?','চেক-ইনে কী জিজ্ঞাসা করব, যেমন সুগার, ওষুধ বা ঘুম?');}
    if(!f.days){task.awaiting='days';return say(lang,'askDays');}
    if(f.days>90){f.days=null;task.awaiting='days';return pick(lang,'Check-in plans can run up to 90 days. For how many days?','प्लान अधिकतम 90 दिन का हो सकता है। कितने दिन?','পরিকল্পনা সর্বোচ্চ ৯০ দিনের। কত দিন?');}
    f.language??=ctx.view.patients.find(p=>p.id===f.patientId)?.language||task.language;
  }
  if(task.kind==='note'&&!f.noteText){task.awaiting='noteText';return say(lang,'askNote',{name:named()});}
  if(task.kind==='reading'){
    if(f.value==null){task.awaiting='value';return say(lang,'askReading');}
    if(!f.unit){task.awaiting='unit';return say(lang,'askUnit',{value:f.value});}
  }
  if(task.kind==='askDoctor'&&!f.message){task.awaiting='message';return say(lang,'askMessage');}
  if(task.kind==='caseUpdate'&&!f.caseNote){task.awaiting='caseNote';return say(lang,'askCaseNote',{summary:f.caseSummary});}
  // Everything essential is known: read back the consequential change and wait for spoken approval.
  task.awaiting='confirm';
  const plan=()=>({time:clock(f.time),days:f.days,language:label(LANGUAGE_NAMES,f.language,lang),topics:join(f.topics.map(t=>label(TOPICS,t,lang)),lang)});
  if(task.kind==='enroll')return say(lang,'readPatient',{name:f.name,age:f.age,condition:f.condition?say(lang,'withCondition',{condition:f.condition}):''})+(task.plan?say(lang,'readPlan',plan()):'')+say(lang,'approve');
  if(task.kind==='plan')return say(lang,'planFor',{name:named(),...plan()})+say(lang,'approve');
  if(task.kind==='note')return say(lang,'readNote',{name:named(),text:f.noteText});
  if(task.kind==='reading')return say(lang,'readReading',{value:f.value,unit:f.unit});
  if(task.kind==='askDoctor')return say(lang,'readMessage',{text:f.message,report:f.includeReport?say(lang,'withReport'):''});
  if(task.kind==='caseUpdate')return say(lang,'readCase',{summary:f.caseSummary,from:label(STATUS,f.from,lang),to:label(STATUS,f.to,lang),note:f.caseNote});
  return '';
}
export function planInstruction(f){
  return 'Ask about '+f.topics.map(t=>TOPIC_INSTRUCTION[t]).join(' and ')+' daily at '+clock(f.time)+' for '+f.days+' days in '+LANGUAGE_NAMES[f.language][0]+'. Flag concerns for clinician review.';
}
// Runs the approved task through the ordinary engine actions; throws with the engine's message on any refusal.
function run(state,session,task){
  const f=task.fields,source='Spoken: “'+task.transcripts.join(' / ').slice(0,250)+'”';
  if(task.kind==='enroll'){
    const instruction=task.plan?planInstruction(f):undefined;
    if(instruction&&compile(instruction).missing.length)throw problem(400,compile(instruction).missing[0]);
    const next=execute(state,session,{type:'enroll',name:f.name,age:f.age,language:f.language||task.language,condition:f.condition||'',medications:[],instruction,approvePlan:!!instruction});
    return {next,patientId:next.patients[0].id};
  }
  if(task.kind==='plan'){
    const instruction=planInstruction(f);
    let next=execute(state,session,{type:'compile',patientId:f.patientId,instruction});
    const draft=next.protocols[0];
    if(draft.missing.length)throw problem(400,draft.missing[0]);
    next=execute(next,session,{type:'approve',protocolId:draft.id,pendingConsent:true});
    return {next,patientId:f.patientId};
  }
  if(task.kind==='note')return {next:execute(state,session,{type:'saveClinicianNote',patientId:f.patientId,sourceText:task.transcripts.join('\n'),text:f.noteText,reviewed:true}),patientId:f.patientId};
  if(task.kind==='reading')return {next:execute(state,session,{type:'reading',patientId:session.patientId,value:f.value,unit:f.unit,source,measuredAt:new Date().toISOString()}),patientId:session.patientId};
  if(task.kind==='askDoctor')return {next:execute(state,session,{type:'discussionRequest',patientId:session.patientId,topic:f.message.slice(0,280),includeReport:!!f.includeReport}),patientId:session.patientId};
  if(task.kind==='caseUpdate')return {next:execute(state,session,{type:'transition',concernId:f.concernId,status:f.to,note:f.caseNote.slice(0,600)})};
  throw problem(400,'Unsupported task.');
}
function doneReply(task,next,lang,session){
  const f=task.fields;
  if(task.kind==='enroll'||task.kind==='plan'){
    const patient=next.patients.find(p=>task.kind==='enroll'?p.name===f.name:p.id===f.patientId);
    const plan=next.protocols.find(p=>p.patientId===patient?.id&&(p.status==='active'||p.clinicianApproval));
    let text=task.kind==='enroll'?say(lang,'enrolled',{name:f.name}):'';
    if(plan)text+=say(lang,plan.status==='active'?'planActive':'planWaiting',{time:clock(f.time),days:f.days,name:patient.name});
    return text.trim();
  }
  if(task.kind==='note')return say(lang,'noteSaved',{name:next.patients.find(p=>p.id===f.patientId)?.name});
  if(task.kind==='reading')return say(lang,'readingSaved',{value:f.value,unit:f.unit});
  if(task.kind==='askDoctor')return say(lang,'messageSent');
  if(task.kind==='caseUpdate')return say(lang,'caseSaved',{to:label(STATUS,f.to,lang)});
  return '';
}
function navigation(out,ctx,lang,session){
  const view=ctx.view,intent=out.intents[0],pid=ctx.patientId;
  const patient=view.patients.find(p=>p.id===pid);
  switch(intent){
    case 'report':case 'read':{
      // "Weekly report" is the generated summary; otherwise a patient hears the doctor's reviewed report.
      const weekly=R(/ (?:weekly|week|साप्ताहिक|सप्ताह|সাপ্তাহিক) /).test(flat(out.transcript));
      if(ctx.role==='patient'&&(weekly||!view.clinicianNotes?.length))return {navigate:{type:'read',patientId:view.patients[0]?.id},reply:''};
      if(ctx.role==='patient'){
        const note=view.clinicianNotes?.[0];
        const reply=note?say(lang,'doctorNote',{date:new Date(note.at).toLocaleDateString('en-IN',{day:'numeric',month:'long'}),text:note.text}):say(lang,'noDoctorNote')+' '+(view.reports[0]?.text||'');
        return {navigate:{type:'doctorReport',patientId:view.patients[0]?.id},reply};
      }
      if(ctx.role==='pharma')return {navigate:{type:intent},reply:''};
      if(!pid&&!R(/ (?:all|portfolio|overall|everyone|briefing|सभी|सब|সব) /).test(flat(out.transcript)))return null;
      return {navigate:{type:intent,patientId:pid},reply:''};
    }
    case 'labs':{
      const id=ctx.role==='patient'?view.patients[0]?.id:pid;if(!id)return null;
      const rows=view.measurements.filter(m=>m.patientId===id).slice(0,3),name=view.patients.find(p=>p.id===id)?.name;
      return {navigate:{type:'labs',patientId:id},reply:rows.length?say(lang,'readings',{name,list:rows.map(m=>m.name+' '+m.value+' '+m.unit).join('; ')}):say(lang,'noReadings',{name})};
    }
    case 'inventory':case 'lowStock':{
      const s=flat(out.transcript),items=view.inventory.filter(i=>intent==='lowStock'?i.quantity<=i.reorderPoint:true);
      const asked=items.filter(i=>i.name.toLowerCase().split(/\s+/).some(w=>w.length>3&&s.includes(' '+w+' ')));
      const shown=(asked.length?asked:items).slice(0,3);
      return {navigate:{type:intent},reply:shown.map(i=>say(lang,'stockCount',{name:i.name,quantity:i.quantity,unit:i.unit,low:i.quantity<=i.reorderPoint?say(lang,'belowReorder'):''})).join(' ')||pick(lang,'No items are at or below their reorder point.','कोई सामान पुनः ऑर्डर सीमा पर नहीं है।','কোনো জিনিস পুনরায় অর্ডারের সীমায় নেই।')};
    }
    case 'checkin':{
      const active=view.protocols.some(p=>p.status==='active');
      return active?{navigate:{type:'checkin',patientId:view.patients[0]?.id},reply:say(lang,'checkin')}:{navigate:{type:'home'},reply:say(lang,'noCheckin')};
    }
    case 'patients':case 'followups':case 'cases':case 'home':case 'sharing':
      return {navigate:{type:intent,patientId:intent==='followups'?pid:undefined},reply:''};
  }
  return null;
}
// Pure: given the stored state and an interpretation, return the next state and the response.
const NAV=new Set(['report','read','labs','followups','patients','home','inventory','lowStock','cases','checkin','sharing']);
// Reply in the language actually spoken when the transcript is mostly Devanagari or Bengali script.
function spokenLanguage(text,fallback){
  const letters=[...String(text)].filter(c=>/\p{L}/u.test(c)),count=rx=>letters.filter(c=>rx.test(c)).length;
  if(count(/[ঀ-৿]/)>letters.length/2)return 'bn';
  if(count(/[ऀ-ॿ]/)>letters.length/2)return 'hi';
  // A Latin-script sentence with English function words is English; romanized Hindi or "mg/dL" keeps the selected language.
  if(count(/[a-z]/i)>letters.length/2&&/\b(?:i|my|me|the|to|and|is|of|want|please|show|make|for|with|about|what|her|his|she|he|you)\b/i.test(text))return 'en';
  return fallback;
}
export function respond(state,session,out,{language='en',selectedPatientId,env={},live=false}={}){
  const ctx=context(state,session,selectedPatientId);
  let next=structuredClone(state);
  const memory=((next.assistant??={})[session.userId]??={});
  let task=memory.task?structuredClone(memory.task):null,reply='',status='asking',navigate=null,executed=false;
  const lang=spokenLanguage(out.transcript,LANGS.includes(language)?language:'en');
  if(task)task.language=lang;
  // Resolve the patient this turn refers to: explicit name, then pronoun, pending task or open record.
  let pid=out.patientIds?.length===1?out.patientIds[0]:null;
  const ambiguous=!pid&&out.patientIds?.length>1;
  if(!pid&&!ambiguous&&ctx.role==='doctor')pid=out.pronoun||task?task?.fields.patientId||ctx.lastPatientId:ctx.view.patients.some(p=>p.id===selectedPatientId)?selectedPatientId:null;
  if(ctx.role==='patient')pid=ctx.view.patients[0]?.id;
  ctx.patientId=pid;
  const changes=Object.keys(out.fields).length>0||out.uncertain.length>0;
  const kinds={enroll:'enroll',plan:'plan',note:'note',reading:'reading',askDoctor:'askDoctor',caseUpdate:'caseUpdate'};
  const kind=out.intents.includes('enroll')?'enroll':out.intents.map(i=>kinds[i]).find(Boolean);
  const navOnly=!kind&&out.intents.length&&out.intents.every(i=>NAV.has(i))&&!changes;
  if(ambiguous&&ctx.role==='doctor')reply=say(lang,'askPatient');
  else if(out.cancel&&task){task=null;reply=say(lang,'cancelled');status='cancelled';}
  else if(out.intents.includes('treatment'))reply=say(lang,'clinical');
  else if(task&&task.awaiting==='confirm'&&out.yes&&!changes&&!out.intents.length&&!out.patientIds){
    // Approval executes only a task that was fully read back and not changed in this turn.
    try{
      const result=run(next,session,task);
      result.next.assistant=next.assistant;next=result.next;
      reply=doneReply(task,next,lang,session);status='done';executed=true;
      if(result.patientId)memory.lastPatientId=result.patientId;
      navigate=['enroll','plan','note'].includes(task.kind)?{type:'patient',patientId:result.patientId}:task.kind==='reading'?{type:'labs',patientId:result.patientId}:task.kind==='caseUpdate'?{type:'cases'}:{type:'followups'};
      task=null;
    }catch(e){reply=say(lang,'failed',{error:e.message||'unknown error'});}
  }else if(task&&task.awaiting?.startsWith('confirm:')&&(out.yes||out.no)&&!out.fields.name&&!out.fields.condition&&!out.patientIds){
    const u=task.uncertain.shift();
    task.transcripts.push(out.transcript);
    if(out.yes){if(u.field==='patient')task.fields.patientId=u.guess;else {task.fields[u.field]=u.guess;task.sources[u.field]=u.heard;}}
    else if(u.field==='patient'){task.awaiting='patient';reply=say(lang,'askPatient');}
    else{task.awaiting=u.field;reply=say(lang,u.field==='condition'?'askConditionPlain':'askName');}
  }else if(task&&task.awaiting==='confirm'&&out.no&&!changes&&!out.patientIds){task.awaiting='edit';reply=say(lang,'whatChange');}
  else if(out.yes&&!task&&!out.intents.length)reply=say(lang,'nothing');
  else if(navOnly||(!task&&!kind)){
    // Navigation runs at once and keeps any pending task for later.
    const nav=navigation(out,ctx,lang,session);
    if(nav){reply=nav.reply;navigate=nav.navigate;status='navigated';if(pid)memory.lastPatientId=pid;}
    else if(ctx.role==='doctor'&&out.intents.some(i=>NAV.has(i)))reply=say(lang,'askPatient');
    else if(task)reply='';
    else reply=say(lang,ctx.role==='doctor'?'unknownDoctor':ctx.role==='patient'?'unknownPatient':'unknownPharma')+(out.providerError?' ('+out.providerError+')':'');
  }else{
    // A new task intent replaces a different pending task; otherwise this turn edits the pending one.
    if(kind&&(!task||(task.kind!==kind&&!(task.kind==='enroll'&&kind==='plan'))))task=newTask(kind,lang);
    const f=task.fields;
    task.transcripts.push(out.transcript);
    if(out.intents.includes('plan')||out.fields.time||out.fields.hour!=null||out.fields.days)task.plan=true;
    if(out.intents.includes('call'))task.call=true;
    for(const [k,v] of Object.entries(out.fields)){
      if(k==='topics')f.topics=[...new Set([...(task.awaiting==='topics'||out.correction?[]:f.topics||[]),...v])];
      else if(k==='removeTopics')f.topics=(f.topics||[]).filter(t=>!v.includes(t));
      else if(k==='hour'){f.hour=v;delete f.time;}
      else if(k==='time'){f.time=v;delete f.hour;delete f.meridiem;}
      else if(k==='part'){
        f.part=v;
        if(f.time&&!out.fields.time){const [h,m]=f.time.split(':').map(Number);const h24=v==='pm'&&h<12?h+12:v==='am'&&h>=12?h-12:h;f.time=String(h24).padStart(2,'0')+':'+String(m).padStart(2,'0');}
      }
      else if(k==='appendNote')f.noteText=(f.noteText?f.noteText+' ':'')+v;
      else {f[k]=v;task.sources[k]=out.sources[k];}
    }
    if(task.kind==='note'&&task.awaiting==='edit'&&!out.fields.noteText&&!out.patientIds)f.noteText=out.transcript;
    if(task.kind==='askDoctor'&&R(/report|रिपोर्ट|রিপোর্ট/i).test(out.transcript))f.includeReport=true;
    if(pid&&(task.kind==='plan'||task.kind==='note'))f.patientId=pid;
    task.uncertain=[...task.uncertain.filter(u=>!out.fields[u.field]&&!(u.field==='patient'&&out.patientIds)),...out.uncertain.filter(u=>!(task.kind==='enroll'&&u.field==='patient'))];
    if(task.kind==='caseUpdate'&&!f.concernId){
      const c=ctx.view.concerns.find(c=>NEXT[c.status]);
      if(!c){reply=say(lang,'noCase');task=null;}
      else Object.assign(f,{concernId:c.id,from:c.status,to:NEXT[c.status],caseSummary:c.summary.toLowerCase()});
    }
  }
  if(task&&!reply){
    reply=pendingQuestion(task,ctx,env,live);
    // State the telephone limitation once, the first time a call is requested.
    if(task.call&&!task.callNoted){task.callNoted=true;reply=say(lang,live&&env.AYUVOX_PHONE_ENABLED==='true'?'phoneLimited':'noCall')+' '+reply;}
  }
  if(task&&status==='asking')status=task.awaiting==='confirm'?'confirming':'asking';
  memory.task=task;
  memory.log=[...(memory.log||[]),{at:new Date().toISOString(),transcript:out.transcript,interpreted:{interpreter:out.interpreter,intents:out.intents,fields:out.fields,uncertain:out.uncertain},reply}].slice(-MAX_LOG);
  return {state:next,response:{status,reply,language:lang,transcript:out.transcript,interpreted:{interpreter:out.interpreter,intents:out.intents,fields:out.fields,uncertain:out.uncertain},
    task:task?{kind:task.kind,awaiting:task.awaiting,fields:task.fields}:null,navigate,executed,log:memory.log.slice(-6).map(({transcript,reply})=>({transcript,reply}))}};
}
