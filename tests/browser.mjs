// Run with PUPPETEER_MODULE pointing at puppeteer-core or import it from node_modules.
// The test uses typed fallback; it does not test actual microphones or OS dictation.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
const {default:puppeteer}=await import(process.env.PUPPETEER_MODULE||'puppeteer-core');
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,pipe:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-crash-reporter','--disable-crashpad']});
try{
 const page=await browser.newPage();await page.setViewport({width:1440,height:960});
 page.setDefaultTimeout(10000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 // Exercise the OS text-insertion path without connecting to a microphone service.
 await page.evaluateOnNewDocument(()=>{
   Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:undefined});
   Object.defineProperty(window,'webkitSpeechRecognition',{configurable:true,value:undefined});
 });
 async function talk(text){
   const central=await page.waitForSelector('button.talk-dock, .talk-dock button, .talk-dock[data-act]',{visible:true});
   await central.click();await central.dispose();
   await type('#ayuvox-talk[open] #talk-input',text);
   await page.click('#ayuvox-talk[open] [data-talk="continue"]');
   await page.waitForSelector('#ayuvox-talk[open]',{hidden:true});
 }
 const url=process.env.APP_URL||'http://127.0.0.1:4173';
 const action=(name,ref)=>'[data-act="'+name+'"]'+(ref===undefined?'':'[data-ref="'+ref+'"]');
 async function click(name,ref,dialogOnly=false){
  const query=(dialogOnly?'dialog[open] ':'')+action(name,ref);
  const target=await page.waitForSelector(query,{visible:true});
  await target.click();await target.dispose();
 }
 async function until(text){await page.waitForFunction(t=>document.body.innerText.includes(t),{},text)}
 async function dialogText(text){await page.waitForFunction(t=>document.querySelector('dialog[open]')?.innerText.includes(t),{},text)}
 async function role(name,mobile=false){if(mobile)await click('menu');await click('account');await click('switch',name,true);if(name==='patient')await page.waitForSelector('#lang');else await page.waitForFunction(n=>document.querySelector('h1')?.textContent===(n==='doctor'?'Hello, Doctor':'Support requests'),{},name)}
 async function shot(name){if(process.env.AYUVOX_SCREENSHOTS){await mkdir(process.env.AYUVOX_SCREENSHOTS,{recursive:true});await page.screenshot({path:join(process.env.AYUVOX_SCREENSHOTS,name+'.png')})}}
 async function type(selector,value){await page.waitForSelector(selector,{visible:true});await page.$eval(selector,el=>{el.value=''});await page.type(selector,value)}
 await page.goto(url);await until('Hello, Doctor');await shot('clinician-desktop');
 assert.equal(await page.$$eval('tbody tr',r=>r.length),3);
 await talk('Create a care plan for Ananya Sen');await click('example',undefined,true);await click('interpret',undefined,true);await dialogText('Review monitoring protocol');
 await click('approve',undefined,true);await page.waitForSelector('dialog[open]',{hidden:true});await until('Monitoring protocol approved');
 await talk('Create a care plan for Ananya Sen');await type('#instruction','Move the daily check-in to 7 pm');await click('interpret',undefined,true);await dialogText('19:00');await click('approve',undefined,true);await page.waitForSelector('dialog[open]',{hidden:true});await until('Monitoring protocol approved');
 await talk('Open weekly report');await dialogText('Supporting evidence');await click('close',undefined,true);
 await role('patient');await page.select('#lang','bn');await talk('Start my check-in');await page.click('#voiceConsent');await click('startsession');await dialogText('প্রশ্ন');
 await type('#answer','The discomfort is unchanged.');await click('nextQuestion');await page.waitForFunction(()=>document.querySelector('dialog h3')?.innerText.includes('ঘুম'));
 await page.reload();await page.waitForSelector('#lang');await click('patientstart');await page.click('#voiceConsent');await click('startsession');await dialogText('ঘুম');
 await type('#answer','I slept well.');await click('nextQuestion');await type('#answer','I could not afford my refill this morning.');await click('nextQuestion');await dialogText('I could not afford');await click('submitVisit');await until('Check-in saved');
 await role('doctor');await click('nav','Concerns');await click('case');await dialogText('I could not afford my refill this morning.');await click('startShare',undefined,true);await click('assign',undefined,true);await dialogText('Assigned');await click('close',undefined,true);
 await role('pharma');await talk('Show assigned cases');await click('case');for(const [state,note] of [['acknowledged','Received by the synthetic programme.'],['in_review','Synthetic application reviewed.'],['verification_pending','Synthetic assistance provided. Please verify.']]){await click('caseStep',state,true);await type('#caseNote',note);await click('commitStep',state,true);await dialogText(note)}
 await click('close',undefined,true);await role('patient');await click('nav','Follow-ups');await click('case');await click('caseStep','resolved',true);await type('#caseNote','I received the synthetic refill.');await click('commitStep','resolved',true);await dialogText('I received the synthetic refill.');await click('close',undefined,true);
 await page.setViewport({width:390,height:844,isMobile:true,deviceScaleFactor:1});await click('menu');await click('nav','My care');await shot('patient-mobile');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await role('doctor',true);await shot('clinician-mobile');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await click('menu');await click('nav','Patients');await type('#patientsearch','Ravi');assert.equal(await page.$$eval('tbody tr',r=>r.length),1);
 assert.deepEqual(errors,[]);console.log('PASS: desktop compiler, schedule revision, Bengali UI, draft resumption, typed evidence, sharing, case review, patient verification and mobile navigation.');
}finally{await browser.close()}
