import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {demoModules,demoPage} from '../scripts/demo-page.mjs';
import {handler} from '../server.mjs';
import {createSimulator} from '../public/demo-app/simulator.js';
import {ago,humanoidCard,inspectionCard,robotCard} from '../public/overview.js';

const read=(path)=>readFile(new URL('../'+path,import.meta.url),'utf8');
const api='/api/v1/';
const START=1_800_000_000;
function demo(){
 let now=START;
 const call=createSimulator({clock:()=>now});
 return {call,wait:(seconds)=>{now+=seconds;},
  // The console confirms supervision about once a second while a run is active.
  supervise:async(seconds,beat=()=>call(api+'heartbeat',{}))=>{for(let t=0;t<seconds;t+=.5){now+=.5;await beat();}}};
}
const mission=(scenario='normal',seed=101)=>({command_id:crypto.randomUUID(),asset_id:'pump-p-101',robot_profile_id:'sim-inspector',scenario,seed,context_id:null});
const approval=(plan)=>({confirmed:true,expected_plan_sha256:plan.record.plan_sha256});
async function run(demoState,scenario,seconds=6.5){
 const plan=await demoState.call(api+'missions',mission(scenario));
 await demoState.call(`${api}missions/${plan.id}/approve`,approval(plan));
 await demoState.supervise(seconds);
 return demoState.call(api+'missions/'+plan.id);
}

test('the demo page is the console page without sign-in, passwords, API addresses or form targets',async()=>{
 const source=await read('public/console.html'),page=demoPage(source);
 assert.doesNotMatch(page,/\/api\/|type="password"|<form[^>]*\saction=|src="\/(?:app|inspection|overview|humanoid|client)\.js"/);
 assert.match(page,/<meta http-equiv="Content-Security-Policy" content="connect-src https:\/\/\*:\*\/models\/nvidia\/ http:\/\/\*:\*\/models\/nvidia\/; form-action 'none'">/);
 assert.match(page,/<p>Demo with sample data<\/p>.*<a href="\/">Back to start<\/a><a class="demo-sign-in" href="\/console">Sign in<\/a>/);
 for(const kept of ['id="overview"','id="inspection"','id="mission-records"','id="humanoid"','id="joint-tools"','No physical device is connected.','not factory acceptance limits','Development privacy and session information'])
  assert.ok(page.includes(kept),kept);
 assert.match(page,/<section id="administrator" hidden/);
 assert.throws(()=>demoPage(source.replace('id="reset-form"','id="reset"')),/Demo page: expected 1/);
 assert.throws(()=>demoPage(source.replace('</main>','<a href="/api/v1/status">x</a></main>')),/Demo page/);
});

test('search engines may list the product page and the demo, and nothing else',async()=>{
 const pages=Object.fromEntries(await Promise.all(['index','demo','console','privacy','404'].map(async(name)=>[name,await read(`dist/${name}.html`)])));
 for(const name of ['console','privacy','404'])assert.match(pages[name],/<meta name="robots" content="noindex,nofollow">/,name);
 for(const name of ['index','demo'])assert.doesNotMatch(pages[name],/noindex|nofollow/,name);
 assert.match(pages.demo,/<link rel="canonical" href="https:\/\/robot\.onesa\.eu\/demo">/);
 assert.doesNotMatch(pages.console,/rel="canonical"/);
 // The listing shows the demo's own words, not the console's.
 const shown=(page)=>[page.match(/<title>([^<]+)<\/title>/)[1],page.match(/<meta name="description" content="([^"]+)">/)[1]];
 assert.match(shown(pages.demo)[0],/demo \| Onesa Robot$/);
 assert.match(shown(pages.demo)[1],/sample data.*No account needed\./);
 assert.ok(shown(pages.demo)[1].length<=160);
 for(const other of ['index','console'])for(const part of [0,1])assert.notEqual(shown(pages.demo)[part],shown(pages[other])[part]);
 // A crawler must be able to read the console's "noindex", so robots.txt may not block it.
 const robots=await read('dist/robots.txt');
 assert.deepEqual(robots.match(/^(?:Dis)?[Aa]llow: .*$/gm),['Allow: /','Disallow: /api/']);
 assert.match(robots,/^Sitemap: https:\/\/robot\.onesa\.eu\/sitemap\.xml$/m);
 assert.deepEqual([...(await read('dist/sitemap.xml')).matchAll(/<loc>([^<]+)<\/loc>/g)].map(([,url])=>url),['https://robot.onesa.eu/','https://robot.onesa.eu/demo']);
 // No response header may contradict the pages.
 assert.doesNotMatch(await read('vercel.json')+await read('server.mjs'),/x-robots-tag/i);
 const response={headers:{},setHeader(name,value){this.headers[name]=value;},writeHead(status){this.status=status;return this;},end(body){this.body=body;}};
 await handler({url:'/sitemap.xml',method:'GET',headers:{}},response);
 assert.equal(response.status,200);
 assert.match(response.headers['Content-Type'],/^application\/xml/);
});

