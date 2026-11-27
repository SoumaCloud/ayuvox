// Evidence is immutable. Routing labels describe review requests, never diagnoses.
export function reviewReasons(answer, topic, protocol) {
  const text = answer.toLowerCase().replace(/[’‘]/g, "'");
  const lines = text.split(/[.!?;।]|\bbut\b|\bhowever\b|\blekin\b|लेकिन|কিন্তু/).map(s=>s.trim()).filter(Boolean);
  const result = new Set();
  for (const line of lines) {
    const remote = /previously|used to|last year|formerly|पहले था|আগে ছিল/.test(line);
    const negative = /\b(?:no|never|without|deny|denies|not experiencing|not having|didn't have|don't have|don't need|do not need|don't feel|do not feel|not feeling|not dizzy|not expensive)\b|नहीं (?:है|हुई)|নেই|হয়নি/.test(line);
    if (remote) continue;
    const access = /cannot afford|can't afford|too expensive|(?:couldn.t|could not|cannot|can't|unable to) (?:pay|buy|get|afford)|out of stock|cannot find|paise nahi|bahut mehenga|महंगी|महँगी|महंगा|महँगा|पैसे नहीं|दवा नहीं मिली|दवाई नहीं मिली|অনেক দাম|কিনতে পারছি না|টাকা নেই|দাম বেশি|ওষুধ পাচ্ছি না/;
    const safety = /dizz(?:y|iness)|\brash\b|side effect|adverse reaction|चक्कर|चक्‍कर|दाने|মাথা ঘুর|মাথা ঘোর|ফুসকুড়ি/;
    const asksHuman = /(?:speak|talk) to (?:a |my |the )?(?:doctor|human|clinician)|need (?:urgent |immediate )?help|trouble breathing|can.t breathe|डॉक्टर से बात|सांस नहीं|শ্বাসকষ্ট|ডাক্তারের সাথে/;
    if (access.test(line) && !/no (?:longer|problem|difficulty)|not (?:too |very )?expensive/.test(line)) result.add('affordability');
    if (!negative && safety.test(line)) result.add('safety');
    const inability = /(?:cannot|can't|unable to) breathe|सांस नहीं (?:है|आ रही|ले पा)|साँस नहीं (?:है|आ रही|ले पा)|শ্বাস নিতে পারছি না/.test(line);
    if ((!negative && asksHuman.test(line)) || inability) result.add('clinical');
    if (!negative && protocol.escalation && !['affordability','safety'].includes(topic)) {
      const review = protocol.escalation.toLowerCase();
      if (review.includes(topic) && /worse|worsen|severe|increas|खराब|बढ़|বেড়|বেড়|বেশি/.test(line)) result.add('clinical');
    }
  }
  return [...result];
}
export const concernLabel = {affordability:'Medication access or affordability',safety:'Reported experience for safety review',clinical:'Patient statement for clinician review'};
