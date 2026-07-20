const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const packageInfo = require('../package.json');

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', windowsHide: true });
    child.on('error', reject);
    child.on('exit', code => {
      if (code === 0) resolve();
      else reject(new Error(`${path.basename(command)} exited with code ${code}`));
    });
  });
}

function findRcedit() {
  const cacheRoot = path.join(process.env.LOCALAPPDATA || '', 'electron-builder', 'Cache', 'winCodeSign');
  if (!fs.existsSync(cacheRoot)) return null;

  const dirs = fs.readdirSync(cacheRoot, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => path.join(cacheRoot, entry.name));

  for (const dir of dirs) {
    const rcedit = path.join(dir, 'rcedit-x64.exe');
    if (fs.existsSync(rcedit)) return rcedit;
  }

  return null;
}

async function stampWindowsExe(context) {
  if (context.electronPlatformName !== 'win32') return;

  const rcedit = findRcedit();
  if (!rcedit) {
    throw new Error('Could not find rcedit-x64.exe in the electron-builder winCodeSign cache.');
  }

  const exePath = path.join(context.appOutDir, 'NESW.exe');
  const iconPath = path.join(context.packager.projectDir, 'build', 'icon.ico');
  const version = context.packager.appInfo.version;
  const description = 'NeverEatSoggyWaffles';
  const creator = packageInfo.author.name;
  const copyright = `2026 ${creator}.`;

  await run(rcedit, [
    exePath,
    '--set-version-string', 'FileDescription', description,
    '--set-version-string', 'ProductName', packageInfo.productName,
    '--set-version-string', 'CompanyName', creator,
    '--set-version-string', 'LegalCopyright', copyright,
    '--set-version-string', 'InternalName', 'NESW',
    '--set-version-string', 'OriginalFilename', 'NESW.exe',
    '--set-file-version', version,
    '--set-product-version', `${version}.0`,
    '--set-icon', iconPath,
  ]);
}

module.exports = stampWindowsExe;
module.exports.default = stampWindowsExe;
