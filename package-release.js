// Package the extension for Chrome Web Store submission
// Run: node package-release.js
// Output: soundcloud-bandcamp-extractor-vX.X.X.zip
//
// The ZIP is created using PowerShell (Compress-Archive) on Windows,
// or the system's built-in zip command on macOS/Linux.
// No npm dependencies required.

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const manifest = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));
const version = manifest.version;
const zipName = `soundcloud-bandcamp-extractor-v${version}.zip`;

// Files to include in the ZIP (for Chrome Web Store)
// Excludes: node_modules, .git, dev scripts, README images, test files
const files = [
  'manifest.json',
  'popup/popup.html',
  'popup/popup.js',
  'popup/popup.css',
  'content/content.js',
  'background/background.js',
  'icons/icon16.png',
  'icons/icon48.png',
  'icons/icon128.png'
];

// Check all files exist
console.log('🔍 Checking release files...');
const missing = files.filter(f => !fs.existsSync(f));
if (missing.length > 0) {
  console.error('❌ Missing files:', missing.join(', '));
  process.exit(1);
}
console.log(`✅ All ${files.length} files present`);

// Remove old ZIP if exists
if (fs.existsSync(zipName)) {
  fs.unlinkSync(zipName);
  console.log(`🗑️  Removed old ${zipName}`);
}

// Create ZIP package
console.log(`\n📦 Creating ${zipName}...`);

try {
  const isWin = process.platform === 'win32';
  
  if (isWin) {
    // Windows: use PowerShell Compress-Archive
    const fileList = files.map(f => `'${f}'`).join(', ');
    const cmd = `powershell -NoProfile -Command "Compress-Archive -Path ${fileList} -DestinationPath '${zipName}' -Force"`;
    execSync(cmd, { stdio: 'pipe' });
  } else {
    // macOS/Linux: use zip command
    execSync(`zip -r "${zipName}" ${files.join(' ')}`, { stdio: 'pipe' });
  }
  
  // Verify
  const stats = fs.statSync(zipName);
  console.log(`✅ Created: ${zipName} (${(stats.size / 1024).toFixed(1)} KB)`);
  console.log(`   Files: ${files.length}`);
  
  // Print summary
  console.log('\n📋 Package contents:');
  let totalSize = 0;
  files.forEach(f => {
    const s = fs.statSync(f).size;
    totalSize += s;
    console.log(`   ${(s / 1024).toFixed(1).padStart(7)} KB  ${f}`);
  });
  console.log(`   ${'-'.repeat(20)}`);
  console.log(`   ${(totalSize / 1024).toFixed(1).padStart(7)} KB  total (uncompressed)`);
  
  console.log('\n✅ Ready for Chrome Web Store!');
  console.log(`   File: ${zipName}`);
  
} catch (err) {
  console.error('❌ Failed to create ZIP:', err.message);
  console.log('\n📝 Alternative: ZIP the files manually:');
  console.log(`   1. Select: ${files.join(', ')}`);
  console.log(`   2. Right-click → "Compress to ZIP"`);
  console.log(`   3. Rename to: ${zipName}`);
  process.exit(1);
}
