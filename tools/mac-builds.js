// Runs the Mac builds of open pull requests in the evening, when GitHub has Macs free.
// From 11 to 24 December 2026, builds started from 5 PM to 4 AM Jamaica time got a Mac 138 times
// out of 139, and at other hours 40 times out of 142. A build without a Mac waits 15 minutes and fails.
// Pull requests build for Windows straight away. .github/workflows/mac-builds.yml runs this in the
// evening: it starts a full build (Mac and Windows, so one run has every installer a release needs)
// of each open pull request that has no Mac installers yet.
//   GH_TOKEN=... GITHUB_REPOSITORY=owner/repo node tools/mac-builds.js [--dry-run]
'use strict';

// 5 PM to 4 AM in Jamaica, which is UTC-5 all year.
const goodHour = (date) => { const h = (date.getUTCHours() + 19) % 24; return h >= 17 || h < 4; };

const MAX_TRIES = 4; // evening builds of the same code, so a fault in it can't build for ever

const isMac = (job) => /\(macos-/.test(job.name);

// Whether to start a build, from the "Build installers" runs of the pull request's newest code,
// each with its jobs: [{ event, status, jobs: [{ name, conclusion }] }].
function needsMacBuild(runs) {
  if (runs.some((r) => r.status !== 'completed')) return false; // one is still going
  if (runs.some((r) => r.jobs.some((j) => isMac(j) && j.conclusion === 'success'))) return false;
  return runs.filter((r) => r.event === 'workflow_dispatch').length < MAX_TRIES;
}

async function main() {
  const dry = process.argv.includes('--dry-run');
  // GitHub can start a scheduled run hours late.
  if (!dry && !goodHour(new Date())) return console.log('Not a good hour for Mac builds: nothing started');
  const repo = process.env.GITHUB_REPOSITORY;
  const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${process.env.GH_TOKEN}`, 'User-Agent': 'msp-stageq-ci' };
  const call = async (url, opt = {}) => {
    const r = await fetch(`https://api.github.com/repos/${repo}/${url}`, { ...opt, headers });
    if (!r.ok) throw new Error(`${opt.method || 'GET'} ${url}: ${r.status} ${await r.text()}`);
    return r.status === 204 ? null : r.json();
  };
  for (const pr of await call('pulls?state=open&per_page=100')) {
    if (!pr.head.repo || pr.head.repo.full_name !== repo) continue; // only this repository's own branches
    const { workflow_runs: list } = await call(`actions/workflows/build.yml/runs?head_sha=${pr.head.sha}&per_page=100`);
    const runs = [];
    for (const r of list) runs.push({ event: r.event, status: r.status, jobs: (await call(`actions/runs/${r.id}/jobs?filter=all&per_page=100`)).jobs });
    const go = needsMacBuild(runs);
    console.log(`#${pr.number} ${pr.head.sha.slice(0, 7)}: ${go ? 'starting a build' : 'nothing to do'}`);
    if (go && !dry) await call('actions/workflows/build.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: pr.head.ref }) });
  }
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
module.exports = { goodHour, needsMacBuild, MAX_TRIES };