test('only the demo folder changes the data source, and the console cannot load it',async()=>{
 for(const file of demoModules)assert.equal(await read('dist/demo-app/'+file),await read('public/'+file),file);
 assert.match(await read('public/app.js'),/from '\.\/client\.js'/);
 const product=[await read('dist/console.html'),await read('dist/index.html')];
 for(const file of [...demoModules,'client.js'])product.push(await read('dist/'+file));
 for(const source of product)assert.doesNotMatch(source,/demo-app/);
 for(const file of ['client.js','simulator.js','reference.js','page.js'])
  assert.doesNotMatch(await read('dist/demo-app/'+file),/\bfetch\b|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB|document\.cookie/,file);
});

test('every demo client call is answered without a network request',async(t)=>{
 let requests=0;
 t.mock.method(globalThis,'fetch',()=>{requests++;throw new Error('network');});
 const {RobotClient}=await import('../public/demo-app/client.js');
 const {RobotClient:ProductClient}=await import('../public/client.js');
 const client=new RobotClient();
 assert.equal((await client.me()).role,'operator');
 assert.equal((await client.status()).deployment_environment,'demo');
 assert.equal(client.identityConfig,undefined);
 assert.equal((await client.missions()).missions.length,8);
 assert.equal((await client.humanoidModel()).joints.length,33);
 const plan=await client.planMission(mission());
 await client.approveMission(plan.id,approval(plan));
 await client.heartbeat();
 assert.equal((await client.stop()).status,'stopped');
 // Anything else the product client offers is refused in memory, never forwarded.
 for(const call of [()=>client.login({username:'a',password:'b'}),()=>client.logout(),()=>client.beginIdentity(),()=>client.importContext({})])
  await assert.rejects(call,/needs an account/);
 assert.equal(requests,0);
 await assert.rejects(()=>new ProductClient().status(),/network/);
 assert.equal(requests,1);
});

test('sample runs cover normal, findings and interrupted results relative to now',async()=>{
 const {call}=demo(),{missions}=await call(api+'missions');
 assert.deepEqual(missions.map(({scenario,finding_count})=>[scenario,finding_count]),[['threshold',1],['normal',0],['stale',3],['normal',0],['interrupted',0],['discrepancy',1],['normal',0],['missing',1]]);
 assert.equal(START-missions[0].created,14*60);
 const {report}=await call(api+'missions/'+missions[0].id);
 assert.equal(report.outcome,'completed_findings');
 assert.match(report.findings[0].explanation,/reference inspection range 0–75 °C/);
 assert.match(report.limitations[0],/sample data/);
 const status=await call(api+'status');
 assert.equal(status.mode,'simulation');
 assert.equal(status.physical_actuation,false);
});

