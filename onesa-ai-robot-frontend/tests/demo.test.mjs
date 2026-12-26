import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {demoModules,demoPage} from '../scripts/demo-page.mjs';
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
 assert.match(page,/<meta http-equiv="Content-Security-Policy" content="connect-src \*:\*\/models\/nvidia\/; form-action 'none'">/);
 assert.match(page,/<p>Demo with sample data<\/p>.*<a href="\/">Back to start<\/a><a class="demo-sign-in" href="\/console">Sign in<\/a>/);
 for(const kept of ['id="overview"','id="inspection"','id="mission-records"','id="humanoid"','id="joint-tools"','No physical device is connected.','not factory acceptance limits','Development privacy and session information'])
  assert.ok(page.includes(kept),kept);
 assert.match(page,/<section id="administrator" hidden/);
 assert.throws(()=>demoPage(source.replace('id="reset-form"','id="reset"')),/Demo page: expected 1/);
 assert.throws(()=>demoPage(source.replace('</main>','<a href="/api/v1/status">x</a></main>')),/Demo page/);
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
 assert.equal(during.active_task,plan.id);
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
 assert.deepEqual([status.stopped,status.active_task],[false,null]);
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
