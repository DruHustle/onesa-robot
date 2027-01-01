import {test,expect} from '@playwright/test';
import {loopbackFrontend} from './loopback-frontend.mjs';

async function identityFixture(page,{role='operator',signedIn=false,fresh=true,globalSignout=true,inspection=false,logoutUrl}={}){
 const server=await loopbackFrontend('http://localhost:3431',()=>false);
 const writes=[];let stopped=true;
 const profile={id:'synthetic-profile',name:'Synthetic test profile',version:'1.0.0',capabilities:[]};
 const asset={id:'pump-p-101',context_kind:'synthetic',context_version:'1.0.0',source:'synthetic fixture',measures:[]};
 const mission={id:'00000000-0000-4000-8000-000000000001',state:'proposed',record:{plan_sha256:'a'.repeat(64),outcome:'awaiting_approval',elapsed_seconds:0,events:[],observations:[],telemetry:[],findings:[],plan:{version:'1.0.0',scenario_version:'synthetic/v1',title:'Synthetic inspection review',created_at:Date.now()/1000,profile,asset,steps:[],scenario:'normal',seed:101,start_radians:0,target_radians:0.1,duration_seconds:6,timeout_seconds:10}},report:{execution_complete:false,limitations:[],metrics:{scope:'synthetic fixture',elapsed_seconds:0,accuracy_against_scenario:null,interventions:0,recovery:'explicit_new_run_required'}}};
 await page.route('**/api/v1/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  let status=200,body={};
  if(request.method()==='POST')writes.push({path,body:request.postData()?request.postDataJSON():null});
  if(path==='/api/v1/auth/identity/config')body={enabled:true,account_url:'https://account.example.test/account'};
  else if(path==='/api/v1/auth/me'){
   status=signedIn?200:401;
   body=signedIn?{csrf:'synthetic-csrf',name:'Synthetic Onesa User',role,authentication_method:'onesa',confirmation_expires_at:fresh?Date.now()/1000+240:null,global_administrator:role==='administrator'}:{detail:'Sign in required'};
  }else if(path==='/api/v1/status')body={mode:'simulation',physical_actuation:false,stopped,position_radians:0,active_task:null,sampled_at:Date.now()/1000,capabilities:{edge_telemetry:'not_connected'},deployment_environment:'local'};
  else if(path==='/api/v1/tasks')body={tasks:[]};
  else if(path==='/api/v1/heartbeat')body={status:'observed'};
  else if(path==='/api/v1/reset'){stopped=false;body={status:'ready',physical_actuation:false};}
  else if(path==='/api/v1/stop'){stopped=true;body={status:'stopped',physical_actuation:false};}
  else if(path==='/api/v1/auth/identity/start')body={authorization_url:'https://account.example.test/api/v1/identity/auth?state=synthetic-state'};
  else if(path==='/api/v1/auth/logout'){signedIn=false;body={status:'signed_out',physical_actuation:false,identity_signed_out:globalSignout,...(logoutUrl?{browser_logout_url:logoutUrl(server.origin)}:{})};}
  else if(path==='/api/v1/admin/physical-operation')body={permission:'blocked',revision:0,expires_at:null,controller_connection:'not_connected',controller_readiness:'not_ready',physical_operation:'inactive',physical_actuation:false,sampled_at:Date.now()/1000};
  else if(inspection&&path==='/api/v1/missions/catalog')body={version:'1.0.0',mode:'simulation',physical_actuation:false,assets:[asset],robots:[profile],skills:[],scenarios:[{id:'normal',label:'Synthetic normal scenario'}],asset_context_import:'disabled'};
  else if(inspection&&path==='/api/v1/missions')body=request.method()==='POST'?mission:{missions:[]};
  else if(inspection&&path===`/api/v1/missions/${mission.id}/approve`){mission.state='running';mission.record.outcome='running';body=mission;}
  else if(inspection&&path===`/api/v1/missions/${mission.id}`)body=mission;
  else{status=404;body={detail:'Synthetic route not selected'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.route('https://account.example.test/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Onesa account fixture</title><h1>Onesa account sign-in</h1>'}));
 return {server,writes};
}

for(const width of [390,768,1280])test(`one-account sign-in is accessible at ${width}px`,async({page})=>{
 const fixture=await identityFixture(page);
 try{
  await page.setViewportSize({width,height:850});await page.goto(fixture.server.origin+'/console');
  await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeVisible();
  await expect(page.locator('#login-form')).toBeHidden();
  await expect(page.getByRole('link',{name:'Manage your account and product access'})).toHaveAttribute('href','https://account.example.test/account');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Sign in',exact:true}).focus();
  await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading',{name:'Onesa account sign-in'})).toBeVisible();
  expect(fixture.writes).toEqual([{path:'/api/v1/auth/identity/start',body:{step_up:false}}]);
 }finally{await fixture.server.close();}
});

test('registration return retries Onesa before restoring a previous operator',async({page})=>{
 const fixture=await identityFixture(page,{signedIn:true});
 const priorReads=[];
 page.on('request',request=>{
  const path=new URL(request.url()).pathname;
  if(path==='/api/v1/auth/me'||path==='/api/v1/status')priorReads.push(path);
 });
 try{
  await page.route('**/api/v1/auth/identity/start', route =>
   route.fulfill({status:503,json:{detail:'Synthetic sign-in outage'}}),
  {times:1});
  await page.goto(fixture.server.origin+'/console?registration=complete');
  await expect(page.locator('#notice')).toContainText('Synthetic sign-in outage');
  await expect(page).toHaveURL(fixture.server.origin+'/console?registration=complete');
  await page.reload();
  await expect(page.getByRole('heading',{name:'Onesa account sign-in'})).toBeVisible();
  expect(priorReads).toEqual([]);
  expect(fixture.writes).toEqual([{path:'/api/v1/auth/identity/start',body:{step_up:false}}]);
 }finally{await fixture.server.close();}
});

test('identity operations require explicit review without sharing a password',async({page})=>{
 const fixture=await identityFixture(page,{signedIn:true});
 try{
  await page.goto(fixture.server.origin+'/console');
  await expect(page.locator('#onesa-session-role')).toContainText('Robot operator');
  await expect(page.locator('#viewer-next-step')).toBeHidden();
  await expect(page.getByRole('button',{name:'Stop simulation',exact:true})).toBeEnabled();
  await expect(page.locator('#reset-password')).toBeHidden();
  await expect(page.locator('#reset-password-confirmed')).toBeVisible();
  await expect(page.locator('#reset-submit')).toBeEnabled();
  await page.locator('#reset-submit').click();
  expect(fixture.writes.filter(value=>value.path==='/api/v1/reset')).toEqual([]);
  await page.getByLabel('I reviewed the stopped state and confirm this reset.').check();
  await page.locator('#reset-submit').click();
  await expect.poll(()=>fixture.writes.filter(value=>value.path==='/api/v1/reset')).toEqual([{path:'/api/v1/reset',body:{confirmed:true}}]);
 }finally{await fixture.server.close();}
});

test('viewer sees read-only guidance without an unavailable reset',async({page})=>{
 const fixture=await identityFixture(page,{signedIn:true,role:'viewer'});
 try{
  await page.goto(fixture.server.origin+'/console');
  await expect(page.locator('#onesa-session-role')).toContainText('Viewer · read only');
  await expect(page.locator('#next-step')).toHaveText('Stopped. Your account can view Robot; an operator resets the simulation.');
  await expect(page.locator('#reset-form')).toBeHidden();
  await expect(page.locator('#viewer-next-step')).toBeVisible();
  await expect(page.getByRole('link',{name:'open the demo'})).toHaveAttribute('href','/demo');
  await expect(page.getByRole('link',{name:'request access'})).toHaveAttribute('href','https://account.onesa.eu/register?product=robot&platform=web&audience=admin');
  await expect(page.locator('#onesa-confirmation-note')).toBeHidden();
  expect(fixture.writes.filter(value=>value.path==='/api/v1/reset')).toEqual([]);
 }finally{await fixture.server.close();}
});

test('an expired Onesa session explains that sign-in is needed again',async({page})=>{
 const fixture=await identityFixture(page,{signedIn:true});
 try{
  await page.goto(fixture.server.origin+'/console');
  await expect(page.locator('#onesa-session-role')).toContainText('Robot operator');
  await page.route('**/api/v1/status',route=>route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({detail:'Sign in required'})}));
  await expect(page.locator('#notice')).toHaveText('Your Robot session ended for security. Sign in again to continue.',{timeout:15000});
  await expect(page.locator('#operator')).toBeHidden();
  await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeVisible();
  await expect(page.locator('#console-description')).toHaveText('Sign in with your Onesa account to plan, run and review simulated inspections.');
 }finally{await fixture.server.close();}
});

