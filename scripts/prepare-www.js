const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'www');
const IS_NATIVE = process.argv.includes('--native');

const WEB_FILES = ['index.html', 'app.html', 'admin.html', 'manifest.webmanifest', 'admin-manifest.webmanifest', 'sw.js'];
const DIRS = ['glass', 'styles', 'js', 'icons', 'profiles'];

function copyRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (IS_NATIVE && (entry === 'landing.css' || entry === 'landing.js' || entry === 'admin.css' || entry === 'admin.js' || entry === 'poster-bg.png' || entry === 'campuswall-poster.png')) continue;
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

if (IS_NATIVE) {
  // 原生 Android APK / iOS IPA 直接将纯正移动端 app.html 作为入口 index.html
  copyRecursive(path.join(ROOT, 'app.html'), path.join(OUT, 'index.html'));
  copyRecursive(path.join(ROOT, 'manifest.webmanifest'), path.join(OUT, 'manifest.webmanifest'));
} else {
  for (const f of WEB_FILES) {
    copyRecursive(path.join(ROOT, f), path.join(OUT, f));
  }
}

for (const d of DIRS) {
  if (IS_NATIVE && d === 'profiles') continue;
  copyRecursive(path.join(ROOT, d), path.join(OUT, d));
}

fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
console.log(`Prepared www/ successfully (${IS_NATIVE ? 'native-app' : 'web-site'} mode).`);
