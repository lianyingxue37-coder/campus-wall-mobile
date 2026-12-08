/**
 * 将自定义 PNG 图标自动写入 Capacitor 生成的 Android / iOS 原生工程中
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const icon512 = path.join(ROOT, 'icons', 'icon-512.png');
const icon1024 = path.join(ROOT, 'icons', 'icon-1024.png');

function applyAndroidIcons() {
  const resDir = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
  if (!fs.existsSync(resDir)) return;
  const mipmaps = ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi'];
  for (const dir of mipmaps) {
    const targetDir = path.join(resDir, dir);
    if (!fs.existsSync(targetDir)) continue;
    for (const name of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      fs.copyFileSync(icon512, path.join(targetDir, name));
    }
  }
  // 移除 adaptive icon xml 以便各品牌安卓机统一展示高质量圆角 PNG 图标
  const anydpi = path.join(resDir, 'mipmap-anydpi-v26');
  if (fs.existsSync(anydpi)) {
    fs.rmSync(anydpi, { recursive: true, force: true });
  }
  console.log('Applied Android app icons.');
}

function applyIosIcons() {
  const appIconDir = path.join(ROOT, 'ios', 'App', 'App', 'Assets.xcassets', 'AppIcon.appiconset');
  if (!fs.existsSync(appIconDir)) return;
  const dest = path.join(appIconDir, 'AppIcon-512@2x.png');
  fs.copyFileSync(icon1024, dest);
  const contents = {
    images: [
      {
        filename: 'AppIcon-512@2x.png',
        idiom: 'universal',
        platform: 'ios',
        size: '1024x1024',
      },
    ],
    info: { author: 'xcode', version: 1 },
  };
  fs.writeFileSync(path.join(appIconDir, 'Contents.json'), JSON.stringify(contents, null, 2));
  console.log('Applied iOS AppIcon (1024x1024 universal).');
}

const target = process.argv[2] || 'all';
if (target === 'android' || target === 'all') applyAndroidIcons();
if (target === 'ios' || target === 'all') applyIosIcons();
