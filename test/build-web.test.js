'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

test('builds StageQ GO with an offline copy of every file', () => {
  const root = path.join(__dirname, '..');
  execFileSync(process.execPath, [path.join(root, 'tools', 'build-web.js')], { cwd: root });
  const out = path.join(root, 'dist-web');
  const pkg = require('../package.json');
  const version = pkg.goVersion || pkg.version;
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.match(html, /manifest\.webmanifest/);
  assert.match(html, /apple-mobile-web-app-capable/);
  assert.ok(html.indexOf('web-platform.js') < html.indexOf('src="app.js"'), 'web platform loads before the app');
  assert.match(fs.readFileSync(path.join(out, 'web-platform.js'), 'utf8'), new RegExp(`WEB_VERSION = '${version.replace(/\./g, '\\.')}'`));
  assert.ok(!fs.existsSync(path.join(out, 'fixtures')), 'no lighting fixture library');
  const sw = fs.readFileSync(path.join(out, 'sw.js'), 'utf8');
  const files = JSON.parse(/const FILES = (\[.*\]);/.exec(sw)[1]);
  for (const f of files) if (f !== './') assert.ok(fs.existsSync(path.join(out, f)), `${f} exists`);
  for (const need of ['app.js', 'audio.js', 'style.css', 'index.html', 'manifest.webmanifest', 'phone.js', 'remote-core.js']) assert.ok(files.includes(need), need);
  const man = JSON.parse(fs.readFileSync(path.join(out, 'manifest.webmanifest'), 'utf8'));
  assert.strictEqual(man.display, 'standalone');
});
