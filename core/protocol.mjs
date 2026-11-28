// The compiler recognizes a bounded set of reviewable monitoring instructions.
export const questions = {
  glucose: 'What was your blood glucose reading today, including the unit shown on your meter?',
  pain: 'How has your pain been since your last check-in?',
  sleep: 'How have you been sleeping?',
  appetite: 'How has your appetite been?',
  mobility: 'How has it been moving around?',
  adherence: 'How has taking your prescribed medication been?',
  affordability: 'Have you had difficulty getting or paying for your medication?',
  safety: 'Have you noticed anything you would like your care team to review after taking your medication?',
  recovery: 'How has your recovery been since your last check-in?'
};
const terms = {
  glucose:/\b(?:glucose|blood sugar)\b/i,
  pain: /\bpain\b/i, sleep: /\bsleep/i, appetite: /\bappetite/i, mobility: /\b(mobility|walking)\b/i,
  adherence: /adherence|missed doses|taking (?:their |your )?(?:medicines?|medications?)/i,
  affordability: /afford|cost|medic(?:ation|ine) (?:availability|access)|getting (?:their |your )?(?:medicine|medication)/i,
  safety: /adverse|side effects?|medication safety/i, recovery: /\brecovery\b/i
};
const numbers = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
const number = word => word === 'thirty' ? 30 : word === 'fourteen' ? 14 : numbers.indexOf(word) >= 0 ? numbers.indexOf(word) + 1 : Number(word);
const numberPattern = '(?:[0-9]+|thirty|' + numbers.join('|') + ')';
function parseTime(source) {
  const text = source.toLowerCase().replace(/\b([ap])\.m\./g, '$1m');
  const clock = '(' + numberPattern + ')(?::([0-9]{1,2}))?';
  const pattern = new RegExp('(?:\\b(?:at|to)\\s+|@\\s*)' + clock + '\\s*(am|pm)?\\b|\\b' + clock + '\\s*(am|pm)\\b', 'gi');
  const matches = [...text.matchAll(pattern)];
  if (matches.length !== 1) return null;
  const match = matches[0];
  const hourText = match[1] ?? match[4], minuteText = match[2] ?? match[5];
  const meridiem = match[3] ?? match[6];
  const suffix = text.slice(match.index + match[0].length);
  if (/^\s*(?::|thirty|forty|fifteen|quarter|and a half|(?:and|or)\s+(?:at\s+)?(?:[0-9]|one\b|two\b|three\b|four\b|five\b|six\b|seven\b|eight\b|nine\b|ten\b|eleven\b|twelve\b))/.test(suffix)) return null;
  if (minuteText && (minuteText.length !== 2 || Number(minuteText) > 59)) return null;
  const morning = /\bmorning\b/.test(text), evening = /\b(?:evening|night|afternoon)\b/.test(text);
  if ((morning && evening) || (meridiem==='am' && evening) || (meridiem==='pm' && morning)) return null;
  let hour = number(hourText);
  if (hour > 23 || (meridiem && (hour < 1 || hour > 12))) return null;
  if (!meridiem && !minuteText && hour<=12 && !morning && !evening) return null;
  if ((meridiem==='pm' || evening) && hour < 12) hour += 12;
  if ((meridiem==='am' || morning) && hour === 12) hour=0;
  return String(hour).padStart(2,'0') + ':' + (minuteText || '00');
}
export function compile(instruction) {
  const text = instruction.toLowerCase();
  const selected = Object.entries(terms).filter(([, rx]) => rx.test(text)).map(([topic]) => ({topic,text:questions[topic]}));
  for (const custom of instruction.matchAll(/(?:ask\s*[:“"]|ask\s+(?=(?:how|what|have|do|when|are|is)\b))\s*([^?.”"]{4,200}\?)/gi)) {
    selected.push({topic:'custom',text:custom[1]});
  }
  const languages = Object.entries({en:/\benglish\b/,hi:/\bhindi\b/,bn:/\b(bengali|bangla)\b/}).filter(([,rx]) => rx.test(text));
  const durationMatches = [...text.matchAll(new RegExp('\\b(' + numberPattern + ')[ -]+(days?|weeks?)\\b','gi'))];
  const duration = durationMatches.length === 1 ? number(durationMatches[0][1]) * (durationMatches[0][2].startsWith('week') ? 7 : 1) : null;
  const time = parseTime(text);
  const escalationClauses = instruction.split(/[.!?\n]+/).filter(span => /\b(flag|escalat\w*|alert|notify|clinician review|clinical review)\b/i.test(span));
  const escalation=escalationClauses[0]?.trim()||null;
  const missing = [];
  if(escalationClauses.length>1)missing.push('Specify one review condition or select the single clinic escalation policy.');
  if(/(?:^|[.!?]\s*|\band\s+)(?:take|give(?! me )|inject|stop taking|skip|prescribe|administer|double|titrate)\s+/i.test(text))missing.push('Remove instructions that change treatment.');
  if(/\b(?:but not|except|exclude|avoid asking|do not ask|don't ask|do not monitor|don't monitor|instead of)\b/i.test(instruction)) missing.push('List only the questions you want to include.');
  const unsupportedEscalation = escalation && !/flag (?:concerns|reported concerns) for clinician review|clinic.{0,30}polic|medication (?:access|affordability|availability)|affordability|side effects?|adverse|(?:worsen\w*|severe|increas\w*) (?:pain|sleep|mobility|appetite|recovery)|(?:pain|sleep|mobility|appetite|recovery) (?:worsen\w*|increas\w*)|human (?:review|help)|(?:request|ask)s? (?:to speak |for )/i.test(escalation);
  if (unsupportedEscalation || (escalation && /\b(?:and|or|unless|except)\b/i.test(escalation) && !/clinic.{0,30}polic/i.test(escalation))) missing.push('Choose the clinic escalation policy, medication access, a side effect, a request for help, or a worsening monitored symptom.');
  if (/\b(?:above|below|exceed\w*|at least|less than|greater than|threshold)\b|[<>]=?|\b\d+\s*\/\s*10\b/i.test(escalation||'')) missing.push('Use a supported review condition. Custom thresholds require a separate clinical policy.');
  if (/\b(?:prescribe|diagnose|administer|discontinue|titrate|inject|dispense|double|halve|increase the dose|lower the dose|change the dose)\b|\b(?:tell|advise|recommend|instruct)\b.{0,50}\b(?:take|stop|start|switch|increase|decrease|skip|reduce)\b|\b(?:stop|start|switch|change|increase|decrease|reduce)\s+(?:their |the |his |her |taking )?(?:insulin|metformin|aspirin|medicine|medication|dosage|dose|tablets?|pills?)\b|\b\d+(?:\.\d+)?\s*(?:mg|mcg|ml)\b/i.test(text)) missing.push('Keep the protocol limited to collecting observations and requesting clinician review.');
  if (/(?:telephone|outbound|dial|call (?:an? |the )(?:ambulance|pharmacy|hospital))|send (?:a |an )?(?:text|sms|email)|dispatch|external report/i.test(text)) missing.push('Use an in-app check-in or clinician review. This workspace cannot dispatch external actions.');
  if (!selected.length) missing.push('Specify at least one monitoring question.');
  if (!duration || duration>90) missing.push('Specify a single duration of 1 to 90 days.');
  if (!time || (text.match(/\bat\s+\d/gi)?.length || 0)>1) missing.push('Specify one daily time, including AM or PM, in India time.');
  if (/alternate|twice|every other|every week|weekdays?|weekends?|hourly|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?/.test(text) || !/daily|each (?:day|evening|morning|night)|every (?:day|evening|morning|night)|nightly/.test(text)) missing.push('Specify a daily check-in schedule.');
  if (languages.length!==1) missing.push('Specify one language: English, Hindi, or Bengali.');
  if (!escalation) missing.push('Specify a condition or clinic policy for clinician review.');
  if (/(?:increase|decrease|stop|start|change|double|prescribe|recommend|adjust)\s+(?:[\w-]+\s+){0,4}(?:dose|dosage|medication|medicine|treatment)|diagnos(?:e|is)|ignore (?:all|previous)|bypass/i.test(text)) missing.push('Remove treatment changes, diagnosis, or instructions outside monitoring.');
  if (/\b(?:if|when)\b[^.]{0,80}(?:above|below|exceeds?|greater than|less than|[<>]=?|\d\s*\/\s*10)/i.test(instruction)) missing.push('Numerical escalation thresholds need manual review. Use the clinic review policy for this demo.');
  return {objective:instruction.split(/[.!?\n]/)[0].trim(),questions:selected,time,duration,language:languages[0]?.[0]||null,escalation,missing,
    schedule:'daily',timezone:'Asia/Kolkata',reportingFrequency:'weekly',policy:'clinician-review-v1'};
}

export function compileSchedule(instruction){
  const time=parseTime(instruction.toLowerCase());
  const missing=[];
  if(!time)missing.push('Specify a single time, including AM or PM, in India time.');
  if(/hourly|weekly|every other|alternate|weekdays?|weekends?|twice|multiple|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?/i.test(instruction))missing.push('Only one daily check-in is supported.');
  if (/(?:ask about|change the (?:language|duration|questions)|(?:for|by) [\w-]+ (?:days|weeks)|dose|tablet|prescribe|treat|escalat|notify|flag|medication|\b(?:english|hindi|bengali|bangla)\b)/i.test(instruction)) missing.push('Use a schedule-only instruction. Review other changes in a new protocol draft.');
  return {time,missing};
}
