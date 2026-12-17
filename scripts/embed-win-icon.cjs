const path = require('node:path');
const { rcedit } = require('rcedit');
const pkg = require('../package.json');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exePath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const iconPath = path.resolve(context.packager.projectDir, 'build', 'icon.ico');
  await rcedit(exePath, {
    icon: iconPath,
    'version-string': {
      ProductName: 'LexiNote',
      FileDescription: 'LexiNote — 跨领域专业名词大白话词典',
      OriginalFilename: 'LexiNote.exe',
      InternalName: 'LexiNote',
    },
    'file-version': pkg.version,
    'product-version': pkg.version,
  });
  console.log('[afterPack] Embedded LexiNote icon and version metadata into', exePath);
};
