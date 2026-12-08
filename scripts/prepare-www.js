const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'www');

const FILES = ['index.html', 'manifest.webmanifest', 'sw.js'];
const DIRS = ['glass', 'styles', 'js', 'icons', 'profiles'];

function copyRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

for (const f of FILES) {
  copyRecursive(path.join(ROOT, f), path.join(OUT, f));
}
for (const d of DIRS) {
  copyRecursive(path.join(ROOT, d), path.join(OUT, d));
}

// 禁用 GitHub Pages Jekyll 解析，确保所有静态资源原样输出
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
console.log('Prepared www/ successfully.');
