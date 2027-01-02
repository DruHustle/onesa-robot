import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {cleanupOperatorSession} from './session-cleanup.mjs';

test.afterEach(async({page,baseURL})=>{await cleanupOperatorSession(page,baseURL);});

const tags=['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'];
/** Records every request the page attempts to the Robot API. */
function watchApi(page){
 const seen=[];
 page.on('request',request=>{if(new URL(request.url()).pathname.startsWith('/api/'))seen.push(request.url());});
 return seen;
}
/** Cookies of the product itself. A protected preview host adds its own access cookie. */
async function robotCookies(context){
 return (await context.cookies()).filter(({name})=>name.startsWith('robot_')).map(({name,value})=>[name,value]);
}
async function openDemo(page,path='/demo'){
 await page.goto(path);
 await expect(page.locator('#overview-inspection-state')).toHaveText('Needs review');
}

test('reviewing a waiting plan brings it into view where focus does not scroll the page',async({page})=>{
 // iPhone and iPad do not scroll to a field that a script focuses.
 await page.addInitScript(()=>{const focus=HTMLElement.prototype.focus;HTMLElement.prototype.focus=function(){focus.call(this,{preventScroll:true});};});
 // Without animation, an earlier scroll cannot carry the field past the screen by chance.
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.setViewportSize({width:390,height:844});
 await openDemo(page);
 await page.locator('#overview-robot-action').click();
 await page.getByRole('button',{name:'Generate inspection plan'}).click();
 await expect(page.locator('#mission-password-confirmed')).toBeFocused();
 await page.locator('#inspection-history button').filter({hasText:'Interrupted'}).first().click();
 await expect(page.locator('#mission-outcome')).toHaveText('Interrupted · not completed');
 await page.locator('#overview-inspection-action').click();
 await expect(page.locator('#mission-password-confirmed')).toBeFocused();
 await expect(page.locator('#mission-password-confirmed')).toBeInViewport();
});

test('a visitor opens the demo, inspects the pump and reads the report without an account',async({page,context})=>{
 test.slow(); // Real inspection time plus three screens.
 const api=watchApi(page),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('link',{name:'Explore the demo',exact:true}).click();
 await expect(page).toHaveURL(/\/demo$/);
 await expect(page).toHaveTitle('Robot inspection demo | Onesa Robot');
 await expect(page.getByText('Demo with sample data')).toBeVisible();
 await expect(page.locator('#overview-attention')).toHaveText('2 things need your attention.');
 await expect(page.locator('#environment')).toHaveText('Sample data');
 // The newest finished run is open, but the scene shows where the robot is now.
 await expect(page.locator('#scene-position')).toHaveText('Observed joint: -0.3000 rad');

 // Screen 1: plan, approve, watch and finish an inspection.
 await page.locator('#overview-robot-action').click();
 await expect(page.locator('#mission-asset')).toBeFocused();
 await page.locator('#mission-scenario').selectOption('discrepancy');
 await page.getByRole('button',{name:'Generate inspection plan'}).click();
 await expect(page.locator('#mission-password-confirmed')).toBeFocused();
 await expect(page.locator('input[type=password]')).toHaveCount(0);
 await page.locator('#mission-password-confirmed').check();
 await page.getByRole('button',{name:'Approve inspection simulation'}).click();
 await expect(page.locator('#overview-robot-state')).toHaveText('Working');
 await expect(page.locator('#inspection-svg')).toBeInViewport();
 await expect(page.locator('#overview-inspection-progress')).toBeVisible();
 await expect(page.locator('#overview-inspection-text')).toHaveText('Pump P-101: 1 finding to review',{timeout:15000});
 await page.locator('#overview-inspection-action').click();
 await expect(page.locator('#mission-detail')).toBeInViewport();
 // Keyboard and screen-reader users continue at the report they asked for.
 await expect(page.locator('#mission-title')).toBeFocused();
 await expect(page.locator('#mission-detail')).toContainText('Observation and telemetry differ');

 // Screen 2: the run records hold the new run and an earlier interrupted one.
 await expect(page.locator('#inspection-history button').first()).toContainText('discrepancy');
 await page.locator('#inspection-history button').filter({hasText:'Interrupted'}).first().click();
 await expect(page.locator('#mission-outcome')).toHaveText('Interrupted · not completed');

 // Screen 3: the robot that needs attention.
 await page.locator('#overview-humanoid-action').click();
 await expect(page.locator('#humanoid')).toHaveAttribute('open','');
 await expect(page.locator('#humanoid-state')).toContainText('operator connection lost');

 // Nothing is kept: a reload brings the original sample data back.
 await page.reload();
 await expect(page.locator('#overview-inspection-text')).toHaveText('Pump P-101: 1 finding to review');
 await expect(page.locator('#overview-inspection-meta')).toContainText('14 min ago');
 expect(await robotCookies(context)).toEqual([]);
 expect(api).toEqual([]);
 expect(errors).toEqual([]);

 await page.getByRole('link',{name:'Sign in',exact:true}).first().click();
 await expect(page).toHaveURL(/\/console$/);
});

