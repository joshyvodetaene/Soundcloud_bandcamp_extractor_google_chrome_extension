// Extension Structure Verification Script
// Run: node verify-extension.js

const fs = require('fs');
const path = require('path');

const requiredFiles = [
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

const optionalFiles = [
  'README.md',
  '.gitignore',
  'package.json'
];

function verifyFile(filePath) {
  try {
    const stats = fs.statSync(filePath);
    return {
      exists: true,
      size: stats.size,
      error: null
    };
  } catch (error) {
    return {
      exists: false,
      size: 0,
      error: error.message
    };
  }
}

function verifyExtension() {
  console.log('🔍 Verifying Chrome Extension Structure\n');
  console.log('=' .repeat(50));
  
  let allRequiredPresent = true;
  let errors = [];
  
  // Check required files
  console.log('\n📋 Required Files:');
  requiredFiles.forEach(file => {
    const result = verifyFile(file);
    if (result.exists) {
      console.log(`  ✅ ${file} (${result.size} bytes)`);
    } else {
      console.log(`  ❌ ${file} - MISSING`);
      allRequiredPresent = false;
      errors.push(`${file} is missing`);
    }
  });
  
  // Check optional files
  console.log('\n📝 Optional Files:');
  optionalFiles.forEach(file => {
    const result = verifyFile(file);
    if (result.exists) {
      console.log(`  ✅ ${file} (${result.size} bytes)`);
    } else {
      console.log(`  ⚠️  ${file} - not found (optional)`);
    }
  });
  
  // Verify manifest.json
  console.log('\n🔧 Manifest Verification:');
  try {
    const manifestContent = fs.readFileSync('manifest.json', 'utf8');
    const manifest = JSON.parse(manifestContent);
    
    console.log(`  ✅ manifest_version: ${manifest.manifest_version}`);
    console.log(`  ✅ name: ${manifest.name}`);
    console.log(`  ✅ version: ${manifest.version}`);
    
    if (manifest.manifest_version !== 3) {
      console.log('  ⚠️  WARNING: Not using Manifest V3');
    }
    
    const requiredPermissions = ['activeTab', 'storage', 'scripting'];
    requiredPermissions.forEach(perm => {
      if (manifest.permissions && manifest.permissions.includes(perm)) {
        console.log(`  ✅ Permission: ${perm}`);
      } else {
        console.log(`  ❌ Missing permission: ${perm}`);
        allRequiredPresent = false;
        errors.push(`Missing permission: ${perm}`);
      }
    });
    
    if (manifest.host_permissions && manifest.host_permissions.includes('https://soundcloud.com/*')) {
      console.log('  ✅ Host permission: https://soundcloud.com/*');
    } else {
      console.log('  ❌ Missing host permission for SoundCloud');
      allRequiredPresent = false;
      errors.push('Missing host permission for SoundCloud');
    }
    
  } catch (error) {
    console.log(`  ❌ Manifest error: ${error.message}`);
    allRequiredPresent = false;
    errors.push(`Manifest error: ${error.message}`);
  }
  
  // Summary
  console.log('\n' + '='.repeat(50));
  if (allRequiredPresent) {
    console.log('✅ Extension structure is VALID');
    console.log('\n📦 Next steps:');
    console.log('  1. Open chrome://extensions/');
    console.log('  2. Enable "Developer mode"');
    console.log('  3. Click "Load unpacked"');
    console.log('  4. Select this directory');
    console.log('  5. Navigate to a SoundCloud playlist to test');
  } else {
    console.log('❌ Extension structure is INVALID');
    console.log('\n🔧 Fix the following errors:');
    errors.forEach(error => console.log(`  - ${error}`));
  }
  console.log('\n');
}

// Run verification
verifyExtension();