test('stale identity offers MFA confirmation without replaying an operation',async({page})=>{
 const fixture=await identityFixture(page,{signedIn:true,fresh:false});
 try{
  await page.goto(fixture.server.origin+'/console');
  await expect(page.locator('#onesa-confirmation-status')).toContainText('Confirm your Onesa identity with MFA');
  await expect(page.locator('#reset-submit')).toBeDisabled();
  await page.getByRole('button',{name:'Confirm identity with MFA',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Onesa account sign-in'})).toBeVisible();
  expect(fixture.writes.filter(value=>value.path!=='/api/v1/heartbeat')).toEqual([{path:'/api/v1/auth/identity/start',body:{step_up:true}}]);
 }finally{await fixture.server.close();}
});

test('inspection review explains central MFA and sends explicit exact-plan approval',async({page})=>{
 const fixture=await identityFixture(page,{signedIn:true,inspection:true});
 try{
  await page.goto(fixture.server.origin+'/console');
  await page.getByLabel('I reviewed the stopped state and confirm this reset.').check();
  await page.locator('#reset-submit').click();
  await expect(page.locator('#mission-submit')).toBeEnabled();
  await page.locator('#mission-submit').click();
  await expect(page.locator('#mission-pending')).toContainText('current Onesa MFA session');
  await expect(page.locator('#mission-pending')).not.toContainText('Password');
  await expect(page.locator('#mission-password')).toBeHidden();
  await expect(page.locator('#mission-password-confirmed')).toBeFocused();
  await page.getByLabel('I reviewed this exact inspection plan and confirm approval.').check();
  await page.locator('#mission-approve-submit').click();
  await expect.poll(()=>fixture.writes.find(value=>value.path.endsWith('/approve'))?.body).toEqual({confirmed:true,expected_plan_sha256:'a'.repeat(64)});
 }finally{await fixture.server.close();}
});

test('viewer keeps a read-only workspace with sign-out and without Stop',async({page})=>{
 const fixture=await identityFixture(page,{signedIn:true,role:'viewer'});
 try{
  await page.goto(fixture.server.origin+'/console');
  await expect(page.locator('#onesa-session-role')).toContainText('Viewer · read only');
  await expect(page.locator('#reset-submit')).toBeDisabled();
  await expect(page.locator('#proposal-submit')).toBeDisabled();
  await expect(page.locator('#administrator')).toBeHidden();
  await expect(page.getByRole('link',{name:'Manage Onesa administrators'})).toHaveCount(0);
  await page.locator('#humanoid > summary').click();
  for(const name of ['Stop simulation','Stop humanoid simulation'])await expect(page.getByRole('button',{name,exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Sign out of Onesa',exact:true})).toBeEnabled();
 }finally{await fixture.server.close();}
});

test('global administrator is visible but hardware remains unconnected',async({page})=>{
 const fixture=await identityFixture(page,{signedIn:true,role:'administrator'});
 try{
  await page.goto(fixture.server.origin+'/console');
  await expect(page.locator('#onesa-session-role')).toContainText('Onesa administrator · all applications');
  await expect(page.locator('#administrator')).toBeVisible();
  await expect(page.getByRole('link',{name:'Manage Onesa administrators'})).toHaveAttribute('href','https://account.example.test/admin?product=robot');
  await expect(page.locator('#physical-controller-state')).toContainText('Not connected');
  await expect(page.locator('#physical-permission-password')).toBeHidden();
  await expect(page.locator('#physical-permission-password-confirmed')).toBeVisible();
 }finally{await fixture.server.close();}
});

test('an unavailable global logout reports local sign-out honestly',async({page})=>{
 const fixture=await identityFixture(page,{signedIn:true,globalSignout:false});
 try{
  await page.goto(fixture.server.origin+'/console');
  await page.getByRole('button',{name:'Sign out of Onesa',exact:true}).click();
  await expect(page.locator('#operator')).toBeHidden();
  await expect(page.locator('#notice')).toContainText('Signed out of Robot. Open account settings');
  await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeVisible();
 }finally{await fixture.server.close();}
});

for(const host of ['auth.onesa.eu','external.example.test'])test(`browser sign-out checks the managed provider host (${host})`,async({page})=>{
 const fixture=await identityFixture(page,{signedIn:true,globalSignout:false,logoutUrl:origin=>
  `https://${host}/oidc/logout?`+new URLSearchParams({client_id:'synthetic-robot',post_logout_redirect_uri:origin+'/'})});
 let navigated=false;
 try{
  await page.route(`https://${host}/oidc/logout?*`,route=>{
   navigated=true;
   return route.fulfill({contentType:'text/html',body:'<!doctype html><h1>Managed sign-out fixture</h1>'});
  });
  await page.goto(fixture.server.origin+'/console');
  await page.getByRole('button',{name:'Sign out of Onesa',exact:true}).click();
  if(host==='auth.onesa.eu'){
   await expect(page.getByRole('heading',{name:'Managed sign-out fixture'})).toBeVisible();
   expect(navigated).toBe(true);
  }else{
   await expect(page.locator('#notice')).toContainText('Signed out of Robot. Open account settings');
   expect(navigated).toBe(false);
  }
  expect(fixture.writes.find(({path})=>path==='/api/v1/auth/logout')?.body).toEqual({browser:true});
 }finally{await fixture.server.close();}
});

test('missing product access has a clear recovery route and removes callback state',async({page})=>{
 const fixture=await identityFixture(page);
 try{
  await page.goto(fixture.server.origin+'/console?identity=access');
  await expect(page.locator('#notice')).toContainText('Your Onesa account cannot use Robot yet');
  await expect(page.getByRole('link',{name:'Manage your account and product access'})).toBeVisible();
  await expect(page).toHaveURL(fixture.server.origin+'/console');
 }finally{await fixture.server.close();}
});

test('an unconfirmed email address gets its own next step and removes callback state',async({page})=>{
 const fixture=await identityFixture(page);
 try{
  await page.goto(fixture.server.origin+'/console?identity=email');
  await expect(page.locator('#notice')).toHaveText('Confirm your email address first. Open the link in our email, then sign in again.');
  await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeEnabled();
  await expect(page).toHaveURL(fixture.server.origin+'/console');
 }finally{await fixture.server.close();}
});

for (const [tier, linkName] of [["user", "Sign up"], ["admin", "Request administrator access"]]) {
  test(`${tier} registration returns to Robot and starts a new product sign-in`, async ({ page }) => {
    const fixture = await identityFixture(page, { signedIn: false });
    try {
      const resume = fixture.server.origin + "/console?registration=complete";
      await page.route("https://account.onesa.eu/register?*", route => {
        expect(Object.fromEntries(new URL(route.request().url()).searchParams)).toEqual({ product: "robot", platform: "web", audience: tier });
        return route.fulfill({ contentType: "text/html", body: `<!doctype html><script>location.replace(${JSON.stringify(resume)})</script>` });
      });
      await page.goto(fixture.server.origin + "/console");
      await Promise.all([
        page.waitForRequest(request => request.isNavigationRequest() && request.url() === resume),
        page.getByRole("link", { name: linkName, exact: true }).click(),
      ]);
      await expect(page.getByRole("heading", { name: "Onesa account sign-in" })).toBeVisible();
      expect(fixture.writes.filter(write => write.path === "/api/v1/auth/identity/start")).toHaveLength(1);
    } finally {
      await fixture.server.close();
    }
  });
}
