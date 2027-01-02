import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {cleanupOperatorSession} from './session-cleanup.mjs';

test.afterEach(async({page,baseURL})=>{await cleanupOperatorSession(page,baseURL);});

const sheet='#print-report';
/** Stands in for the print window, which tests cannot open or close. It sends the same
 *  two events as a browser and keeps what the paper showed between them. */
async function watchPrinting(page){
 await page.addInitScript(()=>{
  window.printed=[];
  window.print=()=>{
   window.dispatchEvent(new Event('beforeprint'));
   window.printed.push({title:document.title,text:document.getElementById('print-report')?.textContent??null});
   document.activeElement.blur(); // The console is not drawn on paper, so focus can be lost.
   window.scrollTo({top:0,behavior:'instant'});
   window.dispatchEvent(new Event('afterprint'));
  };
 });
}
async function openDemo(page,outcome){
 await page.goto('/demo');
 await expect(page.locator('#mission-print')).toBeVisible();
 if(!outcome)return;
 await page.locator('#inspection-history button').filter({hasText:outcome}).first().click();
 await expect(page.locator('#mission-title')).toBeFocused();
}
/** Safari scrolls to a focused control a moment after it has the focus. Wait for that
 *  before the place on the page is noted. */
async function focusPrintButton(page){
 await page.locator('#mission-print').focus();
 await page.evaluate(()=>new Promise((resolve)=>setTimeout(()=>requestAnimationFrame(resolve))));
}
const setHidden=(page,hidden)=>page.evaluate((value)=>{
 Object.defineProperty(document,'hidden',{configurable:true,get:()=>value});
 document.dispatchEvent(new Event('visibilitychange'));
},hidden);
const visiblePage=(page)=>page.evaluate(()=>[...document.body.children].filter((item)=>getComputedStyle(item).display!=='none').map((item)=>item.id||item.tagName));
/** What a person can see and use, to compare the console before and after printing. */
const consoleState=(page)=>page.evaluate(()=>({
 title:document.title,focus:document.activeElement.id,top:Math.round(window.scrollY),
 visible:[...document.body.children].filter((item)=>getComputedStyle(item).display!=='none').map((item)=>item.id||item.className||item.tagName),
 report:document.getElementById('mission-detail').innerText,replay:document.getElementById('replay-time').value,
 open:[...document.querySelectorAll('details')].map(({open})=>open),
}));

const password=process.env.ROBOT_TEST_PASSWORD||'browser-test-operator-only',operator=process.env.ROBOT_TEST_OPERATOR||'operator';
/** Signs in on the open console and makes the simulator ready for a plan. */
async function signIn(page){
 await page.locator('#name').fill(operator);
 await page.locator('#password').fill(password);
 await page.locator('#login-submit').click();
 await expect(page.locator('#operator')).toBeVisible({timeout:30000});
 await page.locator('#stop').click();
 await expect(page.locator('#reset-form')).toBeVisible();
 await page.locator('#reset-password').fill(password);
 await page.locator('#reset-submit').click();
 await expect(page.locator('#mission-submit')).toBeEnabled();
}
/** Leaves the page while the answer to one request is on its way, and returns. */
async function leaveDuring(page,method,url,start){
 const asked=Promise.withResolvers(),left=Promise.withResolvers();
 await page.route(url,async(route)=>{
  if(route.request().method()!==method)return route.fallback();
  const response=await route.fetch(); // The server has done its part.
  asked.resolve();
  await left.promise;
  await route.fulfill({response}).catch(()=>{}); // Nobody waits for it any more.
 });
 await start();
 await asked.promise;
 await setHidden(page,true);
 left.resolve();
 await page.unroute(url);
 await setHidden(page,false);
}
/** A cancelled plan is the quickest run to open. */
async function cancelledPlan(page){
 await page.locator('#mission-submit').click();
 await expect(page.locator('#mission-approval')).toBeVisible();
 await page.locator('#mission-cancel').click();
 await expect(page.locator('#mission-approval')).toBeHidden();
 return page.locator('#mission-reference').textContent();
}

