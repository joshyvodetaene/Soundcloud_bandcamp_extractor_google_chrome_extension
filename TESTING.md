# Testing Guide

This document provides instructions for testing the SoundCloud to Bandcamp Link Extractor extension.

## Prerequisites

- Chrome browser (version 88+ for Manifest V3 support)
- The extension files loaded in Chrome (see README.md for installation)

## Manual Testing

### Test 1: Basic Functionality

1. **Load the extension** in Chrome developer mode
2. **Open the test page**: Open `test-page.html` in Chrome (File → Open File)
3. **Open DevTools** (F12) and check the Console for any errors
4. **Click the extension icon** in the toolbar
5. **Click "Extract Bandcamp Links"**
6. **Verify**:
   - Progress bar appears and updates
   - Status changes to "Processing..."
   - After completion, 5 links appear in the list (the test page has 5 tracks with Bandcamp links)
   - Each link shows the Bandcamp URL and track name
   - Status shows "Extraction complete!" and link count

### Test 2: Copy Functionality

1. With links displayed from Test 1:
2. **Click "Copy All"** button
3. **Verify**:
   - Status shows "Copied 5 links to clipboard!"
   - Paste into a text editor - should see 5 Bandcamp URLs, one per line
4. **Test individual copy**:
   - Click "Copy" button on one of the link items
   - Status shows "Link copied!"
   - Paste - should see only that single URL

### Test 3: Selection

1. **Uncheck** one or more links using the checkboxes
2. **Click "Copy All"**
3. **Verify**: Only the checked links are copied
4. **Click "Toggle All"** button
5. **Verify**: All checkboxes toggle state

### Test 4: Clear Functionality

1. **Click "Clear"** button
2. **Verify**:
   - All links disappear
   - Empty state message appears
   - "Copy All" and "Clear" buttons are disabled
   - Status shows "Links cleared"

### Test 5: Real SoundCloud Page

1. **Navigate to a real SoundCloud playlist** that you know has Bandcamp links
   - Example: https://soundcloud.com/your-username/sets/your-playlist
2. **Click the extension icon**
3. **Click "Extract Bandcamp Links"**
4. **Verify**:
   - Progress bar shows while scrolling through playlist
   - Links are extracted from tracks that have Bandcamp links
   - Track names are displayed correctly
   - Links are clickable and open in new tab

### Test 6: Error Handling

1. **Navigate to a non-SoundCloud page** (e.g., google.com)
2. **Click the extension icon**
3. **Verify**:
   - Status shows error: "Not on SoundCloud page"
   - "Extract" button is disabled

2. **Navigate to an individual SoundCloud track page** (not a playlist)
3. **Click extract**
4. **Verify**: Error message "Please navigate to a SoundCloud playlist page"

### Test 7: Large Playlist

1. **Find a SoundCloud playlist with 50+ tracks**
2. **Extract links**
3. **Verify**:
   - Extension scrolls automatically to load all tracks
   - Progress updates during loading
   - Eventually completes and shows all found links
   - Popup remains responsive (no freezing)

### Test 8: Cross-Browser (Optional)

If you have other Chromium-based browsers:

1. **Microsoft Edge**: Load extension via edge://extensions/
2. **Brave**: Load extension via brave://extensions/
3. **Verify** basic functionality works in each browser

## Automated Verification

Run the verification script:

```bash
node verify-extension.js
```

This checks:
- All required files exist
- Manifest is valid JSON
- Required permissions are present
- Host permissions include SoundCloud
- File sizes are reasonable

## Known Issues

1. **DOM Changes**: If SoundCloud changes their HTML structure, selectors may break. Check console for errors.
2. **Rate Limiting**: Very large playlists may take time; the extension includes delays to be respectful.
3. **Dynamic Content**: Some tracks might load content lazily; the scroll mechanism should handle this.
4. **Popup Timeout**: Chrome may kill popups after 60 seconds of inactivity. Keep interactions quick.

## Debugging

### View Content Script Logs
1. Open SoundCloud page
2. Open DevTools (F12)
3. Go to Console tab
4. Look for messages prefixed with "SoundCloud Link Extractor"

### View Popup Logs
1. Click extension icon to open popup
2. Right-click inside popup → "Inspect"
3. Console tab shows popup logs

### View Background Logs
1. Go to chrome://extensions/
2. Find the extension
3. Click "Service worker" link under the extension
4. Console shows background script logs

### Common Errors

**"Could not establish connection. Receiving end does not exist."**
- Content script not loaded. Refresh the SoundCloud page and try again.

**"Extension manifest must request permission to access the specified host."**
- Check manifest.json has `"host_permissions": ["https://soundcloud.com/*"]`

**"Unchecked runtime.lastError: The message port closed before a response was received."**
- Usually happens when content script is busy. Try again.

## Performance Benchmarks

Expected performance on typical playlists:

| Playlist Size | Expected Time | Memory Usage |
|---------------|---------------|--------------|
| 10 tracks     | 5-10 seconds  | < 50 MB      |
| 50 tracks     | 20-30 seconds | < 100 MB     |
| 100 tracks    | 40-60 seconds | < 150 MB     |
| 500 tracks    | 3-5 minutes   | < 300 MB     |

## Test Checklist

Before releasing v1.0, verify:

- [ ] Extension loads without errors
- [ ] Popup opens and displays correctly
- [ ] Extract button works on playlist pages
- [ ] Links are extracted correctly (spot-check URLs)
- [ ] Copy functionality works (all and individual)
- [ ] Clear functionality works
- [ ] Error messages appear appropriately
- [ ] Progress indicator updates
- [ ] Storage persists across popup openings
- [ ] No console errors on SoundCloud pages
- [ ] Works on at least 3 different SoundCloud playlists
- [ ] Handles playlists with no Bandcamp links gracefully
- [ ] Handles large playlists (100+ tracks)
- [ ] Icons display correctly in toolbar

## Reporting Issues

When reporting issues, please include:

1. Chrome version (chrome://settings/help)
2. Extension version
3. SoundCloud URL being tested
4. Steps to reproduce
5. Console logs (from popup, content script, background)
6. Screenshots if applicable

---

**Last Updated**: 2026-06-11
