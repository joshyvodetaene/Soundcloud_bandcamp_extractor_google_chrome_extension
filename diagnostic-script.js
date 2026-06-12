// SoundCloud Page Diagnostic Script
// Run this in the Console on a SoundCloud playlist page to diagnose issues

console.log('=== SoundCloud Page Diagnostics ===\n');

// 1. Check URL
console.log('1. URL Check:');
console.log('   Current URL:', window.location.href);
console.log('   Is playlist page?', window.location.href.includes('/sets/') || window.location.href.includes('/playlist/'));
console.log('');

// 2. Count tracks
console.log('2. Track Detection:');
const trackSelectors = [
  'li[class*="trackItem"]',
  'div[class*="trackItem"]',
  'div[class*="track"]',
  'li[class*="track"]',
  '[data-testid="track-item"]',
  '[data-testid="track"]',
  '.sound__content',
  '.trackItem',
  'li.sound',
  'div.sound'
];

let trackCount = 0;
let workingSelector = '';
for (const selector of trackSelectors) {
  const elements = document.querySelectorAll(selector);
  if (elements.length > 0) {
    trackCount = elements.length;
    workingSelector = selector;
    break;
  }
}

console.log(`   Tracks found: ${trackCount}`);
console.log(`   Working selector: ${workingSelector || 'None found'}`);

if (trackCount > 0) {
  const firstTrack = document.querySelector(workingSelector);
  console.log('   First track classes:', firstTrack.className);
  console.log('   First track HTML (first 300 chars):', firstTrack.outerHTML.substring(0, 300));
}
console.log('');

// 3. Check for buy/links buttons
console.log('3. Buy/Links Button Detection:');
const allButtons = document.querySelectorAll('button, a[role="button"], a[class*="button"], [class*="btn"]');
const buyButtons = Array.from(allButtons).filter(btn => {
  const text = btn.textContent.toLowerCase();
  return text.includes('buy') || text.includes('links') || text.includes('more') || text.includes('purchase');
});

console.log(`   Potential buy/links buttons: ${buyButtons.length}`);
if (buyButtons.length > 0) {
  buyButtons.slice(0, 3).forEach((btn, i) => {
    console.log(`     ${i+1}. "${btn.textContent.trim()}" - class: ${btn.className}`);
  });
}
console.log('');

// 4. Check for Bandcamp links
console.log('4. Bandcamp Link Detection:');
const allLinks = document.querySelectorAll('a[href]');
const bandcampLinks = Array.from(allLinks).filter(link => 
  link.href && link.href.includes('bandcamp.com')
);

console.log(`   Bandcamp links on page: ${bandcampLinks.length}`);
if (bandcampLinks.length > 0) {
  bandcampLinks.slice(0, 5).forEach((link, i) => {
    console.log(`     ${i+1}. ${link.href}`);
    console.log(`        Parent: ${link.parentElement?.tagName} class="${link.parentElement?.className?.substring(0, 50)}"`);
  });
}
console.log('');

// 5. Check for iframes
console.log('5. Iframe Check:');
const iframes = document.querySelectorAll('iframe');
console.log(`   Iframes on page: ${iframes.length}`);
if (iframes.length > 0) {
  iframes.forEach((frame, i) => {
    console.log(`     ${i+1}. src: ${frame.src.substring(0, 100)}`);
  });
}
console.log('');

// 6. Summary
console.log('=== SUMMARY ===');
console.log(`Tracks detected: ${trackCount}`);
console.log(`Buy buttons found: ${buyButtons.length}`);
console.log(`Bandcamp links found: ${bandcampLinks.length}`);
console.log('');

if (trackCount === 0) {
  console.log('❌ PROBLEM: No tracks detected. SoundCloud DOM structure may have changed.');
  console.log('   ACTION: Share the console output so we can update selectors.');
} else if (buyButtons.length === 0) {
  console.log('❌ PROBLEM: No buy/links buttons detected.');
  console.log('   ACTION: Check if buttons have different text or structure.');
} else if (bandcampLinks.length === 0) {
  console.log('⚠️  WARNING: No Bandcamp links found on this page.');
  console.log('   ACTION: Manually check if tracks have Bandcamp links in their buy sections.');
} else {
  console.log('✅ All checks passed. Extension should be able to find links.');
  console.log('   If still not working, check for JavaScript errors or timing issues.');
}

console.log('\nCopy this entire diagnostic output and share it if you need help.');
