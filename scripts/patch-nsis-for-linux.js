// electron-builder extracts the NSIS uninstaller with Wine on Linux. Its pure-JS
// reader (used on macOS) works everywhere, so use it on Linux too: no Wine needed.
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '..', 'node_modules', 'app-builder-lib', 'out', 'targets', 'nsis', 'NsisTarget.js');
const src = fs.readFileSync(file, 'utf8');
const from = 'if ((0, macosVersion_1.isMacOsCatalina)()) {';
const to = 'if ((0, macosVersion_1.isMacOsCatalina)() || process.platform === "linux") {';
if (src.includes(to)) console.log('NSIS patch already applied');
else if (src.includes(from)) { fs.writeFileSync(file, src.replace(from, to)); console.log('NSIS patch applied'); }
else console.warn('NSIS patch: pattern not found, Wine may be required');