test('the button prints only the open report and leaves the console as it was',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 await watchPrinting(page);
 await openDemo(page);
 await page.locator('#replay-time').fill('2');
 await focusPrintButton(page);
 const before=await consoleState(page);
 expect(before.top).toBeGreaterThan(0);
 await page.keyboard.press('Enter');
 const [print]=await page.evaluate(()=>window.printed);
 expect(print.title).toBe('Inspection report Pump P-101 5a9d3c10 | Onesa Robot');
 for(const words of ['Inspection report: Pump P-101','Simulation with sample data. No real machine was inspected','Completed. 1 finding needs a review.','Demo operator','No, above the limit','The highest allowed value is 75 °C.','Run 5a9d3c10-0000-4000-8000-000000000118'])
  expect(print.text).toContain(words);
 expect(print.text).toMatch(/Date and time\d+ \w+ \d{4} at [\d:]+ Central European (?:Standard|Summer) Time/); // By season.
 expect(await consoleState(page)).toEqual(before);
 await expect(page.locator('#mission-print')).toBeFocused();
 await expect(page.locator(sheet)).toBeHidden();
 await expect(page.getByRole('button',{name:'Export inspection JSON'})).toBeVisible();
});

for(const colorScheme of ['light','dark'])test(`a report printed from a ${colorScheme} console is dark text on white paper and fits the sheet`,async({page,browserName})=>{
 await page.emulateMedia({colorScheme,reducedMotion:'reduce'});
 await openDemo(page);
 await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
 // The printable width of A4 and US Letter with these margins, and a narrow receipt-like one.
 for(const width of [680,700,360]){
  await page.setViewportSize({width,height:960});
  await page.emulateMedia({media:'print',colorScheme,reducedMotion:'reduce'});
  expect(await visiblePage(page)).toEqual(['print-report']);
  const look=await page.evaluate(()=>{
   const report=document.getElementById('print-report'),shade=(value)=>Math.max(...value.match(/\d+/g).slice(0,3).map(Number));
   return {
    paper:[document.documentElement,document.body].map((item)=>getComputedStyle(item).backgroundColor),
    lightest:Math.max(...[...report.querySelectorAll('*')].map((item)=>shade(getComputedStyle(item).color))),
    wide:[...report.querySelectorAll('*')].filter((item)=>item.scrollWidth>item.clientWidth+1&&getComputedStyle(item).display!=='inline'&&!item.closest('.onesa-lockup')).map((item)=>item.tagName),
    edge:document.documentElement.scrollWidth-document.documentElement.clientWidth,
    logo:report.querySelector('.onesa-lockup-mark').naturalWidth>0,
   };
  });
  expect(look.paper).toEqual(['rgb(255, 255, 255)','rgb(255, 255, 255)']);
  expect(look.lightest).toBeLessThanOrEqual(0x44);
  expect(look.wide).toEqual([]);
  expect(look.edge).toBeLessThanOrEqual(0);
  expect(look.logo).toBe(true);
 }
 expect((await new AxeBuilder({page}).include(sheet).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
 if(browserName!=='chromium')return;
 // Only Chromium can write a real PDF here. One report takes one page on both sheets.
 await page.emulateMedia({media:null,colorScheme,reducedMotion:'reduce'});
 await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
 await page.setViewportSize({width:1280,height:800});
 await focusPrintButton(page);
 const before=await consoleState(page);
 for(const [format,size] of [['A4','595'],['Letter','612']]){
  const pdf=(await page.pdf({format})).toString('latin1');
  expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(1);
  expect(pdf).toMatch(new RegExp(`/MediaBox \\[0 0 ${size}`));
 }
 expect(await consoleState(page)).toEqual(before);
});

test('printing while the page still glides to the button returns to the same place',async({page})=>{
 await page.emulateMedia({reducedMotion:'no-preference'});
 await watchPrinting(page);
 await openDemo(page);
 const [before,after]=await page.evaluate(async()=>{
  const frame=()=>new Promise((resolve)=>requestAnimationFrame(resolve));
  window.scrollTo({top:900,behavior:'smooth'});
  while(window.scrollY<100)await frame();
  const now=window.scrollY;
  window.print();
  await new Promise((resolve)=>setTimeout(resolve,1200));
  return [now,window.scrollY];
 });
 expect(Math.abs(after-before)).toBeLessThan(200);
});

test('the browser’s own print command follows what is open',async({page})=>{
 const print=()=>page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
 await openDemo(page,'Interrupted');
 await print();
 await page.emulateMedia({media:'print'});
 expect(await visiblePage(page)).toEqual(['print-report']);
 const report=page.locator(sheet);
 await expect(report).toContainText('Stopped before the end. There is no result.');
 await expect(report.locator('tbody td:last-child')).toHaveText(['No result','No result','No result']);
 await expect(report).not.toContainText('inside their limits');
 await page.emulateMedia({media:null});
 await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
 await expect(page).toHaveTitle('Robot inspection demo | Onesa Robot');

 // A plan that waits for approval has no report, so the page itself is printed.
 await page.getByRole('button',{name:'Generate inspection plan'}).click();
 await expect(page.locator('#mission-approval')).toBeVisible();
 await print();
 await expect(report).toHaveCount(0);
 await page.emulateMedia({media:'print'});
 expect(await visiblePage(page)).toContain('main');
});

test('a run in progress is not interrupted by printing and never prints as finished',async({page})=>{
 test.slow(); // Real inspection time.
 await watchPrinting(page);
 await openDemo(page);
 await page.getByRole('button',{name:'Generate inspection plan'}).click();
 await page.locator('#mission-password-confirmed').check();
 await page.getByRole('button',{name:'Approve inspection simulation'}).click();
 await expect(page.locator('#mission-print')).toBeVisible({timeout:10000}); // The first readings are in.
 await page.locator('#mission-print').click();
 await expect(page.locator('#notice')).toHaveText('A run is in progress. Print the report when it ends.');
 expect(await page.evaluate(()=>window.printed)).toEqual([]);
 const running=await page.evaluate(()=>{window.dispatchEvent(new Event('beforeprint'));const text=document.getElementById('print-report').textContent;window.dispatchEvent(new Event('afterprint'));return text;});
 expect(running).toContain('Not finished. There is no result yet.');
 expect(running).not.toContain('inside their limits');
 await expect(page.locator('#mission-outcome')).toHaveText('Completed · normal readings',{timeout:15000});
 await page.locator('#mission-print').click();
 expect((await page.evaluate(()=>window.printed)).at(-1).text).toContain('Completed. All readings are inside their limits.');
});

test('a browser that cannot print says so, and only then',async({page})=>{
 const message='This browser could not print the report. Open this page in Safari or Chrome.';
 const notice=page.locator('#notice'),button=page.locator('#mission-print');
 await watchPrinting(page);
 await openDemo(page);
 await button.click();
 await page.waitForTimeout(1800);
 await expect(notice).not.toContainText('could not print');
 // Browsers inside other apps have a print command that does nothing.
 await page.evaluate(()=>{window.print=()=>{};});
 await button.click();
 await expect(notice).toHaveText(message);
 await expect(page.locator('#notice-toast')).toBeInViewport(); // The button is far below the notice.
 // A slow print screen opens after all.
 await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
 await expect(notice).toBeEmpty();
 await expect(page.locator('#notice-toast')).toBeHidden();
 await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
 // A print screen that covers the page is no failure.
 await button.click();
 await setHidden(page,true);
 await page.waitForTimeout(1800);
 await setHidden(page,false);
 await expect(page.locator('#mission-readiness')).toContainText('Ready');
 await expect(notice).not.toContainText('could not print');
 // Or they have no such command.
 await page.evaluate(()=>{window.print=undefined;});
 await expect(button).toBeVisible();
 await button.click();
 await expect(notice).toHaveText(message);
});

test('a phone’s print screen hides the page, and the console is as it was afterwards',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.emulateMedia({reducedMotion:'reduce'});
 await openDemo(page,'Interrupted');
 await page.locator('#mission-scenario').selectOption('stale');
 await page.locator('#replay-time').fill('1');
 await focusPrintButton(page);
 const before=await consoleState(page);
 expect(before).toMatchObject({focus:'mission-print',replay:'1'});
 expect(before.top).toBeGreaterThan(0);
 // The page reads everything again after it returns, so look when that is done and once more later.
 const same=async()=>{
  await expect(page.locator('#mission-readiness')).toContainText('Ready');
  expect(await consoleState(page)).toEqual(before);
  await page.waitForTimeout(700);
  expect(await consoleState(page)).toEqual(before);
  await expect(page.locator('#mission-reference')).toContainText('e6047d19');
  await expect(page.locator('#mission-scenario')).toHaveValue('stale');
 };
 await page.evaluate(()=>{window.dispatchEvent(new Event('beforeprint'));window.dispatchEvent(new Event('afterprint'));});
 await setHidden(page,true);
 // Phones draw the paper while the page is hidden, and again when the paper size changes.
 await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
 await expect(page.locator(sheet)).toContainText('Stopped before the end. There is no result.');
 await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
 await setHidden(page,false);
 await same();
 // Leaving again at any moment of the return changes nothing either.
 await page.evaluate(async()=>{
  for(let turns=0;turns<80;turns++){
   for(const hidden of [true,false]){
    Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});
    document.dispatchEvent(new Event('visibilitychange'));
   }
   for(let turn=0;turn<turns;turn++)await null;
  }
 });
 await same();
});

