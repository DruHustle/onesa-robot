import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSimulator} from '../public/demo-app/simulator.js';
import {interruptions} from '../public/inspection.js';
import {paperReport} from '../public/report.js';

const api='/api/v1/';
const START=1_800_000_000;
/** Plans a run in the sample simulator and, when asked, approves and watches it. */
async function inspection(scenario,{approve=true,seconds=6.5,stop=false}={}){
 let now=START;
 const call=createSimulator({clock:()=>now}),id=crypto.randomUUID();
 const plan=await call(api+'missions',{command_id:id,scenario,seed:101});
 if(approve)await call(`${api}missions/${id}/approve`,{confirmed:true,expected_plan_sha256:plan.record.plan_sha256});
 for(let t=0;t<seconds;t+=.5){now+=.5;await call(api+'heartbeat',{});}
 if(stop)await call(api+'stop',{});
 return call(api+'missions/'+id);
}
const paper=(detail,options)=>paperReport(detail,{operator:'Test Operator',causes:interruptions,...options});
const verdicts=(report)=>report.rows.map((row)=>row.at(-1));
const text=(report)=>JSON.stringify(report);
/** Nothing on this page may read like an inspection without problems. */
function notPassed(report,name){
 assert.notEqual(report.tone,'clear',name);
 assert.doesNotMatch(text(report),/All readings are inside|Nothing to review|confirmed each/,name);
 assert.ok(!verdicts(report).every((value)=>value==='Yes'),name);
}

test('a finished run without findings is the only report that says all readings are fine',async()=>{
 const report=paper(await inspection('normal'));
 assert.equal(report.tone,'clear');
 assert.equal(report.headline,'Completed. All readings are inside their limits.');
 assert.deepEqual(verdicts(report),['Yes','Yes','Yes']);
 assert.match(report.rows[0][1],/^4[56]\.\d{3} °C$/);
 assert.deepEqual(report.rows.map((row)=>row[3]),['0 to 75 °C','2 to 6 bar','0 to 4.5 mm/s']);
 assert.equal(report.noFindings,'Nothing to review.');
});

test('each finding is explained in plain words and its reading is not reported as fine',async()=>{
 const cases={
  threshold:[0,'No, above the limit',/^Temperature was 8[56]\.\d{3} °C\. The highest allowed value is 75 °C\.$/],
  discrepancy:[1,'Yes, but not confirmed',/^Pressure: the robot read 4\.\d{3} bar, but the machine sensor reported 2\.\d{3} bar\. They may differ by 0\.2 bar at most\.$/],
  missing:[2,'Not checked: no usable reading',/^Vibration could not be read, so it was not checked\.$/],
  units:[1,'Not checked: wrong unit',/^Pressure came in rpm instead of bar, so it was not checked\.$/],
  stale:[0,'Yes, but not confirmed',/^Temperature: the value from the machine sensor was too old to confirm the robot reading\.$/],
 };
 for(const [scenario,[row,verdict,sentence]] of Object.entries(cases)){
  const report=paper(await inspection(scenario));
  notPassed(report,scenario);
  assert.equal(report.tone,'review',scenario);
  assert.match(report.headline,/^Completed\. \d findings? needs? a review\.$/,scenario);
  assert.equal(verdicts(report)[row],verdict,scenario);
  assert.match(report.findings[0],sentence,scenario);
  assert.doesNotMatch(report.findings.join(' '),/telemetry|observation|undefined|null/i,scenario);
 }
 const stale=paper(await inspection('stale'));
 assert.equal(stale.findings.length,3);
 for(const row of stale.rows)assert.match(row[2],/ \(too old\)$/);
});

