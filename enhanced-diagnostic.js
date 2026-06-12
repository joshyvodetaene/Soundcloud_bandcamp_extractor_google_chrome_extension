// Enhanced SoundCloud Diagnostic - Shows FULL track element details
// Paste this into the console on a SoundCloud playlist page

(function() {
  console.log('=== ENHANCED SOUNDCLOUD DIAGNOSTIC ===\n');

  // 1. URL
  console.log('1. URL:', window.location.href);
  console.log('');

  // 2. Find first track element
  const trackSelectors = [
    'div[class*="trackItem"]',
    'li[class*="trackItem"]',
    'div[class*="track"]',
    'li[class*="track"]'
  ];

  let firstTrack = null;
  let workingSelector = '';

  for (const selector of trackSelectors) {
    const elements = document.querySelectorAll(selector);
    if (elements.length > 0) {
      firstTrack = elements[0];
      workingSelector = selector;
      break;
    }
  }

  if (!firstTrack) {
    console.log('❌ No track elements found!');
    console.log('\n=== END DIAGNOSTIC ===');
    return;
  }

  console.log('2. First Track Element:');
  console.log(`   Selector: ${workingSelector}`);
  console.log(`   Classes: ${firstTrack.className}`);
  console.log('');

  // 3. Show FULL outerHTML (not truncated)
  console.log('3. FULL outerHTML (2000 chars):');
  console.log(firstTrack.outerHTML.substring(0, 2000));
  console.log('');

  // 4. Show ALL data attributes on the track element
  console.log('4. Data attributes on track element:');
  const dataAttrs = Array.from(firstTrack.attributes).filter(attr => 
    attr.name.startsWith('data-')
  );
  if (dataAttrs.length > 0) {
    dataAttrs.forEach(attr => {
      console.log(`   ${attr.name} = "${attr.value.substring(0, 200)}"`);
    });
  } else {
    console.log('   No data-* attributes found on track element');
  }
  console.log('');

  // 5. Show ALL child elements with their attributes
  console.log('5. Child elements (first 10):');
  Array.from(firstTrack.children).slice(0, 10).forEach((child, i) => {
    console.log(`   ${i+1}. <${child.tagName.toLowerCase()}> class="${child.className.substring(0, 50)}"`);
    const childDataAttrs = Array.from(child.attributes).filter(attr => 
      attr.name.startsWith('data-')
    );
    if (childDataAttrs.length > 0) {
      childDataAttrs.forEach(attr => {
        console.log(`      data: ${attr.name}="${attr.value.substring(0, 100)}"`);
      });
    }
  });
  console.log('');

  // 6. Show ALL links within the track element
  console.log('6. All <a> tags within track element:');
  const trackLinks = firstTrack.querySelectorAll('a[href]');
  console.log(`   Found ${trackLinks.length} links:`);
  Array.from(trackLinks).slice(0, 5).forEach((link, i) => {
    console.log(`   ${i+1}. href="${link.href}"`);
    console.log(`      text: "${link.textContent.trim().substring(0, 100)}"`);
    console.log(`      class: "${link.className.substring(0, 50)}"`);
    
    const linkDataAttrs = Array.from(link.attributes).filter(attr => 
      attr.name.startsWith('data-')
    );
    if (linkDataAttrs.length > 0) {
      linkDataAttrs.forEach(attr => {
        console.log(`      data: ${attr.name}="${attr.value.substring(0, 80)}"`);
      });
    }
  });
  console.log('');

  // 7. Check for onclick handlers
  console.log('7. onclick handlers in track element:');
  const onclickEls = firstTrack.querySelectorAll('[onclick]');
  if (onclickEls.length > 0) {
    onclickEls.forEach((el, i) => {
      console.log(`   ${i+1}. onclick="${el.getAttribute('onclick').substring(0, 200)}"`);
    });
  } else {
    console.log('   No onclick handlers found');
  }
  console.log('');

  // 8. Check for specific data attributes that might contain track URL
  console.log('8. Searching for potential URL storage:');
  const potentialUrlAttrs = ['data-track-url', 'data-url', 'data-href', 'data-track-id', 'data-id', 'data-track-permalink-url'];
  potentialUrlAttrs.forEach(attrName => {
    const value = firstTrack.getAttribute(attrName);
    if (value) {
      console.log(`   ✅ ${attrName} = "${value}"`);
    }
  });
  console.log('');

  // 9. Try to find any element that looks like a track link
  console.log('9. Elements with href containing "/track/":');
  const trackHrefLinks = firstTrack.querySelectorAll('a[href*="/track/"]');
  if (trackHrefLinks.length > 0) {
    trackHrefLinks.forEach((link, i) => {
      console.log(`   ${i+1}. ${link.href}`);
    });
  } else {
    console.log('   None found');
  }
  console.log('');

  console.log('=== END DIAGNOSTIC ===');
  console.log('\n📋 Copy this entire output and share it.');
  console.log('This will show exactly where SoundCloud stores the track URL in the current DOM.');
})();
