# Debugging Guide: Why No Bandcamp Links Found?

If the extension loads tracks but finds 0 Bandcamp links, follow these steps to diagnose the issue.

## Step 1: Check Console Output

Open DevTools Console (F12) on the SoundCloud playlist page and look for these messages:

```
SoundCloud Link Extractor content script loaded
Extracting from playlist: <playlist name>
Scroll 1/100: <n> tracks currently loaded
...
Found <n> tracks
Processing track 1: "<track title>" by <artist>
  Looking for Bandcamp link in track: "<track title>"
  No buy button found / Found buy button: "..."
  ✗ No Bandcamp link found
...
Extraction complete. Total tracks: <n>, Bandcamp links found: 0
```

**What to look for:**
- Are tracks being found? (Yes: 525 tracks found ✓)
- Is a buy button being found? (Look for "Found buy button" or "No buy button found")
- What is the buy button text? (Important for selector tuning)
- Are there any errors?

## Step 2: Inspect a Track Element

In the Console, run this command to see the first track's structure:

```javascript
// Get the first track element
const tracks = document.querySelectorAll('li[class*="trackItem"], div[class*="trackItem"], [data-testid="track-item"]');
if (tracks.length > 0) {
  console.log('First track element:', tracks[0]);
  console.log('OuterHTML:', tracks[0].outerHTML.substring(0, 1000));
}
```

**What to look for:**
- What are the actual class names? (SoundCloud changes them frequently)
- Is there a "Buy" or "Links" button? What's its text?
- What's the HTML structure?

## Step 3: Find Buy Buttons

Run this to see all potential buy/links buttons:

```javascript
// Find all buttons that might be buy/links buttons
const allButtons = document.querySelectorAll('button, a[role="button"]');
const buyButtons = Array.from(allButtons).filter(btn => {
  const text = btn.textContent.toLowerCase();
  return text.includes('buy') || text.includes('links') || text.includes('more') || text.includes('purchase');
});

console.log('Found', buyButtons.length, 'potential buy/links buttons:');
buyButtons.forEach((btn, i) => {
  console.log(`  ${i+1}. "${btn.textContent.trim()}" - tag: ${btn.tagName}, class: ${btn.className}`);
});
```

**If 0 buttons found:** The button text might be different. Try:

```javascript
// Look for any elements with "buy" or "links" in class name
const buyCandidates = document.querySelectorAll('[class*="buy"], [class*="links"], [class*="purchase"]');
console.log('Found', buyCandidates.length, 'elements with buy/links in class name');
buyCandidates.forEach((el, i) => {
  console.log(`  ${i+1}. class="${el.className}" - text: "${el.textContent.trim()}"`);
});
```

## Step 4: Check for Bandcamp Links

Run this to see if Bandcamp links exist on the page at all:

```javascript
// Find all Bandcamp links on the page
const allLinks = document.querySelectorAll('a[href]');
const bandcampLinks = Array.from(allLinks).filter(link => 
  link.href && link.href.includes('bandcamp.com')
);

console.log('Found', bandcampLinks.length, 'Bandcamp links on page:');
bandcampLinks.forEach((link, i) => {
  console.log(`  ${i+1}. ${link.href} - text: "${link.textContent.trim()}"`);
  console.log(`     Parent: ${link.parentElement?.tagName} class="${link.parentElement?.className}"`);
});
```

**If 0 Bandcamp links found:** The tracks might not have Bandcamp links, or they're loaded dynamically only after clicking buy buttons.

## Step 5: Test Clicking a Buy Button

Manually click a "Buy" or "Links" button on a track and see if Bandcamp links appear:

1. Find a track with a buy button
2. Click it manually
3. Check if a dropdown/panel appears with links
4. Look for Bandcamp links in that panel

**If Bandcamp links appear after clicking:** The extension should be able to find them. Check console for what's happening during automated clicking.

**If no Bandcamp links appear:** Those tracks don't have Bandcamp links configured.

## Step 6: Check for iframes or Shadow DOM

Some SoundCloud features might use iframes or shadow DOM:

```javascript
// Check for iframes
const iframes = document.querySelectorAll('iframe');
console.log('Found', iframes.length, 'iframes');
iframes.forEach((frame, i) => {
  console.log(`  ${i+1}. src: ${frame.src}`);
});

// Check for shadow DOM
const hasShadow = document.querySelector('*').shadowRoot !== null;
console.log('Shadow DOM present?', hasShadow);
```

**If Bandcamp links are in an iframe:** The extension would need to access the iframe's content, which is more complex due to cross-origin restrictions.

## Step 7: Share Your Findings

After running these diagnostics, you'll know:

- [ ] Are tracks being detected? (Yes/No)
- [ ] What are the actual class names/structure?
- [ ] Is there a buy button? What's its text?
- [ ] Do Bandcamp links exist on the page?
- [ ] Are they visible only after clicking?
- [ ] Are they in an iframe?

## Common Issues & Fixes

### Issue 1: "No buy button found"
**Cause:** SoundCloud changed button text or structure.
**Fix:** Update `findBuyButton()` method with the actual button text you found in Step 3.

### Issue 2: Buy button found but no Bandcamp link after click
**Cause:** 
- Bandcamp links not present in that track
- Links appear in a different location
- Click doesn't trigger the panel (needs different event)

**Fix:** 
- Check if track actually has Bandcamp link (manual click test)
- Increase delay after click (currently 1000ms)
- Search more broadly for Bandcamp links

### Issue 3: Tracks not detected
**Cause:** SoundCloud changed track item selectors.
**Fix:** Update `getTrackElements()` with new selectors from Step 2.

### Issue 4: Bandcamp links found but not extracted
**Cause:** Validation too strict or URL cleaning removes the link.
**Fix:** Check `isValidBandcampUrl()` and `cleanBandcampUrl()` methods.

## Quick Test: Does Your Page Have Bandcamp Links?

Run this one-liner in the console:

```javascript
console.log('Bandcamp links on page:', Array.from(document.querySelectorAll('a[href]')).filter(a => a.href.includes('bandcamp.com')).length);
```

If it returns `0`, the tracks on this page don't have Bandcamp links configured.

If it returns a number > 0, the extension should find them. Check the console logs from the extension to see why it's not finding them.

## Need Help?

1. Run all diagnostic steps above
2. Copy the console output
3. Note what you found (track structure, button text, etc.)
4. Create an issue with this information

This will help quickly identify and fix the problem.

---

**Last Updated**: 2026-06-11
