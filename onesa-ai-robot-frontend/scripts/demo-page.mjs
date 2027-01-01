/** Builds the public demo page from the console page.
 *
 *  The demo is the console itself: same markup, same modules, same styles. The build
 *  copies the console modules next to the demo's own data source, so nothing at run
 *  time decides between sample and real data. This file only removes what belongs to
 *  an account (sign-in forms, session, sign-out, imports), adds the demo line and lets
 *  search engines list the page. The console itself stays out of search results.
 *  Every change must match exactly once, so a console edit cannot silently break it.
 */

/** Console modules copied unchanged into the demo folder. */
export const demoModules = ['app.js', 'inspection.js', 'overview.js', 'report.js', 'humanoid.js'];

// Only the packaged visual models may be fetched. The browser refuses any other
// connection from this page, including every Robot API address, and any form post.
// Both schemes are named because WebKit matches no address against a bare `*` host
// that has a port or path. The response header still limits connections to this site.
const policy = "connect-src https://*:*/models/nvidia/ http://*:*/models/nvidia/; form-action 'none'";
const address = 'https://robot.onesa.eu/demo';
const register = 'https://account.onesa.eu/register?product=robot&amp;platform=web&amp;audience=user';

const bar = `<aside class="demo-bar" aria-label="Demo"><p>Demo with sample data</p><nav aria-label="Leave the demo"><a href="/">Back to start</a><a class="demo-sign-in" href="/console">Sign in</a></nav></aside>`;
const dialog = `<dialog id="demo-account" class="demo-account" aria-labelledby="demo-account-title" aria-describedby="demo-account-reason"><h2 id="demo-account-title">This needs an account</h2><p id="demo-account-reason"></p><div class="demo-account-actions"><a class="button" href="/console">Sign in</a><a href="${register}">Create an Onesa account</a><button id="demo-account-close" type="button" class="secondary">Keep exploring</button></div></dialog>`;

export function demoPage(source) {
  let page = source;
  const change = (find, replacement, count = 1) => {
    const found = page.split(find).length - 1;
    if (found !== count) throw new Error(`Demo page: expected ${count} of ${JSON.stringify(find.slice(0, 80))}, found ${found}`);
    page = page.replaceAll(find, () => replacement);
  };
  // Replaces from an opening marker up to and including its closing marker.
  const cut = (from, to, replacement = '') => {
    const start = page.indexOf(from), end = page.indexOf(to, start);
    if (start < 0 || end < 0 || page.indexOf(from, start + 1) >= 0) throw new Error(`Demo page: cannot find one ${JSON.stringify(from)}`);
    page = page.slice(0, start) + replacement + page.slice(end + to.length);
  };

  change('<meta charset="utf-8">', `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}">`);
  // The same page also answers at /demo/ and /demo.html, so it names its one address.
  change('<meta name="robots" content="noindex,nofollow">', `<link rel="canonical" href="${address}">`);
  change('<title>Operator Console | Onesa Robot</title>', '<title>Robot inspection demo | Onesa Robot</title>');
  change('content="Protected Onesa Robot operator and administrator interface."', 'content="Try Onesa Robot in your browser with sample data: plan a simulated pump inspection, approve it, watch it run and read the report. No account needed."');
  change('<link rel="stylesheet" href="/theme.css">', '<link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/demo-app/demo.css">');
  change('<script type="module" src="/app.js"></script><script type="module" src="/humanoid.js"></script>', '<script type="module" src="/demo-app/app.js"></script><script type="module" src="/demo-app/humanoid.js"></script><script type="module" src="/demo-app/page.js"></script>');

  // Open on the workspace instead of the sign-in view.
  change('<body class="operator-shell" data-session="signed-out">', '<body class="operator-shell demo-shell" data-session="authenticated">');
  change('Skip to content</a><header class="site-header">', `Skip to content</a>${bar}<header class="site-header">`);
  cut('<section class="entry-visual"', '</section>');
  change('<a href="/">Robot product</a>', ''); // The demo line already leads back.
  change('<h1 id="console-title">Sign in to Robot</h1>', '<h1 id="console-title">Operator console</h1>');
  change('Use your approved operator account to open the development simulation.', 'Plan, supervise and review a synthetic pump inspection. No physical device is connected.');
  change('<div id="operator" hidden>', '<div id="operator">');
  change('<form id="reset-form"', '<form id="reset-form" hidden');

  // The demo has no sign-in form, session, sign-out or import. The console modules
  // look these elements up, so empty hidden placeholders stand in for them.
  cut('<p id="account-entry-fallback">', '</p>');
  cut('<section id="onesa-sign-in"', '</section>', '<div id="onesa-sign-in" hidden><span id="onesa-sign-in-button"></span></div>');
  cut('<form id="login-form"', '</form>', '<div id="login-form" hidden><span id="login-submit"></span></div>');
  change('JavaScript is required for secure operator sign-in.', 'The demo needs JavaScript. You can read about Robot on the first page.');
  cut('<section id="onesa-session"', '</section>');
  change('<button id="logout" class="secondary">Sign out</button>', '<span id="logout" hidden></span>');
  change('<details id="context-import">', '<details id="context-import" hidden>');

  // Approvals use the review checkbox. No password field exists on this page.
  const passwords = /<label for="[a-z-]+-password">[^<]*<\/label><input id="([a-z-]+-password)" type="password"[^>]*>/g;
  const removed = [...page.matchAll(passwords)].length;
  if (removed !== 5) throw new Error(`Demo page: expected 5 password confirmations, found ${removed}`);
  page = page.replace(passwords, '<input id="$1" type="hidden">');

  change('Onesa Robot is under development. Protected access is for authorized development and testing.', 'Onesa Robot is under development. This demo creates no account and sets no cookie. What you enter stays in this browser tab. Protected access is for authorized development and testing.');
  change('<a href="/api/v1/humanoid/model.urdf" download>Download reference URDF</a>', '<a href="/console" data-demo-account="Downloading the robot model file needs an account.">Download reference URDF</a>');
  change('</main><footer>', `</main>${dialog}<footer>`);

  if (/\/api\/|type="password"|<form[^>]*\saction=/.test(page)) throw new Error('Demo page: an API address, password field or form target is left');
  return page;
}
