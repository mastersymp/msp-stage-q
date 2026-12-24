// Runs the Mac builds of open pull requests in the evening, when GitHub has Macs free.
// From 11 to 24 December 2026, builds started from 5 PM to 4 AM Jamaica time got a Mac 138 times
// out of 139, and at other hours 40 times out of 142. A build without a Mac waits 15 minutes and fails.
// Pull requests build for Windows straight away. .github/workflows/mac-builds.yml runs this in the
// evening, for each open pull request without both Mac installers. The first time it starts a full
// build (Mac and Windows, so one run has every installer a release needs). After that it runs only
// what failed or got no Mac again, in the same run.
//   GH_TOKEN=... GITHUB_REPOSITORY=owner/repo node tools/mac-builds.js [--dry-run]
'use strict';

// 5 PM to 4 AM in Jamaica, which is UTC-5 all year.
const goodHour = (date) => { const h = (date.getUTCHours() + 19) % 24; return h >= 17 || h < 4; };

const MAX_TRIES = 4; // evening builds of the same code, so a fault in it can't build for ever

const isMac = (job) => /^build \(mac/.test(job.name);

// Whether a run made both Mac installers. A branch from before each installer had its own build
// has jobs named after the machine, such as "build (macos-15, dist:mac)", and each makes both.
function hasBothMacs(run) {
  const done = run.jobs.filter((j) => isMac(j) && j.conclusion === 'success').map((j) => j.name);
  return done.some((n) => n.startsWith('build (macos-')) || ['build (mac-x64)', 'build (mac-arm64)'].every((n) => done.includes(n));
}

// What to do, from the "Build installers" runs of the pull request's newest code, newest first, each
// with the jobs of all its attempts: [{ id, event, status, run_attempt, jobs: [{ name, conclusion }] }].
// Returns null (nothing), { build: true } (start a build) or { rerun: id } (run what failed again).
function nextStep(all) {
  // Never a tag's or main's run: running that again could publish a release.
  const runs = all.filter((r) => r.event === 'pull_request' || r.event === 'workflow_dispatch');
  if (runs.some((r) => r.status !== 'completed') || runs.some(hasBothMacs)) return null;
  // A run started by hand or in the evening counts even if its tests failed before any Mac build.
  const tried = runs.filter((r) => r.event === 'workflow_dispatch' || r.jobs.some(isMac));
  if (tried.reduce((n, r) => n + r.run_attempt, 0) >= MAX_TRIES) return null;
  return tried.length ? { rerun: tried[0].id } : { build: true };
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
    const text = await r.text(); // starting a build answers with nothing
    return text ? JSON.parse(text) : null;
  };
  for (const pr of await call('pulls?state=open&per_page=100')) {
    if (!pr.head.repo || pr.head.repo.full_name !== repo) continue; // only this repository's own branches
    const { workflow_runs: list } = await call(`actions/workflows/build.yml/runs?head_sha=${pr.head.sha}&per_page=100`);
    const runs = [];
    for (const r of list) if (r.head_branch === pr.head.ref) runs.push({ id: r.id, event: r.event, status: r.status, run_attempt: r.run_attempt, jobs: (await call(`actions/runs/${r.id}/jobs?filter=all&per_page=100`)).jobs });
    const step = nextStep(runs);
    console.log(`#${pr.number} ${pr.head.sha.slice(0, 7)}: ${!step ? 'nothing to do' : step.build ? 'starting a build' : `running what failed in ${step.rerun} again`}`);
    if (!step || dry) continue;
    if (step.build) await call('actions/workflows/build.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: pr.head.ref }) });
    else await call(`actions/runs/${step.rerun}/rerun-failed-jobs`, { method: 'POST' });
  }
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
module.exports = { goodHour, nextStep, MAX_TRIES };
