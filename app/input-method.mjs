// Wispr Flow inserts text through the system's focused field or Flow keyboard.
// The app only sees text. It never starts a dictation session on the user's device.
export const flowGuide='https://docs.wisprflow.ai/articles/6409258247-starting-your-first-dictation';
const phrases={
  en:{
    hint:'Use your Wispr Flow shortcut to dictate into this field. Then review the text and continue.',
    focus:'Dictate with Wispr Flow',answer:'Your answer',command:'Your command',submit:'Continue',verify:'Review your answer, then continue.',
    consent:'I agree to save my reviewed answers in this synthetic patient record.',guide:'Set up Wispr Flow',
    language:'Reply language',output:'Spoken replies',examples:'Hear examples',question:'Hear question',entered:'Ready to review.'
  },
  hi:{
    hint:'इस फ़ील्ड में बोलने के लिए अपना Wispr Flow शॉर्टकट इस्तेमाल करें। आगे बढ़ने से पहले लिखा हुआ जाँचें।',
    focus:'Wispr Flow से बोलें',answer:'आपका जवाब',command:'आपका निर्देश',submit:'आगे बढ़ें',verify:'अपना उत्तर जाँचें, फिर आगे बढ़ें।',
    consent:'मैं अपने जाँचे हुए उत्तर इस काल्पनिक मरीज़ के रिकॉर्ड में सहेजने की अनुमति देता/देती हूँ।',guide:'Wispr Flow सेट अप करें',
    language:'जवाब की भाषा',output:'बोले गए जवाब',examples:'उदाहरण सुनें',question:'सवाल सुनें',entered:'अब लिखा हुआ जाँचें।'
  },
  bn:{
    hint:'এখানে কথা লিখতে আপনার Wispr Flow শর্টকাট ব্যবহার করুন। এগোনোর আগে লেখাটি যাচাই করুন।',
    focus:'Wispr Flow দিয়ে বলুন',answer:'আপনার উত্তর',command:'আপনার নির্দেশ',submit:'এগিয়ে যান',verify:'আপনার উত্তর যাচাই করে এগিয়ে যান।',
    consent:'আমার যাচাই করা উত্তর এই কাল্পনিক রোগীর নথিতে সংরক্ষণে আমি সম্মত।',guide:'Wispr Flow সেট আপ করুন',
    language:'উত্তরের ভাষা',output:'কথায় উত্তর',examples:'উদাহরণ শুনুন',question:'প্রশ্ন শুনুন',entered:'লেখাটি যাচাই করুন।'
  }
};
export function flowWords(lang){
  const base=phrases[lang]||phrases.en;
  const agent=globalThis.navigator?.userAgent||'';
  const choose=(en,hi,bn)=>lang==='hi'?hi:lang==='bn'?bn:en;
  let hint=base.hint;
  if(/android/i.test(agent))hint=choose('Tap the Wispr Flow Bubble, dictate, then tap the checkmark. Review the text inserted here.','Wispr Flow Bubble पर टैप करें, बोलें, फिर टिक दबाएँ। यहाँ आया पाठ जाँचें।','Wispr Flow Bubble ট্যাপ করে বলুন, তারপর টিক দিন। এখানে আসা লেখাটি যাচাই করুন।');
  else if(/iphone|ipad|ipod/i.test(agent)||(/macintosh/i.test(agent)&&globalThis.navigator?.maxTouchPoints>1))hint=choose('Switch to the Wispr Flow keyboard, tap its microphone, and finish with the checkmark. Review the text here.','Wispr Flow कीबोर्ड चुनें। उसके माइक पर टैप करके बोलें और टिक दबाएँ। यहाँ आया पाठ जाँचें।','Wispr Flow কিবোর্ডে যান, তার মাইকে ট্যাপ করে বলুন, শেষে টিক দিন। এখানে আসা লেখাটি যাচাই করুন।');
  else if(/macintosh|mac os x|windows/i.test(agent)){
    const shortcut=/windows/i.test(agent)?'Ctrl + Win':'Fn / 🌐';
    hint=choose('Hold your Wispr Flow shortcut ('+shortcut+' by default), speak, then release. Review the text here.', 'अपना Wispr Flow शॉर्टकट (डिफ़ॉल्ट '+shortcut+') दबाकर बोलें, फिर छोड़ें। यहाँ आया पाठ जाँचें।','আপনার Wispr Flow শর্টকাট (ডিফল্ট '+shortcut+') চেপে ধরে বলুন, তারপর ছাড়ুন। এখানে আসা লেখাটি যাচাই করুন।');
  }
  return {...base,hint};
}
export function focusFlow(field){
  if(!field?.isConnected || field.disabled || field.readOnly)return;
  field.focus({preventScroll:true});
  if(typeof field.setSelectionRange==='function'&&(!field.type||['text','search','tel','url','password'].includes(field.type)))field.setSelectionRange(field.value.length,field.value.length);
}