test('an approved inspection moves, completes its five steps and reports',async()=>{
 const state=demo(),{call}=state;
 const plan=await call(api+'missions',mission('normal'));
 assert.match(plan.record.plan_sha256,/^[0-9a-f]{64}$/);
 await assert.rejects(call(`${api}missions/${plan.id}/approve`,{expected_plan_sha256:plan.record.plan_sha256}),/Tick the confirmation/);
 await assert.rejects(call(`${api}missions/${plan.id}/approve`,{confirmed:true,expected_plan_sha256:'0'.repeat(64)}),/exact plan/);
 await call(`${api}missions/${plan.id}/approve`,approval(plan));
 const before=(await call(api+'status')).position_radians;
 await state.supervise(2);
 const during=await call(api+'status');
 assert.equal(during.active_task,plan.id);assert.equal(during.active,true);
 assert.ok(during.position_radians>before&&during.position_radians<.1);
 await state.supervise(4.5);
 const done=await call(api+'missions/'+plan.id);
 assert.equal(done.state,'completed');
 assert.equal(done.record.outcome,'completed_normal');
 assert.equal(done.record.events.filter(({kind})=>kind==='step_completed').length,5);
 assert.equal(done.report.metrics.correct_against_scenario,3);
 assert.ok(Math.abs((await call(api+'status')).position_radians-.1)<1e-9);
});

test('approval expires, lost supervision stops the robot and nothing resumes after a reset',async()=>{
 const late=demo(),plan=await late.call(api+'missions',mission());
 late.wait(16);
 await assert.rejects(late.call(`${api}missions/${plan.id}/approve`,approval(plan)),/no longer be approved/);
 assert.equal((await late.call(api+'missions/'+plan.id)).record.events.at(-1).detail,'proposal_expired');

 const lost=demo(),started=await lost.call(api+'missions',mission());
 await lost.call(`${api}missions/${started.id}/approve`,approval(started));
 lost.wait(4);
 assert.equal((await lost.call(api+'status')).stopped,true);
 assert.equal((await lost.call(api+'missions/'+started.id)).record.events.at(-1).detail,'operator_connection_lost');
 await assert.rejects(lost.call(api+'missions',mission()),/Reset it first/);
 await lost.call(api+'reset',{confirmed:true});
 const status=await lost.call(api+'status');
 assert.deepEqual([status.stopped,status.active_task,status.active],[false,null,false]);
});

test('interrupted and stopped inspections end without a completed result',async()=>{
 const state=demo();
 const interrupted=await run(state,'interrupted');
 assert.equal(interrupted.record.outcome,'interrupted');
 assert.equal((await state.call(api+'status')).stopped,true);
 await state.call(api+'reset',{confirmed:true});
 const plan=await state.call(api+'missions',mission());
 await state.call(`${api}missions/${plan.id}/approve`,approval(plan));
 await state.supervise(1);
 await state.call(api+'stop',{});
 assert.equal((await state.call(api+'missions/'+plan.id)).record.events.at(-1).detail,'operator_stop');
});

test('the humanoid keeps its joint limits and clears its attention state after a completed motion',async()=>{
 const state=demo(),{call}=state,before=await call(api+'humanoid/state');
 assert.equal(humanoidCard(before).tone,'attention');
 const neutral=Object.fromEntries(Object.keys(before.positions).map((name)=>[name,0]));
 const propose=(targets,duration_seconds)=>call(api+'humanoid/proposals',{command_id:crypto.randomUUID(),issued_at:START,duration_seconds,targets});
 await assert.rejects(propose({head_yaw:99},5),/outside its limits/);
 await assert.rejects(propose(neutral,2),/too fast/);
 const plan=await propose(neutral,5);
 await call(`${api}humanoid/proposals/${plan.request.command_id}/approve`,{confirmed:true,expected_plan_sha256:plan.plan_sha256});
 await state.supervise(5.5,async()=>{const now=await call(api+'humanoid/state');if(now.active_command)await call(api+'humanoid/heartbeat',{command_id:now.active_command});});
 const after=await call(api+'humanoid/state');
 assert.equal(after.history.at(-1).state,'completed');
 assert.ok(Object.values(after.positions).every((value)=>Math.abs(value)<1e-9));
 assert.equal(humanoidCard(after).tone,'ready');
});

