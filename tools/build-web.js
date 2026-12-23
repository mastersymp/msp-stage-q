// Builds StageQ GO (the home-screen web app) into dist-web/.
//   node tools/build-web.js
// The app is the same renderer/ code as the computer app, run with web-platform.js in place
// of Electron. dist-web/ is published to the download site under /app/.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const src = path.join(root, 'renderer');
const out = path.join(root, 'dist-web');
// StageQ GO has its own version number ("goVersion"), so a fix only for the tablet app can
// ship without a new computer release. Falls back to the computer app's version.
const pkg = require(path.join(root, 'package.json'));
const version = pkg.goVersion || pkg.version;

// The fixture library and the diagnostic show are only for lighting, which the tablet app doesn't have.
const SKIP = new Set(['fixtures', 'diagnostic', 'package.json']);

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const files = [];
function copy(from, rel = '') {
  for (const ent of fs.readdirSync(from, { withFileTypes: true })) {
    if (!rel && SKIP.has(ent.name)) continue;
    const r = rel ? `${rel}/${ent.name}` : ent.name;
    if (ent.isDirectory()) { fs.mkdirSync(path.join(out, r), { recursive: true }); copy(path.join(from, ent.name), r); } else {
      fs.copyFileSync(path.join(from, ent.name), path.join(out, r));
      files.push(r);
    }
  }
}
copy(src);
// The phone Perform screen (renderer/phone.js) shares the Remote's timing helpers.
fs.copyFileSync(path.join(root, 'remote', 'core.js'), path.join(out, 'remote-core.js'));
files.push('remote-core.js');

// Version into the web platform file.
const wp = path.join(out, 'web-platform.js');
fs.writeFileSync(wp, fs.readFileSync(wp, 'utf8').replace('__STAGEQ_VERSION__', version));

// Home-screen app bits: manifest, icons, iOS meta tags.
fs.copyFileSync(path.join(root, 'build', 'icon.png'), path.join(out, 'icon-512.png'));
fs.copyFileSync(path.join(src, 'brand', 'icon-256.png'), path.join(out, 'icon-256.png'));
files.push('icon-512.png', 'icon-256.png');
fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify({
  name: 'MSP StageQ GO', short_name: 'StageQ GO', description: 'Audio cue playback for shows on a tablet, and a Remote for StageQ on your computer.',
  start_url: './', scope: './', display: 'standalone', orientation: 'any', background_color: '#0e0e0b', theme_color: '#0e0e0b',
  icons: [{ src: 'icon-256.png', sizes: '256x256', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }],
}, null, 1));
files.push('manifest.webmanifest');
// Asked with no cache by Check for updates, so it's not in the offline copy.
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ version }));

let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
html = html.replace('<title>MSP StageQ</title>', `<title>MSP StageQ</title>
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="StageQ GO" />
  <meta name="theme-color" content="#0e0e0b" />
  <link rel="manifest" href="manifest.webmanifest" />
  <link rel="apple-touch-icon" href="icon-256.png" />
  <link rel="icon" href="icon-256.png" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="MSP StageQ" />
  <meta property="og:url" content="https://mastersymp.github.io/msp-stage-q/app/" />
  <meta property="og:title" content="MSP StageQ GO" />
  <meta property="og:description" content="Audio cue playback for shows on a tablet or phone, and a Remote for StageQ on your computer." />
  <meta property="og:image" content="https://mastersymp.github.io/msp-stage-q/assets/og-image.jpg" />
  <meta property="og:image:secure_url" content="https://mastersymp.github.io/msp-stage-q/assets/og-image.jpg" />
  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="MSP StageQ logo" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="MSP StageQ GO" />
  <meta name="twitter:description" content="Audio cue playback for shows on a tablet or phone, and a Remote for StageQ on your computer." />
  <meta name="twitter:image" content="https://mastersymp.github.io/msp-stage-q/assets/og-image.jpg" />`);
// Web pages may reach the computer's remote page and service worker; Electron's stricter policy stays in the desktop app.
// Branding: StageQ GO (no lighting, so no "Lighting" in the tagline).
html = html.replace('<b>STAGE<em>Q</em></b><span>PLAYBACK · LIGHTING · TIMECODE</span>', '<b>STAGE<em>Q</em> GO</b><span>PLAYBACK · REMOTE</span>');
html = html.split('<span class="mword">STAGE<em>Q</em></span>').join('<span class="mword">STAGE<em>Q</em><span class="go-tag">GO</span></span>');
html = html.replace('title="MSP StageQ"', 'title="MSP StageQ GO"');
html = html.replace(/<meta http-equiv="Content-Security-Policy" content="[^"]*" \/>/, `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self'" />`);
fs.writeFileSync(path.join(out, 'index.html'), html);

// Service worker: keeps every file of this version on the tablet so the app opens with no network.
const hash = crypto.createHash('sha256');
for (const f of files.sort()) hash.update(f).update(fs.readFileSync(path.join(out, f)));
const cacheName = `stageq-${version}-${hash.digest('hex').slice(0, 10)}`;
fs.writeFileSync(path.join(out, 'sw.js'), `// Generated by tools/build-web.js
const CACHE = ${JSON.stringify(cacheName)};
const FILES = ${JSON.stringify(['./', ...files])};
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
`);
console.log(`Built StageQ GO ${version} into dist-web/ (${files.length} files, cache ${cacheName})`);
