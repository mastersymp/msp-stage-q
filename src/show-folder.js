// Show folders: a show file with copies of all its audio beside it, in an "Audio" folder.
// Copying the audio there keeps the whole show on one (fast, local) drive, and lets the
// folder be moved to another computer or a USB stick and still open with every song.
'use strict';

const fs = require('fs/promises');
const path = require('path');

const AUDIO_DIR = 'Audio';

const isInside = (file, dir) => {
  const rel = path.relative(dir, file);
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
};

async function statOrNull(p) {
  try { return await fs.stat(p); } catch { return null; }
}

// A copy we made earlier: same size, and we give copies the original's modified time.
const sameFile = (a, b) => a && b && a.size === b.size && Math.abs(a.mtimeMs - b.mtimeMs) < 2000;

function audioFiles(show) {
  return [...new Set((show?.cues || []).filter((c) => c && c.type === 'audio' && c.file && typeof c.file === 'string').map((c) => c.file))];
}

// Copy every audio file the show uses into `<showDir>/Audio`. Files already in that folder
// are left alone; a file copied on an earlier save is not copied again. Two different songs
// with the same file name get "Name (2).wav". Returns { map: {oldPath: newPath}, copied,
// reused, missing: [paths] }. `onProgress(done, total, name)` is called before each copy.
// With { move: true } each song is moved instead (its original is gone afterwards); a song
// that already has an identical copy in the folder keeps its original. `allowed(path)` says whether
// a song may be looked at (see network-files.js); one that may not counts as missing.
async function collectAudio(show, showDir, onProgress, { move = false, allowed = async () => true } = {}) {
  const audioDir = path.join(showDir, AUDIO_DIR);
  const files = audioFiles(show);
  const map = {}; const missing = [];
  let copied = 0, reused = 0; // `copied` counts moved songs too when moving
  const taken = new Map(); // lower-case dest name -> source, for names used in this save
  const todo = files.filter((f) => !isInside(f, audioDir));
  if (todo.length) await fs.mkdir(audioDir, { recursive: true });
  for (let i = 0; i < todo.length; i++) {
    const src = todo[i];
    const st = (await allowed(src)) ? await statOrNull(src) : null;
    if (!st || !st.isFile()) { missing.push(src); continue; }
    const ext = path.extname(src), stem = path.basename(src, ext);
    let dest = null;
    for (let n = 1; n < 1000 && !dest; n++) {
      const name = n === 1 ? `${stem}${ext}` : `${stem} (${n})${ext}`;
      const key = name.toLowerCase();
      if (taken.has(key) && taken.get(key) !== src) continue;
      const cand = path.join(audioDir, name);
      const there = await statOrNull(cand);
      if (!there) { dest = cand; break; }
      if (sameFile(there, st)) { dest = cand; reused++; taken.set(key, src); map[src] = dest; break; }
    }
    if (!dest) { missing.push(src); continue; }
    taken.set(path.basename(dest).toLowerCase(), src);
    if (map[src]) continue; // reused an earlier copy
    if (onProgress) onProgress(i, todo.length, path.basename(src));
    if (move) {
      try { await fs.rename(src, dest); } catch (e) {
        if (e.code !== 'EXDEV') throw e;
        await copyKeepingDate(src, dest, st); // another drive: copy, then remove the original
        await fs.unlink(src);
      }
    } else await copyKeepingDate(src, dest, st);
    map[src] = dest;
    copied++;
  }
  return { map, copied, reused, missing };
}

async function copyKeepingDate(src, dest, st) {
  const tmp = `${dest}.copying`;
  await fs.copyFile(src, tmp);
  await fs.utimes(tmp, st.atime, st.mtime);
  await fs.rename(tmp, dest);
}

function applyMap(show, map) {
  for (const c of show?.cues || []) if (c && c.type === 'audio' && map[c.file]) c.file = map[c.file];
  return show;
}

// When a show folder has moved (another computer, another drive), its cues still point at
// the old place. Find each missing song in `<showDir>/Audio` by file name and point the cue
// there. Returns the number of cues fixed.
async function relinkFromFolder(show, showDir, { allowed = async () => true } = {}) {
  if (!show || !show.audioFolder || !showDir) return 0;
  const audioDir = path.join(showDir, AUDIO_DIR);
  let fixed = 0;
  for (const c of show.cues || []) {
    if (!c || c.type !== 'audio' || !c.file) continue;
    if ((await allowed(c.file)) && (await statOrNull(c.file))) continue;
    const name = String(c.file).split(/[\\/]/).pop();
    const cand = path.join(audioDir, name);
    if (name && (await statOrNull(cand))) { c.file = cand; fixed++; }
  }
  return fixed;
}

// Where a new show is saved: in a folder named after the show, inside the place picked.
// "/Shows/Gig.stageq" -> "/Shows/Gig/Gig.stageq". If the place picked is already a folder
// with the show's name, don't make another one inside it.
function projectPath(picked) {
  const ext = path.extname(picked).toLowerCase() === '.stageq' ? '' : '.stageq';
  const name = path.basename(picked) + ext;
  const stem = path.basename(name, '.stageq');
  const dir = path.dirname(picked);
  return path.basename(dir) === stem ? path.join(dir, name) : path.join(dir, stem, name);
}

module.exports = { AUDIO_DIR, projectPath, collectAudio, applyMap, relinkFromFolder, audioFiles };