test('the signed-in console prints its report, and nothing of it after sign-out',async({page})=>{
 test.slow(); // Real inspection time.
 await page.emulateMedia({reducedMotion:'reduce'});
 await watchPrinting(page);
 await page.goto('/console');
 await page.evaluate(()=>window.print());
 expect((await page.evaluate(()=>window.printed))[0].text).toBeNull();
 await signIn(page);
 await page.locator('#mission-scenario').selectOption('stale');
 await page.locator('#mission-submit').click();
 await page.locator('#mission-password').fill(password);
 await page.locator('#mission-approve-submit').click();
 await expect(page.locator('#mission-outcome')).toHaveText('Completed · findings to review',{timeout:15000});
 // The same session finds the console as it was after the page was hidden.
 await page.locator('#replay-time').fill('1');
 await focusPrintButton(page);
 const before=await consoleState(page);
 for(let time=0;time<2;time++){await setHidden(page,true);await setHidden(page,false);}
 await expect(page.locator('#mission-readiness')).toContainText('Ready');
 await page.waitForTimeout(700);
 expect(await consoleState(page)).toEqual(before);
 const requests=[];
 page.on('request',(request)=>{if(request.method()==='POST'&&!request.url().endsWith('/heartbeat'))requests.push(request.url());});
 await page.locator('#mission-print').click();
 const print=(await page.evaluate(()=>window.printed)).at(-1);
 for(const words of ['Completed. 3 findings need a review.','Approved by'+operator,'(too old)','Yes, but not confirmed','Simulation with sample data.'])expect(print.text).toContain(words);
 expect(print.text).not.toContain('inside their limits');
 expect(requests).toEqual([]);
 // Somebody else who signed in meanwhile sees and prints nothing of this report.
 await page.route('**/api/v1/auth/me',(route)=>route.fulfill({json:{csrf:'another-session',name:'Somebody else',role:'viewer',authentication_method:'operator'}}));
 await page.route('**/api/v1/missions',(route)=>route.fulfill({json:{missions:[]}}));
 await page.route('**/api/v1/heartbeat',(route)=>route.fulfill({json:{status:'received',physical_actuation:false}}));
 await setHidden(page,true);
 await setHidden(page,false);
 await expect(page.locator('#mission-detail')).toBeHidden();
 await expect(page.locator('#mission-readings')).toBeEmpty();
 await page.evaluate(()=>window.print());
 expect((await page.evaluate(()=>window.printed)).at(-1).text).toBeNull();
 await page.unrouteAll({behavior:'wait'});
 await setHidden(page,true);
 await setHidden(page,false);
 await expect(page.locator('#mission-outcome')).toHaveText('Completed · findings to review');
 await page.locator('#logout').click();
 await expect(page.locator('#operator')).toBeHidden();
 await expect(page.locator(sheet)).toHaveCount(0);
 await page.evaluate(()=>window.print());
 expect((await page.evaluate(()=>window.printed)).at(-1).text).toBeNull();
});

test('leaving while the first report loads still opens it on return',async({page})=>{
 await page.goto('/console');
 await signIn(page);
 const newest=await cancelledPlan(page);
 await leaveDuring(page,'GET',/\/api\/v1\/missions\/[a-f0-9-]{36}$/,()=>page.goto('/console'));
 await expect(page.locator('#mission-reference')).toHaveText(newest);
 await expect(page.locator('#mission-empty')).toBeHidden();
});

test('a plan whose answer was lost by leaving opens for approval on return',async({page})=>{
 await page.goto('/console');
 await signIn(page);
 const before=await cancelledPlan(page);
 await expect(page.locator('#mission-submit')).toBeEnabled();
 await leaveDuring(page,'POST',/\/api\/v1\/missions$/,()=>page.locator('#mission-submit').click());
 await expect(page.locator('#mission-approval')).toBeVisible();
 await expect(page.locator('#mission-reference')).not.toHaveText(before);
 await expect(page.locator('#mission-approve-submit')).toBeEnabled();
});
