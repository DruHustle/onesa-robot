import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {openingTheme, palettes, simulatorHint, simulatorTitle, taskReason, taskState, taskTime} from './presentation.mjs';

const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

test('text keeps at least 4.5:1 contrast in both appearances and on the opening artwork ink', () => {
  for (const [name, c] of Object.entries(palettes)) {
    for (const [text, background] of [[c.text, c.canvas], [c.text, c.surface], [c.text, c.quiet], [c.muted, c.canvas],
      [c.muted, c.surface], [c.muted, c.quiet], [c.accent, c.surface], [c.accent, c.canvas], [c.onAccent, c.accent],
      [c.onStop, c.stop], [c.error, c.errorSurface], [c.success, c.successSurface]]) {
      assert.ok(contrast(text, background) >= 4.5, `${name}: ${text} on ${background} is ${contrast(text, background).toFixed(2)}`);
    }
  }
  for (const text of [openingTheme.text, openingTheme.soft, openingTheme.accent]) assert.ok(contrast(text, openingTheme.ink) >= 4.5);
  assert.ok(contrast(openingTheme.onAccent, openingTheme.accent) >= 4.5);
});

test('the simulator state is never shown as ready without a current observation', () => {
  const status = {stopped:false, active_task:null};
  assert.equal(simulatorTitle({available:false, observation:{status}}), 'Observation unavailable');
  assert.equal(simulatorTitle({available:true, observation:null}), 'Observation unavailable');
  assert.match(simulatorHint({available:false, observation:{status}}), /controls are locked/);
  assert.equal(simulatorTitle({available:true, observation:{status}}), 'Simulator ready');
  assert.equal(simulatorTitle({available:true, observation:{status:{...status, stopped:true}}}), 'Simulator stopped');
  assert.equal(simulatorTitle({available:true, observation:{status:{...status, active_task:'id'}}}), 'Observing running simulation');
  // The server withholds another person's task ID from a viewer; the run still shows.
  assert.equal(simulatorTitle({available:true, observation:{status:{...status, active:true}}}), 'Observing running simulation');
});

test('a viewer is told what to expect and never offered Stop', async () => {
  const hint = (status, role = 'viewer') => simulatorHint({available:true, observation:{status}, account:{role}});
  assert.equal(hint({stopped:false, active_task:null, active:false}), 'You can watch the simulator here. An operator runs the checks.');
  assert.equal(hint({stopped:false, active_task:null, active:true}), 'An operator is running a check. You can watch it here.');
  assert.match(hint({stopped:false, active_task:'id', active:true}, 'operator'), /^Keep the app open\./);
  for (const status of [{stopped:true, active_task:null}, {stopped:false, active_task:null}, {stopped:false, active_task:'id'}])
    assert.doesNotMatch(hint(status), /\bstop\b/i);
  const app = await readFile(new URL('./App.jsx', import.meta.url), 'utf8');
  assert.match(app, /\{!viewer && <View style=\{\[styles\.stopBar/);
  assert.match(app, /\{viewer && <Card colors=\{colors\}>[\s\S]{0,600}Open the demo[\s\S]{0,200}Request access/);
});

test('task labels are plain words and never invent an outcome', () => {
  assert.equal(taskState({state:'proposed'}), 'Awaiting approval');
  assert.equal(taskState({state:'unexpected'}), 'unexpected');
  assert.equal(taskReason({state:'cancelled', reason:'operator_stop'}), 'Operator stop');
  assert.equal(taskReason({state:'proposed', reason:'proposed'}), '');
  assert.match(taskTime({created:1798106400}, 'en-GB'), /Dec/);
});

test('the app has no default buttons, keeps Stop outside the scroll area and states its limits', async () => {
  const app = await readFile(new URL('./App.jsx', import.meta.url), 'utf8');
  const imported = app.match(/import \{([^}]+)\} from 'react-native';/)[1].split(',').map(name => name.trim());
  assert.ok(!imported.includes('Button'));
  assert.ok(app.indexOf('STOP simulator now') > app.indexOf('</ScrollView>'));
  assert.match(app, /Under development\. Software simulation only\. No physical robot is connected\./);
  assert.match(app, /No physical actuation is supported\./);
  assert.match(app, /This affects only the software simulator\./);
  for (const action of ['Sign in with Onesa', 'Create an Onesa account', 'Request administrator access', 'Recover account', 'Delete account', 'Privacy', 'Sign out'])
    assert.ok(app.includes(action), action);
});

test('the opening keeps the sign-in label the Android device check looks for', async () => {
  const [app, workflow] = await Promise.all([
    readFile(new URL('./App.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../.github/workflows/mobile-clients.yml', import.meta.url), 'utf8'),
  ]);
  const label = /grep -qi '([^']+)' "\$RUNNER_TEMP\/screen\.xml"/.exec(workflow)?.[1];
  assert.ok(label);
  const opening = app.slice(app.indexOf('<Opening '), app.indexOf('</Opening>'));
  assert.ok(opening.toLowerCase().includes(label));
});
