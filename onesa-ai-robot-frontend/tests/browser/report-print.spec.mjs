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
const visiblePage=(page)=>page.evaluate(()=>[...document.body.children].filter((item)=>getComputedStyle(item).display!=='none').map((item)=>item.id||item.tagName));
/** What a person can see and use, to compare the console before and after printing. */
const consoleState=(page)=>page.evaluate(()=>({
 title:document.title,focus:document.activeElement.id,top:Math.round(window.scrollY),
 visible:[...document.body.children].filter((item)=>getComputedStyle(item).display!=='none').map((item)=>item.id||item.className||item.tagName),
 report:document.getElementById('mission-detail').innerText,replay:document.getElementById('replay-time').value,
 open:[...document.querySelectorAll('details')].map(({open})=>open),
}));

test('the button prints only the open report and leaves the console as it was',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 await watchPrinting(page);
 await openDemo(page);
 await page.locator('#replay-time').fill('2');
 await page.locator('#mission-print').focus();
 const before=await consoleState(page);
 expect(before.top).toBeGreaterThan(0);
 await page.keyboard.press('Enter');
 const [print]=await page.evaluate(()=>window.printed);
 expect(print.title).toBe('Inspection report Pump P-101 5a9d3c10 | Onesa Robot');
 for(const words of ['Inspection report: Pump P-101','Simulation with sample data. No real machine was inspected','Completed. 1 finding needs a review.','Demo operator','No, above the limit','The highest allowed value is 75 °C.','Run 5a9d3c10-0000-4000-8000-000000000118'])
  expect(print.text).toContain(words);
 expect(await consoleState(page)).toEqual(before);
 await expect(page.locator('#mission-print')).toBeFocused();
 await expect(page.locator(sheet)).toBeHidden();
 await expect(page.getByRole('button',{name:'Export inspection JSON'})).toBeVisible();
 expect(print.text).toMatch(/Date and time\d+ \w+ \d{4} at [\d:]+ Central European (?:Standard|Summer) Time/); // By season.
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
 await page.locator('#mission-print').focus();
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
 await expect(report.locator('tbody td:last-child')).toHaveText(['Not checked','Not checked','Not checked']);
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
 expect(running).toContain('Still running. There is no result yet.');
 expect(running).not.toContain('inside their limits');
 await expect(page.locator('#mission-outcome')).toHaveText('Completed · normal readings',{timeout:15000});
 await page.locator('#mission-print').click();
 expect((await page.evaluate(()=>window.printed)).at(-1).text).toContain('Completed. All readings are inside their limits.');
});

test('a phone’s print screen hides the page, and the same report is open afterwards',async({page})=>{
 await openDemo(page,'Interrupted');
 const show=(hidden)=>page.evaluate((value)=>{
  Object.defineProperty(document,'hidden',{configurable:true,get:()=>value});
  document.dispatchEvent(new Event('visibilitychange'));
 },hidden);
 await page.evaluate(()=>{window.dispatchEvent(new Event('beforeprint'));window.dispatchEvent(new Event('afterprint'));});
 await show(true);
 // Phones draw the paper while the page is hidden, and again when the paper size changes.
 await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
 await expect(page.locator(sheet)).toContainText('Stopped before the end. There is no result.');
 await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
 await show(false);
 await expect(page.locator('#mission-reference')).toContainText('e6047d19');
 await expect(page.locator('#mission-outcome')).toHaveText('Interrupted · not completed');
});

test('the signed-in console prints its report, and nothing of it after sign-out',async({page})=>{
 test.slow(); // Real inspection time.
 const password=process.env.ROBOT_TEST_PASSWORD||'browser-test-operator-only',operator=process.env.ROBOT_TEST_OPERATOR||'operator';
 await watchPrinting(page);
 await page.goto('/console');
 await page.evaluate(()=>window.print());
 expect((await page.evaluate(()=>window.printed))[0].text).toBeNull();
 await page.locator('#name').fill(operator);
 await page.locator('#password').fill(password);
 await page.locator('#login-submit').click();
 await expect(page.locator('#operator')).toBeVisible({timeout:30000});
 await page.locator('#stop').click();
 await expect(page.locator('#reset-form')).toBeVisible();
 await page.locator('#reset-password').fill(password);
 await page.locator('#reset-submit').click();
 await expect(page.locator('#mission-submit')).toBeEnabled();
 await page.locator('#mission-scenario').selectOption('stale');
 await page.locator('#mission-submit').click();
 await page.locator('#mission-password').fill(password);
 await page.locator('#mission-approve-submit').click();
 await expect(page.locator('#mission-outcome')).toHaveText('Completed · findings to review',{timeout:15000});
 const requests=[];
 page.on('request',(request)=>{if(request.method()==='POST'&&!request.url().endsWith('/heartbeat'))requests.push(request.url());});
 await page.locator('#mission-print').click();
 const print=(await page.evaluate(()=>window.printed)).at(-1);
 for(const words of ['Completed. 3 findings need a review.','Approved by'+operator,'(too old)','Yes, but not confirmed','Simulation with sample data.'])expect(print.text).toContain(words);
 expect(print.text).not.toContain('inside their limits');
 expect(requests).toEqual([]);
 await page.locator('#logout').click();
 await expect(page.locator('#operator')).toBeHidden();
 await expect(page.locator(sheet)).toHaveCount(0);
 await page.evaluate(()=>window.print());
 expect((await page.evaluate(()=>window.printed)).at(-1).text).toBeNull();
});
