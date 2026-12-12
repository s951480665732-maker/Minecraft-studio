// Правит сгенерированный Android-проект: альбомная ориентация, полный экран, без лишнего.
const fs = require('fs');
const path = require('path');
const manifest = path.join('android', 'app', 'src', 'main', 'AndroidManifest.xml');
let x = fs.readFileSync(manifest, 'utf8');
if (!x.includes('screenOrientation')) x = x.replace('<activity', '<activity\n            android:screenOrientation="sensorLandscape"');
fs.writeFileSync(manifest, x);

const styles = path.join('android', 'app', 'src', 'main', 'res', 'values', 'styles.xml');
if (fs.existsSync(styles)) {
  let s = fs.readFileSync(styles, 'utf8');
  if (!s.includes('windowFullscreen')) s = s.replace(/(<style name="AppTheme.NoActionBar"[^>]*>)/, '$1\n        <item name="android:windowFullscreen">true</item>\n        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>');
  fs.writeFileSync(styles, s);
}
console.log('android-setup: ok');
