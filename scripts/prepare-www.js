const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'www');
const IS_NATIVE = process.argv.includes('--native');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

const WEB_FILES = ['index.html', 'app.html', 'admin.html', 'manifest.webmanifest', 'admin-manifest.webmanifest', 'sw.js'];
const DIRS = ['glass', 'styles', 'js', 'icons', 'profiles', 'lab'];

const NATIVE_SKIP_FILES = new Set([
  'landing.css',
  'landing.js',
  'admin.css',
  'admin.js',
  'admin-invites.js',
  'admin-redeem.js',
  'admin-moderation.js',
  'poster-bg.png',
  'campuswall-poster.png',
  'icon-1024.png',
  'icon-512.png',
  'paperplane.ico',
]);

function copyRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (IS_NATIVE && NATIVE_SKIP_FILES.has(entry)) continue;
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

/**
 * 构建期将 app.html 中按序加载的 defer JS 脚本合并为单个 www/js/app.bundle.js，
 * 将首屏 JS HTTP 请求合并为 1 个，显著提升校园弱网冷启动速度（保留 qrcode-generator.js 按需懒加载）。
 */
function bundleAppScripts(htmlOutPath) {
  if (!fs.existsSync(htmlOutPath)) return;
  const html = fs.readFileSync(htmlOutPath, 'utf8');
  const scriptRe = /^[ \t]*<script\s+defer\s+src="((?:glass|js)\/[^"?]+\.js)(?:\?[^"]*)?"\s*><\/script>[ \t]*\r?\n?/gm;
  const sources = [];
  let firstMatchIndex = -1;
  let match;
  while ((match = scriptRe.exec(html)) !== null) {
    if (firstMatchIndex === -1) firstMatchIndex = match.index;
    sources.push(match[1]);
  }
  if (sources.length < 2) return;

  const chunks = [];
  for (const rel of sources) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) {
      throw new Error(`Missing script during bundle: ${rel}`);
    }
    const raw = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
    chunks.push(`/* === ${rel} === */\n${raw}\n;`);
  }

  const bundleRel = 'js/app.bundle.js';
  const bundleOut = path.join(OUT, bundleRel);
  fs.mkdirSync(path.dirname(bundleOut), { recursive: true });
  fs.writeFileSync(bundleOut, chunks.join('\n'), 'utf8');

  let replaced = false;
  const nextHtml = html.replace(scriptRe, () => {
    if (!replaced) {
      replaced = true;
      return `  <script defer src="${bundleRel}?v=${PKG.version}"></script>\n`;
    }
    return '';
  });
  fs.writeFileSync(htmlOutPath, nextHtml, 'utf8');
  const bundleKB = (Buffer.byteLength(chunks.join('\n'), 'utf8') / 1024).toFixed(1);
  console.log(`Bundled ${sources.length} app scripts -> www/${bundleRel} (${bundleKB} KB)`);

  // 在构建产物 www/sw.js 中预缓存单包 app.bundle.js，保障弱网/离线秒开
  const swOut = path.join(OUT, 'sw.js');
  if (fs.existsSync(swOut)) {
    const swText = fs.readFileSync(swOut, 'utf8');
    // 合并后只替换主入口和已打包的分模块。首页和管理页仍共用的脚本保留。
    const packed = new Set(sources);
    const entry = './' + bundleRel + '?v=' + PKG.version;
    const next = swText.replace("'campus-wall-source-v", "'campus-wall-bundle-v").replace(/^([ \t]*)'\.\/(js\/app\/[\w.-]+\.js)\?v=([^'\r\n]+)',[ \t]*(\r?\n)/gm,
      (line, indent, rel, version, eol) => {
        if (!packed.has(rel)) return line;
        if (version !== PKG.version) throw new Error('SW 脚本版本不一致: ' + rel);
        return rel === 'js/app/main.js' ? indent + "'" + entry + "'," + eol : '';
      });
    if (!next.includes("'campus-wall-bundle-v" + PKG.version + "'") || !next.includes("'" + entry + "'") || !nextHtml.includes('src="' + entry.slice(2) + '"')) {
      throw new Error('打包后的入口未与离线清单对齐');
    }
    fs.writeFileSync(swOut, next, 'utf8');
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
  if (IS_NATIVE && (d === 'profiles' || d === 'lab')) continue;
  copyRecursive(path.join(ROOT, d), path.join(OUT, d));
}

bundleAppScripts(path.join(OUT, IS_NATIVE ? 'index.html' : 'app.html'));

fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
console.log(`Prepared www/ successfully (${IS_NATIVE ? 'native-app' : 'web-site'} mode).`);
