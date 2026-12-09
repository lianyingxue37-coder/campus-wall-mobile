const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const iconPath = path.join(ROOT, 'icons', 'icon-180.png');
const outDir = path.join(ROOT, 'profiles');
const outPath = path.join(outDir, 'CampusWall-iOS-WebClip.mobileconfig');

const iconBase64 = fs.readFileSync(iconPath).toString('base64');
const targetUrl = 'https://lianyingxue37-coder.github.io/campus-wall-mobile/app.html';

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>FullScreen</key>
      <true/>
      <key>Icon</key>
      <data>${iconBase64}</data>
      <key>IgnoreManifestScope</key>
      <true/>
      <key>IsRemovable</key>
      <true/>
      <key>Label</key>
      <string>青柚校园墙</string>
      <key>PayloadDescription</key>
      <string>安装青柚校园墙全屏应用图标至 iPhone 主屏幕</string>
      <key>PayloadDisplayName</key>
      <string>青柚校园墙 WebClip</string>
      <key>PayloadIdentifier</key>
      <string>com.qingyou.campuswall.webclip</string>
      <key>PayloadType</key>
      <string>com.apple.webClip.managed</string>
      <key>PayloadUUID</key>
      <string>8C4A3B21-6E12-4F55-9A11-7D01A822E401</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
      <key>Precomposed</key>
      <true/>
      <key>URL</key>
      <string>${targetUrl}</string>
    </dict>
  </array>
  <key>PayloadDescription</key>
  <string>青柚校园墙（Apple HIG × Liquid Glass 手机版）官方免签名 iOS 主屏幕应用描述文件。安装后可在主屏幕全屏原生体验，随时可长按删除。</string>
  <key>PayloadDisplayName</key>
  <string>青柚校园墙 · iOS 安装描述文件</string>
  <key>PayloadIdentifier</key>
  <string>com.qingyou.campuswall.profile</string>
  <key>PayloadOrganization</key>
  <string>CampusWall Open Source</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>4F91D207-9E88-4C30-B7E2-119A8C65B902</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>
`;

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outPath, xml, 'utf8');
console.log(`Generated ${outPath}`);