test('interrupted, stopped, expired and running inspections never look finished',async()=>{
 const cases=[
  ['interrupted',await inspection('interrupted'),'Stopped before the end. There is no result.'],
  ['stopped before any reading',await inspection('normal',{seconds:1,stop:true}),'Stopped before the end. There is no result.'],
  ['stopped after the comparison',await inspection('normal',{seconds:5,stop:true}),'Stopped before the end. There is no result.'],
  ['stopped after a finding',await inspection('threshold',{seconds:5,stop:true}),'Stopped before the end. There is no result.'],
  ['expired',await inspection('normal',{approve:false,seconds:16}),'Not carried out. There is no result.'],
  ['running',await inspection('normal',{seconds:4}),'Not finished. There is no result yet.'],
  ['running after the comparison',await inspection('normal',{seconds:5}),'Not finished. There is no result yet.'],
  ['waiting',await inspection('normal',{approve:false,seconds:1}),'Waiting for approval. Nothing has run yet.'],
 ];
 for(const [name,detail,headline] of cases){
  const report=paper(detail);
  notPassed(report,name);
  assert.equal(report.tone,'incomplete',name);
  assert.equal(report.headline,headline,name);
  assert.ok(verdicts(report).every((value)=>/^(?:Not checked: |No result$|No, )/.test(value)),`${name}: ${verdicts(report)}`);
  // The readings can have been compared before the end, so no sentence denies it.
  assert.doesNotMatch(text(report),/not compared|"Not checked"/,name);
  if(!detail.record.findings.length)assert.equal(report.noFindings,/^(?:running|waiting)/.test(name)?'No finding has been recorded yet.':'No finding was recorded, but the inspection did not finish.',name);
 }
 const compared=cases[2][1];
 assert.ok(compared.record.events.some(({detail})=>detail==='compare_numeric'));
 assert.deepEqual(verdicts(paper(compared)),['No result','No result','No result']);
 const expired=paper(cases[4][1]);
 assert.deepEqual(expired.facts.find(([name])=>name==='Approved by'),['Approved by','Nobody. This plan was not approved.']);
 assert.match(expired.facts.find(([name])=>name==='Date and time')[1],/^Not started\. Planned on /);
 assert.ok(!expired.facts.some(([name])=>name==='Approved on'||name==='Length of the run'));
});

test('a record that contradicts itself is not reported as fine',async()=>{
 const normal=await inspection('normal'),change=(edit)=>{const copy=structuredClone(normal);edit(copy);return paper(copy);};
 notPassed(change(({report})=>{report.execution_complete=false;}),'not complete');
 notPassed(change(({record})=>{record.observations[1].value=null;}),'no value');
 notPassed(change(({record})=>{record.observations[1].quality='unknown';}),'unknown quality');
 notPassed(change(({record})=>{record.observations.pop();}),'reading absent');
 notPassed(change(({record})=>{record.observations[0].value=90;}),'outside');
 notPassed(change(({record})=>{record.outcome='failed';record.events.push({kind:'failed',detail:'mission_timeout'});}),'failed');
 // An ending that a newer server adds is not a result either.
 const later=change(({record})=>{record.outcome='paused_by_site';});
 notPassed(later,'unknown ending');
 assert.equal(later.headline,'Stopped before the end. There is no result.');
});

test('findings that only the real simulator records are explained too',async()=>{
 const normal=await inspection('normal');
 const report=(finding,edit=()=>{})=>{
  const copy=structuredClone(normal);
  copy.record.outcome='completed_findings';
  copy.record.findings=[{metric:'pressure',rule_version:'1.0.0',observation_index:1,telemetry_index:null,explanation:'Recorded explanation',...finding}];
  edit(copy.record);
  return paper(copy);
 };
 const oldReading=report({kind:'stale'});
 assert.deepEqual([verdicts(oldReading)[1],oldReading.findings[0]],['Not checked: reading too old','Pressure: the robot reading was too old, so it was not checked.']);
 const noSensor=report({kind:'missing',telemetry_index:1},({telemetry})=>{telemetry[1].value=null;});
 assert.deepEqual([noSensor.rows[1][2],verdicts(noSensor)[1]],['No reading','Yes, but not confirmed']);
 assert.match(noSensor.findings[0],/the machine sensor gave no usable value/);
 const notUsable=report({kind:'missing',telemetry_index:1},({telemetry})=>{Object.assign(telemetry[1],{value:5.7,quality:'unknown',declared_freshness:'good',declared_connection:'disconnected'});});
 assert.deepEqual([notUsable.rows[1][2],verdicts(notUsable)[1]],['5.700 bar (not usable)','Yes, but not confirmed']);
 assert.match(notUsable.findings[0],/the machine sensor gave no usable value/);
 const sensorUnit=report({kind:'unit_mismatch',telemetry_index:1},({telemetry})=>{telemetry[1].unit='psi';});
 assert.deepEqual([verdicts(sensorUnit)[1],sensorUnit.findings[0]],['Not checked: wrong unit','Pressure came in psi instead of bar, so it was not checked.']);
 const low=report({kind:'threshold'},({observations})=>{observations[1].value=1.5;});
 assert.deepEqual([verdicts(low)[1],low.findings[0]],['No, below the limit','Pressure was 1.500 bar. The lowest allowed value is 2 bar.']);
 assert.equal(report({kind:'something_new'}).findings[0],'Pressure: Recorded explanation');
});

