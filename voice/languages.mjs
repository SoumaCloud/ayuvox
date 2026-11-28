const languages = {
  en: { name: 'English', tag: 'en-IN' },
  hi: { name: 'Hindi', tag: 'hi-IN' },
  bn: { name: 'Bengali', tag: 'bn-IN' }
};

export function languageCode(value = 'en') {
  const code = String(value).toLowerCase().split(/[-_]/)[0];
  if (!Object.hasOwn(languages, code)) throw new Error('Choose English, Hindi or Bengali.');
  return code;
}
export const languageName = lang => languages[languageCode(lang)].name;
export const locale = lang => languages[languageCode(lang)].tag;

const prompts = {
  glucose: ['What was your blood glucose reading today, including the unit shown on your meter?', 'आज आपके मीटर पर ब्लड शुगर की रीडिंग और उसकी इकाई क्या थी?', 'আজ আপনার মিটারে রক্তে শর্করার মাত্রা কত ছিল? মিটারে দেখানো এককটিও বলুন।'],
  pain: ['How has your pain been since your last check-in?', 'पिछली बातचीत के बाद से आपका दर्द कैसा रहा है?', 'গতবার কথা বলার পর থেকে আপনার ব্যথা কেমন ছিল?'],
  sleep: ['How have you been sleeping?', 'आपकी नींद कैसी रही है?', 'আপনার ঘুম কেমন হচ্ছে?'],
  appetite: ['How has your appetite been?', 'आपकी भूख कैसी रही है?', 'আপনার খিদে কেমন হচ্ছে?'],
  mobility: ['How has it been moving around?', 'आपको चलने-फिरने में कैसा लग रहा है?', 'আপনার চলাফেরা করতে কেমন লাগছে?'],
  adherence: ['How has taking your prescribed medication been?', 'डॉक्टर की लिखी दवा लेने का आपका अनुभव कैसा रहा है?', 'ডাক্তারের দেওয়া ওষুধ খাওয়ার অভিজ্ঞতা কেমন হয়েছে?'],
  affordability: ['Have you had difficulty getting or paying for your medication?', 'क्या आपको अपनी दवा पाने या उसकी कीमत चुकाने में कोई दिक्कत हुई है?', 'আপনার ওষুধ পেতে বা তার দাম দিতে কি কোনো অসুবিধা হয়েছে?'],
  safety: ['Have you noticed anything you would like your care team to review after taking your medication?', 'अपनी दवा लेने के बाद क्या आपने ऐसा कुछ देखा है जिस पर आप अपनी देखभाल टीम का ध्यान दिलाना चाहेंगे?', 'ওষুধ খাওয়ার পর এমন কিছু কি লক্ষ করেছেন যা আপনার চিকিৎসা দলকে জানাতে চান?'],
  recovery: ['How has your recovery been since your last check-in?', 'पिछली बातचीत के बाद से आपकी सेहत में सुधार कैसा रहा है?', 'গতবার কথা বলার পর থেকে আপনার সেরে ওঠা কেমন চলছে?']
};

export function questionFor(topic, language) {
  if (!Object.hasOwn(prompts, topic)) return null;
  return prompts[topic][['en','hi','bn'].indexOf(languageCode(language))];
}
