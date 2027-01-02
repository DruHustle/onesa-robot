import {test,expect} from '@playwright/test';
import {cleanupOperatorSession} from './session-cleanup.mjs';
import {waitForOperatorSignIn} from './sign-in-acceptance.mjs';
import {waitForSimulationReset} from './simulation-acceptance.mjs';

const password=process.env.ROBOT_TEST_PASSWORD||'browser-test-operator-only';
test.afterEach(async({page,baseURL})=>cleanupOperatorSession(page,baseURL));

async function reset(page){
 await page.locator('#reset-password').fill(password);
 await page.locator('#reset-submit').click();
 await waitForSimulationReset(page);
 await expect(page.locator('#mission-submit')).toBeEnabled();
}
async function signIn(page){
 await page.goto('/console');
 await page.locator('#name').fill(process.env.ROBOT_TEST_OPERATOR||'operator');
 await page.locator('#password').fill(password);
 await page.locator('#login-submit').click();
 await waitForOperatorSignIn(page);
 await page.locator('#stop').click();
 await reset(page);
}
async function plan(page){
 await page.locator('#mission-scenario').selectOption('normal');
 await page.locator('#mission-submit').click();
 await expect(page.locator('#mission-approval')).toBeVisible();
}
async function approve(page){
 await page.locator('#mission-password').fill(password);
 await page.locator('#mission-approve-submit').click();
 await expect(page.locator('#overview-robot-state')).toHaveText('Working');
}
async function finish(page){
 await expect(page.locator('#mission-outcome')).toHaveText('Completed · normal readings',{timeout:20000});
}
/** A status can be older than the record of a run that has just ended. This keeps the last
 *  status of the active run until it is released, so the tests meet that moment every time. */
async function keepActiveStatus(page){
 const url='**/api/v1/status';
 let active;
 await page.route(url,async(route)=>{
  const response=await route.fetch(),status=await response.json();
  if(status.active)active=status;
  await route.fulfill({json:active||status});
 });
 return ()=>page.unroute(url);
}
const inspection=(page,part)=>page.locator('#overview-inspection-'+part);
const scene=(page)=>page.locator('#scene-position');

test('the overview follows the waiting and live inspection while an older record is open',async({page})=>{
 test.slow(); // Two real inspections.
 await signIn(page);
 await plan(page);await approve(page);await finish(page);
 const id=await page.locator('#inspection-history button[aria-current]').getAttribute('data-mission');
 const older=page.locator(`#inspection-history button[data-mission="${id}"]`);

 await plan(page);
 await older.click();
 await expect(page.locator('#mission-title')).toBeFocused();
 await expect(page.locator('#mission-outcome')).toHaveText('Completed · normal readings');
 await expect(inspection(page,'state')).toHaveText('Waiting for you');
 await inspection(page,'action').click();
 // The approval window is short, so the action leads straight to the confirmation.
 await expect(page.locator('#mission-password')).toBeFocused();
 await approve(page);

 await older.click();
 await expect(page.locator('#mission-outcome')).toHaveText('Completed · normal readings');
 await expect(page.locator('#overview-robot-text')).toHaveText('Inspecting Pump P-101');
 await expect(inspection(page,'state')).toHaveText('Running');
 await expect(scene(page)).toContainText('Observed joint');
 await inspection(page,'action').click();
 await expect(page.locator('#mission-title')).toBeFocused();
 await expect(inspection(page,'progress')).toBeVisible();
 await finish(page);
 await expect(inspection(page,'state')).toHaveText('No findings');
});

test('the scene shows the observed joint, and an old run only while it replays',async({page})=>{
 test.slow(); // One inspection and one joint movement.
 await signIn(page);
 await plan(page);await approve(page);
 const showCurrentStatus=await keepActiveStatus(page);
 await finish(page);
 await expect(scene(page)).toHaveText('Observed joint: 0.1000 rad');
 const slider=page.locator('#replay-time'),play=page.locator('#replay-play');
 // The record has ended, so its replay works at once, before the status says so too.
 await expect(page.locator('#overview-robot-state')).toHaveText('Working');
 await slider.fill('0');
 await expect(scene(page)).toContainText('Replay calculation');
 await play.click();
 await expect(play).toHaveText('Pause replay');
 await slider.fill('0');
 await expect(play).toHaveText('Play replay');
 // Neither another old status nor the current one takes the replay away.
 await page.waitForResponse('**/api/v1/status');
 await showCurrentStatus();
 await expect(page.locator('#overview-robot-state')).toHaveText('Ready');
 await expect(scene(page)).toContainText('Replay calculation');

 // A movement from Diagnostics takes the scene back although the finished run stays open.
 await page.locator('#joint-tools > summary').click();
 await page.locator('#target').fill('0.3');
 await page.locator('#duration').fill('4');
 await page.locator('#proposal-submit').click();
 await expect(page.locator('#proposed-id')).toContainText(/[a-f0-9-]{36}/);
 await page.locator('#approve-password').fill(password);
 await page.locator('#approve-submit').click();
 await expect(page.locator('#overview-robot-text')).toHaveText('A simulation is running');
 await expect(scene(page)).toContainText('Observed joint');
 // The slider still lists recorded events, but it cannot cover the moving arm.
 await slider.fill('1');
 await expect(scene(page)).toContainText('Observed joint');
 await expect(scene(page)).toHaveText('Observed joint: 0.3000 rad',{timeout:15000});
 await expect(page.locator('#overview-robot-state')).toHaveText('Ready');
 await expect(page.locator('#mission-outcome')).toHaveText('Completed · normal readings');
 await slider.fill('0');
 await expect(scene(page)).toContainText('Replay calculation');
 await page.locator('#inspection-history button[aria-current]').click();
 await expect(scene(page)).toHaveText('Observed joint: 0.3000 rad');
});

test('a cancelled, stopped or expired inspection is named and needs no attention',async({page})=>{
 test.slow(); // The last plan waits for its 15-second window to close.
 await signIn(page);
 const card=page.locator('#overview-inspection');
 await plan(page);
 await page.locator('#mission-cancel').click();
 await expect(inspection(page,'state')).toHaveText('Cancelled');
 await expect(inspection(page,'text')).toHaveText('Pump P-101: you cancelled this inspection');
 await expect(card).toHaveAttribute('data-tone','unknown');

 await plan(page);await approve(page);
 await page.locator('#stop').click();
 await expect(inspection(page,'state')).toHaveText('Stopped');
 await expect(card).toHaveAttribute('data-tone','unknown');
 // One Stop is one thing to act on: the reset on the robot card.
 await expect(page.locator('#overview-robot')).toHaveAttribute('data-tone','attention');
 await reset(page);

 await plan(page);
 await expect(inspection(page,'state')).toHaveText('Not started',{timeout:25000});
 await expect(inspection(page,'text')).toHaveText('Pump P-101: the plan expired before approval');
 await expect(card).toHaveAttribute('data-tone','unknown');
});