test('an imported value that cannot be relied on is marked before it is compared',async()=>{
 const detail=await inspection('normal',{seconds:4,stop:true}),{telemetry,findings}=detail.record;
 assert.deepEqual(findings,[]);
 Object.assign(telemetry[0],{quality:'unknown',declared_freshness:'stale'});
 Object.assign(telemetry[1],{quality:'unknown',declared_freshness:'good',declared_connection:'disconnected'});
 Object.assign(telemetry[2],{value:null,quality:'unknown',declared_freshness:'stale'});
 const values=paper(detail).rows.map((row)=>row[2]);
 assert.match(values[0],/^4[56]\.\d{3} °C \(too old\)$/);
 assert.match(values[1],/^3\.\d{3} bar \(not usable\)$/);
 assert.equal(values[2],'No reading');
});

test('a plan that never ran is not described as a run that stopped',async()=>{
 for(const approve of [false,true]){
  const detail=await inspection('normal',{approve,seconds:1,stop:true});
  // The service can also end a plan between its approval and its start.
  detail.record.started_at=null;
  for(const reason of [...Object.keys(interruptions),'a_reason_added_later']){
   detail.record.events.at(-1).detail=reason;
   const report=paper(detail);
   assert.equal(report.headline,'Not carried out. There is no result.',reason);
   assert.doesNotMatch(report.text,/the run|did not reach its end/,reason);
  }
  detail.record.events.at(-1).detail='process_restart';
  assert.equal(paper(detail).text,'The plan was closed before anything ran.');
 }
});

test('every report names the machine, the approver, the time zone and the simulation',async(t)=>{
 const zone=process.env.TZ;
 t.after(()=>{if(zone===undefined)delete process.env.TZ;else process.env.TZ=zone;});
 process.env.TZ='Africa/Harare';
 const detail=await inspection('threshold');
 const report=paper(detail,{scenario:'Too hot',printed:new Date((START+60)*1000)});
 const facts=Object.fromEntries(report.facts);
 assert.equal(facts.Machine,'Pump P-101');
 assert.equal(facts['Approved by'],'Test Operator');
 assert.equal(facts.Scenario,'Too hot');
 for(const name of ['Date and time','Approved on'])assert.equal(facts[name],'15 January 2027 at 10:00:00 Central Africa Time');
 assert.equal(facts['Length of the run'],'6 of 6 seconds');
 assert.deepEqual(report.reference,[`Run ${detail.id}`,`Plan fingerprint (SHA-256) ${detail.record.plan_sha256}`,'Printed on 15 January 2027 at 10:01:00 Central Africa Time']);
 assert.equal(report.simulation.join(' '),'Simulation with sample data. No real machine was inspected and no real robot moved. The limits are examples, not limits from a factory.');
 detail.record.plan.asset.context_kind='reviewed_import';
 assert.match(paper(detail).simulation[1],/come from an imported file\. They are not live and were not verified\.$/);
});

test('reasons for an early end speak about the operator, not to the reader',async()=>{
 const detail=await inspection('interrupted');
 for(const reason of [...Object.keys(interruptions),'a_reason_added_later']){
  detail.record.events.at(-1).detail=reason;
  const report=paper(detail);
  assert.ok(report.text.length>10,reason);
  assert.doesNotMatch(report.text,/\byour?\b|this page|undefined/i,reason);
 }
});