test('a joint proposal outside the speed limit is refused and a valid one moves the arm',async()=>{
 const state=demo(),{call}=state,command_id=crypto.randomUUID();
 await assert.rejects(call(api+'tasks',{command_id,target_radians:1,duration_seconds:1}),/too fast/);
 await call(api+'tasks',{command_id,target_radians:0,duration_seconds:4});
 await call(`${api}tasks/${command_id}/approve`,{confirmed:true});
 await state.supervise(4.5);
 assert.equal((await call(api+'tasks')).tasks[0].state,'completed');
 assert.ok(Math.abs((await call(api+'status')).position_radians)<1e-9);
});

test('the overview reports only what the observations say',()=>{
 assert.equal(robotCard(null).state,'No contact');
 assert.equal(robotCard({stopped:true,active_task:null,sampled_at:START}).action,'Reset the robot');
 assert.equal(robotCard({stopped:true,active_task:null},{canOperate:false}).action,'');
 assert.equal(robotCard({stopped:false,active_task:null}).state,'Ready');
 assert.equal(inspectionCard({missions:[],detail:null,catalog:null},START).state,'None yet');
 const running={id:'1',record:{outcome:'running',plan:{steps:[{skill_id:'report'}]},events:[]}};
 assert.equal(inspectionCard({status:{},missions:[],detail:running,catalog:null},START).state,'Running');
 assert.equal(inspectionCard({status:null,missions:[],detail:running,catalog:null},START).state,'No contact');
 const latest=(outcome,finding_count=0)=>inspectionCard({missions:[{id:'1',asset:'Pump P-101',outcome,finding_count,created:START-60}],detail:null},START);
 assert.equal(latest('completed_findings',2).text,'Pump P-101: 2 findings to review');
 assert.equal(latest('completed_normal').tone,'ready');
 assert.equal(latest('interrupted').tone,'attention');
 // A physical or malformed observation is never summarized as a ready simulator.
 assert.equal(humanoidCard({mode:'simulation',physical_actuation:true,stopped:false}).tone,'unknown');
 assert.equal(humanoidCard(null).state,'Not checked');
 assert.equal(humanoidCard({mode:'simulation',physical_actuation:false,stopped:true,positions:{},history:[{state:'cancelled',reason:'operator_stop'}]}).state,'Stopped');
 assert.deepEqual([ago(5),ago(840),ago(7200),ago(90000),ago(NaN)],['just now','14 min ago','2 h ago','1 day ago','']);
});

test('the overview names the live or waiting inspection while an older record is open',()=>{
 const older={id:'old',record:{outcome:'completed_normal',findings:[],events:[],plan:{asset:{name:'Pump P-101'},steps:[]}}};
 const list=(outcome)=>[{id:'new',asset:'Pump P-101',outcome,finding_count:0,created:START-5},{id:'old',asset:'Pump P-101',outcome:'completed_normal',finding_count:0,created:START-900}];
 const card=(outcome,{status={active_task:null},tasks=[],detail=older}={})=>inspectionCard({status,missions:list(outcome),tasks,detail,catalog:null},START);

 const waiting=card('awaiting_approval',{tasks:[{id:'new',state:'proposed',reason:'awaiting_operator'}]});
 assert.deepEqual([waiting.state,waiting.action,waiting.mission],['Waiting for you','Review the plan','new']);
 const live={status:{active_task:'new'},tasks:[{id:'new',state:'running',reason:'operator_approved'}]};
 const running=card('running',live);
 assert.deepEqual([running.state,running.action,running.mission],['Running','Follow the run','new']);
 // The list is read every few seconds, so the current status and tasks decide.
 assert.equal(card('awaiting_approval',live).state,'Running');
 assert.equal(card('awaiting_approval',{tasks:[{id:'new',state:'cancelled',reason:'proposal_expired'}]}).state,'Not started');
 assert.equal(card('running',{tasks:[{id:'new',state:'completed',reason:'completed_normal'}]}).state,'Updating');
 for(const outcome of ['awaiting_approval','running'])assert.equal(card(outcome,{status:null}).state,'No contact');

 const text=(active_task,detail,missions=list('running'))=>robotCard({stopped:false,active_task},{detail,missions}).text;
 assert.equal(text('new',older),'Inspecting Pump P-101');
 assert.equal(text('old',older,[]),'Inspecting Pump P-101');
 // A joint movement and another operator's inspection look the same from here.
 assert.equal(text('unlisted',older),'A simulation is running');
 // A viewer gets no ID for another person's work, and still sees that something runs.
 assert.deepEqual([{stopped:false,active_task:null,active:true}].map(status=>robotCard(status,{detail:older,missions:list('running')}).text),['A simulation is running']);
 assert.equal(humanoidCard({mode:'simulation',physical_actuation:false,stopped:false,active_command:null,active:true}).state,'Moving');
});

