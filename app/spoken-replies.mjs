// Only UI preferences are stored here. Reports use the active role's projected workspace.
const locales = ['en', 'hi', 'bn'];
const codeOf = value => String(value || '').toLowerCase().split(/[-_]/)[0];
const pick = (values, lang) => values[Math.max(0, locales.indexOf(codeOf(lang)))];
const key = (scope, name) => 'ayuvox-talk:' + (scope || 'default') + ':' + name;
function read(scope, name) {
  try { return globalThis.localStorage?.getItem(key(scope, name)); } catch { return null; }
}
function save(scope, name, value) {
  try { globalThis.localStorage?.setItem(key(scope, name), value); } catch { /* Private browsing */ }
}
export function preferredTalkLanguage(fallback = 'en', scope = 'default') {
  const saved = read(scope, 'language');
  return locales.includes(saved) ? saved : locales.includes(codeOf(fallback)) ? codeOf(fallback) : 'en';
}
export function setTalkLanguage(lang, scope = 'default') {
  if (locales.includes(codeOf(lang))) save(scope, 'language', codeOf(lang));
}
export const spokenFeedbackEnabled = (scope = 'default') => read(scope, 'feedback') !== 'off';
export const setSpokenFeedback = (enabled, scope = 'default') => save(scope, 'feedback', enabled ? 'on' : 'off');

const replies = {
  home: ['Your home screen is open.', 'आपकी होम स्क्रीन खुल गई है।', 'আপনার হোম স্ক্রিন খুলেছে।'],
  patients: ['Your patient list is open.', 'आपके मरीज़ों की सूची खुल गई है।', 'আপনার রোগীদের তালিকা খুলেছে।'],
  patient: ['The patient record is open.', 'मरीज़ का रिकॉर्ड खुल गया है।', 'রোগীর নথি খুলেছে।'],
  enroll: ['Patient registration is open.', 'मरीज़ के पंजीकरण का पन्ना खुल गया है।', 'রোগী নিবন্ধনের পাতা খুলেছে।'],
  checkin: ['The check-in screen is open.', 'चेक-इन का पन्ना खुल गया है।', 'চেক-ইনের পাতা খুলেছে।'],
  followups: ['Your follow-ups are open.', 'फ़ॉलो-अप की सूची खुल गई है।', 'ফলো-আপের তালিকা খুলেছে।'],
  report: ['The weekly report is open.', 'साप्ताहिक रिपोर्ट खुल गई है।', 'সাপ্তাহিক রিপোর্ট খুলেছে।'],
  reports: ['Your weekly reports are open.', 'साप्ताहिक रिपोर्टों की सूची खुल गई है।', 'সাপ্তাহিক রিপোর্টের তালিকা খুলেছে।'],
  plans: ['The care plan view is open.', 'देखभाल योजना का पन्ना खुल गया है।', 'যত্নের পরিকল্পনার পাতা খুলেছে।'],
  plan: ['Review your care plan instruction.', 'अपनी देखभाल योजना का निर्देश जाँचें।', 'যত্নের পরিকল্পনার নির্দেশটি যাচাই করুন।'],
  command: ['Review your instruction before continuing.', 'आगे बढ़ने से पहले अपना निर्देश जाँचें।', 'এগোনোর আগে আপনার নির্দেশটি যাচাই করুন।'],
  sharing: ['Your sharing settings are open.', 'जानकारी साझा करने की सेटिंग खुल गई है।', 'তথ্য ভাগ করার সেটিংস খুলেছে।'],
  cases: ['Your assigned cases are open.', 'आपको सौंपे गए मामलों की सूची खुल गई है।', 'আপনাকে দেওয়া কেসের তালিকা খুলেছে।'],
  inventory: ['The medicine inventory is open.', 'दवाओं के स्टॉक की सूची खुल गई है।', 'ওষুধের মজুতের তালিকা খুলেছে।'],
  lowStock: ['The low-stock list is open.', 'कम स्टॉक वाली दवाओं की सूची खुल गई है।', 'যেসব ওষুধের মজুত কম, তাদের তালিকা খুলেছে।'],
  labs: ['The measurements screen is open.', 'जाँच के नतीजों का पन्ना खुल गया है।', 'পরিমাপের ফলাফলের পাতা খুলেছে।'],
  account: ['Your account settings are open.', 'आपके खाते की सेटिंग खुल गई है।', 'আপনার অ্যাকাউন্টের সেটিংস খুলেছে।'],
  help: ['The guide is open.', 'सहायता गाइड खुल गई है।', 'সহায়িকা খুলেছে।']
};
export function navigationReply(type, lang, patientName = '') {
  if (type === 'patient' && patientName) {
    return pick([patientName + '’s record is open.', patientName + ' का रिकॉर्ड खुल गया है।', patientName + ' — রোগীর নথি খুলেছে।'], lang);
  }
  return replies[type] ? pick(replies[type], lang) : '';
}

