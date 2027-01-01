// Colours and plain-language labels for the operator screens. No authority lives here:
// every permission still comes from the operator snapshot (operator.mjs).
export const openingTheme = {ink:'#07191D', accent:'#5EEAD4', onAccent:'#042F2B', text:'#F1FAF9', soft:'#CFE3E1'};

export const palettes = {
  light:{canvas:'#F2F6F7', surface:'#FFFFFF', text:'#10263E', muted:'#4A5F72', border:'#CFDBE2',
    accent:'#0F766E', onAccent:'#FFFFFF', stop:'#A32222', onStop:'#FFFFFF', quiet:'#E3ECEE',
    error:'#8F2A26', errorSurface:'#FDECEA', success:'#12603A', successSurface:'#E6F4EC'},
  dark:{canvas:'#0A181E', surface:'#12262E', text:'#E9F3F4', muted:'#A9BFC6', border:'#2C4650',
    accent:'#5EEAD4', onAccent:'#042F2B', stop:'#C23030', onStop:'#FFFFFF', quiet:'#1D3640',
    error:'#FFB4AB', errorSurface:'#3A1D1C', success:'#8FE3B5', successSurface:'#12332A'},
};

// A viewer is told that another person's task runs, without its ID. An API without
// this field always sends the ID.
const isRunning = status => status.active ?? Boolean(status.active_task);

export function simulatorTitle({available, observation}) {
  if (!available || !observation) return 'Observation unavailable';
  if (observation.status.stopped) return 'Simulator stopped';
  return isRunning(observation.status) ? 'Observing running simulation' : 'Simulator ready';
}

export function simulatorHint({available, observation, account, canReset}) {
  if (!available || !observation) return 'Simulation controls are locked until a current observation arrives.';
  const viewer = account?.role === 'viewer';
  if (observation.status.stopped) return viewer ? 'An operator can reset it. Earlier tasks never resume.'
    : canReset ? 'Reset the Stop to run another check. Earlier tasks never resume.'
    : 'Reset is available once every task has ended.';
  if (viewer) return isRunning(observation.status) ? 'An operator is running a check. You can watch it here.'
    : 'You can watch the simulator here. An operator runs the checks.';
  if (isRunning(observation.status)) return 'Keep the app open. A task without supervision stops by itself.';
  return 'Propose a check, review it, then approve it.';
}

const states = {proposed:'Awaiting approval', running:'Running', completed:'Completed', cancelled:'Cancelled'};
export const taskState = task => states[task.state] || task.state;
export const roleName = role => ({viewer:'Viewer', operator:'Operator', administrator:'Administrator'})[role] || role;

export function taskReason(task) {
  const words = task.reason.replaceAll('_', ' ').trim();
  // The state already says "proposed" or "running", so a repeated reason adds nothing.
  if (!words || words === task.state) return '';
  return words[0].toUpperCase() + words.slice(1);
}

export function taskTime(task, locale) {
  const value = new Date(task.created * 1000);
  return Number.isNaN(value.getTime()) ? '' :
    value.toLocaleString(locale, {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});
}