test('a plan that never ran, a cancelled run and a Stop need no attention',()=>{
 const card=(reason,outcome='interrupted',detail=null)=>inspectionCard({status:{active_task:null},missions:[{id:'1',asset:'Pump P-101',outcome,finding_count:0,created:START-60}],tasks:reason?[{id:'1',state:'cancelled',reason}]:[],detail,catalog:null},START);
 for(const [reason,state,text] of [
  ['proposal_expired','Not started','Pump P-101: the plan expired before approval'],
  ['operator_cancel','Cancelled','Pump P-101: you cancelled this inspection'],
  ['operator_stop','Stopped','Pump P-101: ended by Stop'],
 ]){
  const shown=card(reason);
  assert.deepEqual([shown.tone,shown.state,shown.text,shown.action,shown.mission],['unknown',state,text,'See what happened','1']);
  // The open record knows the reason even when the task journal does not list it.
  const record={outcome:'interrupted',findings:[],events:[{kind:'interrupted',detail:reason}]};
  assert.equal(card('','interrupted',{id:'1',record}).state,state);
 }
 for(const reason of ['operator_connection_lost','actuator_failure','process_restart',''])
  assert.deepEqual([card(reason).tone,card(reason).state],['attention','Not completed'],reason);
 assert.equal(card('safety_gate','failed').tone,'attention');
});

/** Moves the demo joint in Diagnostics and waits for the end of the movement. */
async function moveJoint(state,target_radians,duration_seconds){
 const command_id=crypto.randomUUID();
 await state.call(api+'tasks',{command_id,target_radians,duration_seconds});
 await state.call(`${api}tasks/${command_id}/approve`,{confirmed:true});
 await state.supervise(duration_seconds+.5);
}

test('an inspection too far from its target is refused, as the safety gate does',async()=>{
 const state=demo();
 await moveJoint(state,1,8);
 assert.ok(Math.abs((await state.call(api+'status')).position_radians-1)<1e-9);
 await assert.rejects(state.call(api+'missions',mission()),/too far from the inspection position/);
 await moveJoint(state,.5,4);
 assert.equal((await run(state,'normal')).record.outcome,'completed_normal');
});

test('an inspection plan is refused once the joint has moved',async()=>{
 const state=demo(),plan=await state.call(api+'missions',mission());
 await moveJoint(state,.1,2);
 await assert.rejects(state.call(`${api}missions/${plan.id}/approve`,approval(plan)),/joint has moved since this plan/);
 assert.equal((await state.call(api+'status')).active_task,null);
});

test('a joint proposal is checked again from the current position at approval',async()=>{
 const state=demo(),command_id=crypto.randomUUID();
 await state.call(api+'tasks',{command_id,target_radians:-.7,duration_seconds:2});
 await run(state,'normal');
 await assert.rejects(state.call(`${api}tasks/${command_id}/approve`,{confirmed:true}),/now too fast for the joint limits/);
 assert.equal((await state.call(api+'status')).active_task,null);
});

test('the hosted site serves each page with and without a final slash, like the local server',async()=>{
 const {rewrites,trailingSlash}=JSON.parse(await read('vercel.json')),server=await read('server.mjs');
 assert.equal(trailingSlash,undefined);
 for(const name of ['console','demo','privacy'])for(const path of ['/'+name,`/${name}/`]){
  assert.deepEqual(rewrites.filter(({source})=>source===path),[{source:path,destination:`/${name}.html`}]);
  assert.ok(server.includes(`['${path}','${name}.html']`),path);
 }
});
