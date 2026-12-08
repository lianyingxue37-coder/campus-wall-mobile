/**
 * 根据语义化版本标签（如 v1.0.1）自动同步 Android build.gradle 中的 versionName 与 versionCode
 * 避免新版本 APK 因 versionCode 未递增而被安卓系统拒绝覆盖安装
 */
const fs = require('fs');
const path = require('path');

const rawTag = process.argv[2] || 'v1.0.1';
const match = String(rawTag).match(/(\d+)\.(\d+)\.(\d+)/);
const major = match ? Number(match[1]) : 1;
const minor = match ? Number(match[2]) : 0;
const patch = match ? Number(match[3]) : 1;

const versionName = `${major}.${minor}.${patch}`;
const versionCode = major * 10000 + minor * 100 + patch;

const gradlePath = path.resolve(__dirname, '..', 'android', 'app', 'build.gradle');
if (!fs.existsSync(gradlePath)) {
  console.log('android/app/build.gradle not found, skipping version sync.');
  process.exit(0);
}

let content = fs.readFileSync(gradlePath, 'utf8');
content = content.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
content = content.replace(/versionName\s+"[^"]+"/, `versionName "${versionName}"`);
fs.writeFileSync(gradlePath, content, 'utf8');
console.log(`Synced Android version -> versionName=${versionName}, versionCode=${versionCode}`);
