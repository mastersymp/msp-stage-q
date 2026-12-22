// The Microsoft Store version of StageQ: the same app in a Store package (see store/README.md).
// The Store installs its updates, so the in-app updater is off there.
'use strict';

const path = require('path');
const fs = require('fs');

// MSP_STORE=1 shows the Store version's screens while developing; the installed app ignores it.
function isStore(isPackaged) {
  return !!process.windowsStore || (!isPackaged && process.env.MSP_STORE === '1');
}

// "...\WindowsApps\Name_1.2.3.0_x64__hash\app\StageQ.exe" -> "Name_hash", the name of the app's private folder.
function packageFamily(exePath) {
  const m = /[\\/]WindowsApps[\\/]([^\\/_]+)_[^\\/_]+_[^\\/_]*_[^\\/_]*_([^\\/_]+)[\\/]/i.exec(String(exePath || ''));
  return m ? `${m[1]}_${m[2]}` : null;
}

// Windows quietly keeps what a Store app writes under AppData\Roaming in the app's own folder. StageQ
// sees no difference, but File Explorer does: this gives the place where a file or folder really is.
function realPath(p, { exePath = process.execPath, env = process.env, exists = fs.existsSync } = {}) {
  const family = packageFamily(exePath);
  if (!family || !env.APPDATA || !env.LOCALAPPDATA) return p;
  const rel = path.win32.relative(env.APPDATA, p);
  if (!rel || rel.startsWith('..') || path.win32.isAbsolute(rel)) return p;
  const moved = path.win32.join(env.LOCALAPPDATA, 'Packages', family, 'LocalCache', 'Roaming', rel);
  return exists(moved) ? moved : p;
}

const UPDATES_URL = 'ms-windows-store://downloadsandupdates';

module.exports = { isStore, packageFamily, realPath, UPDATES_URL };
