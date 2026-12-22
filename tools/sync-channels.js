// Marks the GitHub releases to match channels.json: the stable version is the "latest"
// release, and every newer version is a pre-release (beta). Older versions are left alone.
// The download page and the app's update check both read these marks.
//   GH_TOKEN=... GITHUB_REPOSITORY=owner/repo node tools/sync-channels.js [--dry-run]
'use strict';
const { isNewer } = require('../src/updater');

// What has to change: [{ id, tag, body }], the stable version first so there is always a "latest".
function planChannels(releases, stable, latestTag) {
  const live = releases.filter((r) => !r.draft && /^v\d+\.\d+\.\d+$/.test(r.tag_name));
  const s = live.find((r) => r.tag_name === `v${stable}`);
  if (!s) throw new Error(`channels.json says ${stable} is stable, but there is no v${stable} release`);
  const out = [];
  if (s.prerelease || latestTag !== s.tag_name) out.push({ id: s.id, tag: s.tag_name, body: { prerelease: false, make_latest: 'true' } });
  for (const r of live) if (!r.prerelease && isNewer(r.tag_name, stable)) out.push({ id: r.id, tag: r.tag_name, body: { prerelease: true, make_latest: 'false' } });
  return out;
}

async function main() {
  const api = `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/releases`;
  const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${process.env.GH_TOKEN}`, 'User-Agent': 'msp-stageq-ci' };
  const call = async (url, opt = {}) => {
    const r = await fetch(url, { ...opt, headers });
    if (!r.ok) throw new Error(`${opt.method || 'GET'} ${url}: ${r.status} ${await r.text()}`);
    return r.json();
  };
  const releases = [];
  for (let page = 1; ; page++) {
    const list = await call(`${api}?per_page=100&page=${page}`);
    releases.push(...list);
    if (list.length < 100) break;
  }
  const latest = await call(`${api}/latest`);
  const plan = planChannels(releases, require('../channels.json').stable, latest.tag_name);
  if (!plan.length) console.log('Releases already match channels.json');
  for (const p of plan) {
    console.log(`${p.tag}: ${p.body.prerelease ? 'beta' : 'stable (latest)'}`);
    if (!process.argv.includes('--dry-run')) await call(`${api}/${p.id}`, { method: 'PATCH', body: JSON.stringify(p.body) });
  }
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
module.exports = { planChannels };