export const talkExamples = {
  doctor: {
    en:['New patient','Show my patients','Open weekly report'],
    hi:['नया मरीज़ जोड़ें','मरीज़ों की सूची दिखाएं','साप्ताहिक रिपोर्ट सुनाएं'],
    bn:['নতুন রোগী যোগ করুন','রোগীর তালিকা দেখান','সাপ্তাহিক রিপোর্ট পড়ে শোনান']
  },
  patient: {
    en:['Start my check-in','Show my follow-ups','Open sharing preferences'],
    hi:['मेरा चेक-इन शुरू करें','मेरे फ़ॉलो-अप दिखाएं','मेरी सहमति दिखाएं'],
    bn:['আমার চেক-ইন শুরু করুন','আমার ফলো-আপ দেখান','আমার সম্মতি দেখান']
  },
  pharma: {
    en:['Show assigned cases','Show low stock','Read my briefing'],
    hi:['मेरे मामले दिखाएं','कम स्टॉक दिखाएं','रिपोर्ट सुनाओ'],
    bn:['আমার কেস দেখান','কম মজুত দেখান','রিপোর্ট পড়ে শোনান']
  }
};
export function talkHelp(role, lang) {
  const examples = talkExamples[role]?.[codeOf(lang)] || talkExamples[role]?.en || [];
  return pick(['Try saying', 'आप कह सकते हैं', 'আপনি বলতে পারেন'], lang) + ' “' + examples.join('”, “') + (codeOf(lang)==='en'?'”.':'”।');
}

const validCount = n => Number.isSafeInteger(n) && n>=0;
const missing = lang => pick(['This report is unavailable.', 'यह रिपोर्ट उपलब्ध नहीं है।', 'এই রিপোর্টটি পাওয়া যাচ্ছে না।'],lang);

export function reportSpeech(view, report, language = 'en', patientId) {
  const lang = codeOf(language);
  if (!view || !report) return missing(lang);
  const id = patientId || report.patientId;
  const patient = id && view.patients?.find(p=>p.id===id);
  const source = id ? view.reports?.find(r=>r.patientId===id) : view.briefing;
  if (!source || (id && (!patient || report.patientId!==id || view.role==='pharma'))) return missing(lang);
  if (lang !== 'hi' && lang !== 'bn') return source.text || missing(lang);
  if (id) {
    const {completed:n, previousCompleted:prior, openConcerns:open} = source;
    if (![n, prior, open].every(validCount)) return missing(lang);
    const introduction = lang==='hi'
      ? patient.name+' की साप्ताहिक रिपोर्ट। पिछले सात दिनों में '+n+' चेक-इन पूरे हुए। इससे पिछले सप्ताह में '+prior+' चेक-इन हुए थे। '+open+' चिंताओं पर अभी फ़ॉलो-अप बाकी है।'
      : patient.name+' — সাপ্তাহিক রিপোর্ট। গত সাত দিনে '+n+'টি চেক-ইন হয়েছে। তার আগের সপ্তাহে '+prior+'টি চেক-ইন হয়েছিল। '+open+'টি উদ্বেগের বিষয়ে ফলো-আপ বাকি আছে।';
    const evidence = new Set(source.measurementIds || []);
    const measurements = (view.measurements || []).filter(m=>m.patientId===id && evidence.has(m.id));
    const readings = measurements.map(m=>{
      const label = /^blood glucose$/i.test(m.name) ? (lang==='hi'?'रक्त शर्करा':'রক্তের শর্করা') : m.name;
      const verification = m.verification==='clinician-reviewed'
        ? (lang==='hi'?'चिकित्सक द्वारा समीक्षित':'চিকিৎসক পর্যালোচনা করেছেন')
        : m.verification==='patient-reported' ? (lang==='hi'?'मरीज़ द्वारा बताया गया':'রোগীর দেওয়া তথ্য') : '';
      return label+' '+m.value+' '+m.unit+(verification?' ('+verification+')':'')+'।';
    });
    return [introduction,...readings].join(' ');
  }
  if (!Array.isArray(view.concerns)) return missing(lang);
  const open = view.concerns.filter(c=>c.status!=='resolved');
  if (view.role==='pharma') return lang==='hi' ? 'साझा किए गए '+open.length+' सहायता मामलों पर फ़ॉलो-अप बाकी है।' : 'ভাগ করা '+open.length+'টি সহায়তার কেসে ফলো-আপ বাকি আছে।';
  if (!Array.isArray(view.reports) || !Array.isArray(view.patients) || view.reports.some(r=>!validCount(r.completed))) return missing(lang);
  const visits = view.reports.reduce((sum,r)=>sum+r.completed,0);
  const access = open.filter(c=>c.kind==='affordability').length;
  return lang==='hi'
    ? 'आपके '+view.patients.length+' मरीज़ों के लिए पिछले सात दिनों में '+visits+' चेक-इन दर्ज हुए। '+open.length+' चिंताओं पर फ़ॉलो-अप बाकी है। इनमें से '+access+' दवा मिलने या उसकी कीमत से जुड़ी हैं।'
    : 'আপনার '+view.patients.length+' জন রোগীর জন্য গত সাত দিনে '+visits+'টি চেক-ইন নথিভুক্ত হয়েছে। '+open.length+'টি উদ্বেগের বিষয়ে ফলো-আপ বাকি আছে। এর মধ্যে '+access+'টি ওষুধ পাওয়া বা তার খরচ নিয়ে।';
}

export const continuousTalkEnabled=(scope='default')=>read(scope,'continuous')!=='off';
export const setContinuousTalk=(enabled,scope='default')=>save(scope,'continuous',enabled?'on':'off');