test('Stop, reset and a humanoid motion work in the demo',async({page})=>{
 test.slow();
 const api=watchApi(page);
 await openDemo(page);
 await page.locator('#overview-humanoid-action').click();
 await page.getByRole('button',{name:'Set neutral targets'}).click();
 await page.getByRole('button',{name:'Propose humanoid motion'}).click();
 await page.locator('#humanoid-password-confirmed').check();
 await page.locator('#humanoid-approve').click();
 await expect(page.locator('#overview-humanoid-state')).toHaveText('Moving');
 await expect(page.locator('#overview-humanoid-state')).toHaveText('Ready',{timeout:15000});
 await page.getByRole('button',{name:'Stop simulation'}).click();
 await expect(page.locator('#overview-robot-state')).toHaveText('Stopped');
 await expect(page.locator('#mission-submit')).toBeDisabled();
 await page.locator('#overview-robot-action').click();
 await page.locator('#reset-password-confirmed').check();
 await page.locator('#reset-submit').click();
 await expect(page.locator('#overview-robot-state')).toHaveText('Ready');
 expect(api).toEqual([]);
});

test('actions that need an account say so and offer sign-in',async({page})=>{
 await openDemo(page);
 await page.locator('#overview-humanoid-action').click();
 await page.getByRole('link',{name:'Download reference URDF'}).click();
 const dialog=page.getByRole('dialog',{name:'This needs an account'});
 await expect(dialog).toContainText('Downloading the robot model file needs an account.');
 await expect(dialog.getByRole('link',{name:'Sign in'})).toHaveAttribute('href','/console');
 await dialog.getByRole('button',{name:'Keep exploring'}).click();
 await expect(dialog).toBeHidden();
 await expect(page.getByRole('link',{name:'Download reference URDF'})).toBeFocused();
 for(const id of ['administrator','login-form','onesa-sign-in','logout','context-import'])await expect(page.locator('#'+id)).toBeHidden();
});

test('the browser refuses Robot API connections from the demo page',async({page})=>{
 await openDemo(page);
 for(const path of ['/api/v1/status','/api/v1/auth/me'])
  expect(await page.evaluate(url=>fetch(url).then(()=>'reached',()=>'refused'),path)).toBe('refused');
 // The packaged reference model is the one connection the page may make.
 await expect(page.locator('#nvidia-library')).toBeVisible();
 const model=page.waitForResponse(response=>response.url().endsWith('.glb'));
 await page.locator('#nvidia-library').scrollIntoViewIfNeeded();
 expect((await model).status()).toBe(200);
});

test('a finished report has its own link',async({page})=>{
 await page.goto('/');
 await page.getByRole('link',{name:'Open a finished report in the demo'}).click();
 await expect(page).toHaveURL(/\/demo#mission-detail$/);
 await expect(page.locator('#mission-title')).toBeInViewport();
 await expect(page.locator('#mission-detail')).toContainText('Outside reference range');
});

test('the demo leaves a signed-in session and its workspace untouched',async({page,context})=>{
 await page.goto('/console');
 await page.locator('#name').fill(process.env.ROBOT_TEST_OPERATOR||'operator');
 await page.locator('#password').fill(process.env.ROBOT_TEST_PASSWORD||'browser-test-operator-only');
 await page.locator('#login-submit').click();
 await expect(page.locator('#operator')).toBeVisible({timeout:30000});
 const before=await robotCookies(context);
 expect(before.length).toBeGreaterThan(0);
 await openDemo(page);
 await expect(page.locator('#environment')).toHaveText('Sample data');
 await expect(page.locator('#inspection-history')).toContainText('5a9d3c10');
 expect(await robotCookies(context)).toEqual(before);
 await page.getByRole('link',{name:'Sign in',exact:true}).first().click();
 await expect(page.locator('#operator')).toBeVisible();
 await expect(page.locator('#environment')).toHaveText(/^(Development|Staging|Production)$/);
 await expect(page.locator('#inspection-history')).not.toContainText('5a9d3c10');
 await expect(page.locator('.demo-bar')).toHaveCount(0);
});

for(const colorScheme of ['light','dark'])test(`the ${colorScheme} demo is accessible and never scrolls sideways on a phone`,async({page})=>{
 test.slow(); // Three layouts with two accessibility scans.
 await page.emulateMedia({colorScheme,reducedMotion:'reduce'});
 for(const [width,height,fontSize] of [[1360,820,'100%'],[390,844,'100%'],[320,844,'200%']]){
  await page.setViewportSize({width,height});
  await openDemo(page);
  await page.evaluate(async size=>{
   document.documentElement.style.setProperty('font-size',size,'important');
   await document.fonts.ready;
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  },fontSize);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  if(fontSize==='100%'){
   await expect(page.locator('#inspection-svg')).toBeInViewport({ratio:.9});
   await expect(page.getByRole('link',{name:'Back to start'})).toBeInViewport();
   expect((await new AxeBuilder({page}).withTags(tags).analyze()).violations).toEqual([]);
  }
 }
 await page.mouse.wheel(0,2000);
 await expect(page.getByText('Demo with sample data')).toBeInViewport();
});
