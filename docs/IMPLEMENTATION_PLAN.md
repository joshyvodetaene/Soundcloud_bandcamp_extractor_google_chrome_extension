# SoundCloud to Bandcamp Link Extractor — Implementation Plan

> **For agentic workers:** Use `subagent-driven-development` or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix critical extraction bugs (only 5/109 tracks processed), implement "Any download source" fallback option with SoundCloud URLs, and improve UI/UX with dark mode, responsive design, and persistent settings.

**Architecture:** Manifest V3 extension with service worker background, content script on SoundCloud pages, popup UI with persistent settings. Extraction uses `window.__sc_hydration` JSON + SoundCloud API v2 with DOM/HTML fallbacks. Fallback sources (SoundCloud track URLs) added when no Bandcamp link found and "Any download source" enabled.

**Tech Stack:** Vanilla JavaScript (ES6+), Chrome Storage API, Chrome Messaging API, HTML5, CSS3

---

## File Structure Map

```
popup/
  popup.html          — UI with new "Any download source" checkbox, dark mode toggle
  popup.js            — Settings load/save, track display, copyAll logic
  popup.css           — Styling, alt-source colors (orange), dark mode variables

content/
  content.js          — Extract tracks from window.__sc_hydration, forward to background

background/
  background.js       — Main extraction logic, API v2 calls, fallback handling, keepalive

manifest.json         — Permissions, host_permissions (no changes needed)

test-page.html        — Mock SoundCloud page for testing (update if needed)

docs/
  IMPLEMENTATION_PLAN.md  — This file
```

---

## Critical Issues to Fix

### Issue 1: Only 5 of 109 Tracks Processed
**Root Cause:** Likely early exit in extraction loop, rate limiting without retry, or message channel closing when popup closes.
**Impact:** Users see incomplete results.
**Fix Strategy:** 
- Add logging to track extraction progress
- Implement proper retry with exponential backoff
- Ensure extraction continues even if popup closes
- Add progress updates to popup

### Issue 2: New Tab Opened for Each Track
**Root Cause:** `chrome.tabs.create()` called in loop for each track.
**Impact:** Performance issue, may be blocked by browser, poor UX.
**Fix Strategy:**
- Remove tab creation from extraction loop
- Use batch API calls instead
- Only open tabs if user explicitly requests (e.g., "Open All")

### Issue 3: Track List Not Displaying After Extraction
**Root Cause:** Message channel closed or popup not listening for updates.
**Impact:** User sees spinner forever, no results.
**Fix Strategy:**
- Ensure popup stays open during extraction
- Use chrome.storage for persistence, not just messages
- Add fallback display from storage if extraction completes after popup closes

---

## Task Breakdown

### Task 1: Fix Extraction Loop — Remove Tab Creation

**Files:**
- Modify: `background/background.js:extractBandcampLinks()` function

**Context:** The current implementation opens a new tab for each track. This is the main performance bottleneck and likely cause of incomplete extraction.

- [ ] **Step 1: Read current extractBandcampLinks function**

Open `background/background.js` and locate the `extractBandcampLinks()` function. Identify all `chrome.tabs.create()` calls.

- [ ] **Step 2: Remove tab creation from loop**

Replace the loop that opens tabs with a batch API call approach. Instead of:
```javascript
for (const track of tracks) {
  chrome.tabs.create({ url: bandcampUrl });
}
```

Change to:
```javascript
// Collect all URLs without opening tabs
const results = [];
for (const track of tracks) {
  // Fetch Bandcamp link via API, not by opening tab
  const bandcampLink = await fetchBandcampLink(track);
  results.push({ ...track, bandcampLink });
}
```

- [ ] **Step 3: Implement fetchBandcampLink helper**

Add a new helper function that fetches Bandcamp link via API v2 or search, without opening tabs:

```javascript
async function fetchBandcampLink(track, clientId, forceSearch = false) {
  // Try API v2 first if available
  if (clientId && !forceSearch) {
    try {
      const response = await fetch(
        `https://api-v2.soundcloud.com/tracks/${track.id}?client_id=${clientId}`
      );
      const data = await response.json();
      if (data.description) {
        const bandcampUrl = extractBandcampUrlFromDescription(data.description);
        if (bandcampUrl) return bandcampUrl;
      }
    } catch (e) {
      console.log('API v2 fetch failed for track', track.id);
    }
  }
  
  // Fallback: search Bandcamp
  return await searchBandcamp(track.title, track.artist);
}

function extractBandcampUrlFromDescription(description) {
  const match = description.match(/https?:\/\/[a-z0-9\-]+\.bandcamp\.com\/[^\s]+/i);
  return match ? match[0] : null;
}

async function searchBandcamp(title, artist) {
  // Implement Bandcamp search (see Task 3)
  return null; // placeholder
}
```

- [ ] **Step 4: Update message handling to use batch results**

Modify the message handler to collect all results before sending back to popup:

```javascript
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'extractLinks') {
    extractBandcampLinks(
      request.tracks,
      request.clientId,
      request.anyDownloadSource,
      request.trackLinksOnly,
      request.forceSearch
    ).then(results => {
      // Save to storage
      chrome.storage.local.set({ extractedLinks: results });
      // Send all results at once
      sendResponse({ success: true, links: results });
    }).catch(error => {
      sendResponse({ success: false, error: error.message });
    });
    return true; // keep channel open
  }
});
```

- [ ] **Step 5: Commit**

```bash
git add background/background.js
git commit -m "fix: remove tab creation from extraction loop, use batch API calls"
```

---

### Task 2: Implement Retry Logic with Exponential Backoff

**Files:**
- Modify: `background/background.js` — add retry helper

**Context:** Rate limiting is likely causing early exit. Need robust retry logic.

- [ ] **Step 1: Add retry helper function**

Add this function to `background/background.js`:

```javascript
async function fetchWithRetry(url, options = {}, maxRetries = 3) {
  const baseDelay = 1000; // 1 second
  
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const response = await fetch(url, options);
      
      // Check for rate limiting
      if (response.status === 429) {
        const retryAfter = response.headers.get('Retry-After');
        const delay = retryAfter ? parseInt(retryAfter) * 1000 : baseDelay * Math.pow(2, attempt);
        console.log(`Rate limited. Waiting ${delay}ms before retry ${attempt + 1}/${maxRetries}`);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      
      return response;
    } catch (error) {
      if (attempt === maxRetries - 1) throw error;
      const delay = baseDelay * Math.pow(2, attempt);
      console.log(`Fetch failed: ${error.message}. Retrying in ${delay}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
}
```

- [ ] **Step 2: Update fetchBandcampLink to use retry**

Modify the `fetchBandcampLink` function from Task 1 to use `fetchWithRetry`:

```javascript
async function fetchBandcampLink(track, clientId, forceSearch = false) {
  if (clientId && !forceSearch) {
    try {
      const response = await fetchWithRetry(
        `https://api-v2.soundcloud.com/tracks/${track.id}?client_id=${clientId}`
      );
      const data = await response.json();
      if (data.description) {
        const bandcampUrl = extractBandcampUrlFromDescription(data.description);
        if (bandcampUrl) return bandcampUrl;
      }
    } catch (e) {
      console.log('API v2 fetch failed for track', track.id, e);
    }
  }
  
  return await searchBandcamp(track.title, track.artist);
}
```

- [ ] **Step 3: Commit**

```bash
git add background/background.js
git commit -m "feat: add retry logic with exponential backoff for rate limiting"
```

---

### Task 3: Implement Bandcamp Search (Fallback for Missing Links)

**Files:**
- Modify: `background/background.js` — add searchBandcamp function

**Context:** When API v2 doesn't have Bandcamp link in description, search Bandcamp directly.

- [ ] **Step 1: Implement searchBandcamp function**

Add to `background/background.js`:

```javascript
async function searchBandcamp(title, artist) {
  if (!title) return null;
  
  // Build search query: "artist title" or just "title"
  const query = artist ? `${artist} ${title}` : title;
  const searchUrl = `https://bandcamp.com/search?q=${encodeURIComponent(query)}&item_type=t`;
  
  try {
    const response = await fetchWithRetry(searchUrl);
    const html = await response.text();
    
    // Parse HTML to find first track result
    // Look for pattern: href="/artist/track-name"
    const match = html.match(/href="(\/[^\/]+\/track\/[^"]+)"/);
    if (match) {
      return `https://bandcamp.com${match[1]}`;
    }
  } catch (error) {
    console.log('Bandcamp search failed for', title, artist, error);
  }
  
  return null;
}
```

- [ ] **Step 2: Test searchBandcamp with mock data**

Create a simple test in browser console:
```javascript
// In popup console:
chrome.runtime.sendMessage({
  action: 'testSearch',
  title: 'Blinding Lights',
  artist: 'The Weeknd'
}, response => {
  console.log('Search result:', response);
});
```

Add handler to `background/background.js`:
```javascript
if (request.action === 'testSearch') {
  searchBandcamp(request.title, request.artist).then(url => {
    sendResponse({ url });
  });
  return true;
}
```

- [ ] **Step 3: Commit**

```bash
git add background/background.js
git commit -m "feat: implement Bandcamp search fallback for missing links"
```

---

### Task 4: Implement "Any Download Source" Fallback (SoundCloud URLs)

**Files:**
- Modify: `background/background.js` — add fallback logic
- Modify: `popup/popup.js` — handle alt-source display
- Modify: `popup/popup.css` — add alt-source styling

**Context:** When no Bandcamp link found and "Any download source" enabled, add SoundCloud track URL as fallback.

- [ ] **Step 1: Update extractBandcampLinks to add fallback entries**

Modify `background/background.js` extractBandcampLinks function:

```javascript
async function extractBandcampLinks(
  tracks,
  clientId,
  anyDownloadSource = false,
  trackLinksOnly = false,
  forceSearch = false
) {
  const results = [];
  
  for (const track of tracks) {
    let bandcampLink = null;
    
    // Try to find Bandcamp link
    bandcampLink = await fetchBandcampLink(track, clientId, forceSearch);
    
    if (bandcampLink) {
      results.push({
        id: track.id,
        title: track.title,
        artist: track.artist,
        url: bandcampLink,
        source: 'bandcamp',
        isAlt: false,
        trackUrl: track.url
      });
    } else if (anyDownloadSource) {
      // Add SoundCloud URL as fallback
      results.push({
        id: track.id,
        title: track.title,
        artist: track.artist,
        url: track.url, // SoundCloud track URL
        source: 'soundcloud',
        isAlt: true,
        trackUrl: track.url
      });
    }
  }
  
  return results;
}
```

- [ ] **Step 2: Update popup.js to display alt-source entries**

Modify `popup/popup.js` renderAllTracks function to add styling for alt sources:

```javascript
function renderAllTracks(links) {
  const container = document.getElementById('trackList');
  container.innerHTML = '';
  
  links.forEach(link => {
    const div = document.createElement('div');
    div.className = 'track-item';
    
    // Add alt-source class if this is an alternative source
    if (link.isAlt) {
      div.classList.add('alt-source');
    }
    
    const badge = link.isAlt ? '<span class="alt-badge">ALT</span>' : '';
    div.innerHTML = `
      ${badge}
      <div class="track-info">
        <div class="track-title">${escapeHtml(link.title)}</div>
        <div class="track-artist">${escapeHtml(link.artist)}</div>
      </div>
      <a href="${link.url}" target="_blank" class="track-link">
        ${link.source === 'bandcamp' ? '🎵 Bandcamp' : '🎧 SoundCloud'}
      </a>
    `;
    container.appendChild(div);
  });
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
```

- [ ] **Step 3: Update popup.css for alt-source styling**

Add to `popup/popup.css`:

```css
.track-item.alt-source {
  background-color: rgba(255, 165, 0, 0.1);
  border-left: 3px solid #ff9800;
}

.alt-badge {
  display: inline-block;
  background-color: #ff9800;
  color: white;
  padding: 2px 6px;
  border-radius: 3px;
  font-size: 10px;
  font-weight: bold;
  margin-right: 8px;
}

.track-item.alt-source .track-link {
  color: #ff9800;
}
```

- [ ] **Step 4: Update copyAllLinks to respect anyDownloadSource**

Modify `popup/popup.js` copyAllLinks function:

```javascript
function copyAllLinks() {
  const anyDownloadSource = document.getElementById('anyDownloadSource').checked;
  
  chrome.storage.local.get('extractedLinks', (data) => {
    const links = data.extractedLinks || [];
    
    // Filter based on anyDownloadSource setting
    const filtered = links.filter(link => {
      if (link.isAlt && !anyDownloadSource) {
        return false; // Skip alt sources if not enabled
      }
      return true;
    });
    
    const text = filtered.map(link => `${link.title} - ${link.artist}\n${link.url}`).join('\n\n');
    navigator.clipboard.writeText(text).then(() => {
      showStatus('Copied ' + filtered.length + ' links');
    });
  });
}
```

- [ ] **Step 5: Commit**

```bash
git add background/background.js popup/popup.js popup/popup.css
git commit -m "feat: implement 'Any download source' fallback with SoundCloud URLs"
```

---

### Task 5: Fix Track List Display — Persist Results in Storage

**Files:**
- Modify: `popup/popup.js` — load from storage on open
- Modify: `background/background.js` — save results to storage

**Context:** If popup closes during extraction, results should still display when reopened.

- [ ] **Step 1: Update popup.js to load from storage on open**

Add to `popup/popup.js` at the top of the file:

```javascript
// Load previously extracted links when popup opens
document.addEventListener('DOMContentLoaded', () => {
  chrome.storage.local.get('extractedLinks', (data) => {
    if (data.extractedLinks && data.extractedLinks.length > 0) {
      renderAllTracks(data.extractedLinks);
      document.getElementById('status').textContent = 
        `Loaded ${data.extractedLinks.length} links from previous extraction`;
    }
  });
});
```

- [ ] **Step 2: Ensure background.js saves to storage after extraction**

Verify that `extractBandcampLinks` saves results:

```javascript
// In the message handler:
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'extractLinks') {
    extractBandcampLinks(
      request.tracks,
      request.clientId,
      request.anyDownloadSource,
      request.trackLinksOnly,
      request.forceSearch
    ).then(results => {
      // Save to storage for persistence
      chrome.storage.local.set({ extractedLinks: results });
      sendResponse({ success: true, links: results });
    }).catch(error => {
      sendResponse({ success: false, error: error.message });
    });
    return true;
  }
});
```

- [ ] **Step 3: Commit**

```bash
git add popup/popup.js background/background.js
git commit -m "fix: persist extracted links in storage, load on popup open"
```

---

### Task 6: Implement Dark Mode with Persistent Toggle

**Files:**
- Modify: `popup/popup.html` — add dark mode toggle button
- Modify: `popup/popup.js` — handle dark mode toggle and persistence
- Modify: `popup/popup.css` — add dark mode variables and styles

**Context:** Users want dark mode that persists across sessions.

- [ ] **Step 1: Add dark mode toggle to popup.html**

Find the settings section in `popup/popup.html` and add:

```html
<div class="settings-group">
  <label>
    <input type="checkbox" id="darkMode" />
    🌙 Dark Mode
  </label>
</div>
```

- [ ] **Step 2: Add dark mode CSS variables**

Add to top of `popup/popup.css`:

```css
:root {
  --bg-primary: #ffffff;
  --bg-secondary: #f5f5f5;
  --text-primary: #000000;
  --text-secondary: #666666;
  --border-color: #ddd;
  --link-color: #0066cc;
}

body.dark-mode {
  --bg-primary: #1e1e1e;
  --bg-secondary: #2d2d2d;
  --text-primary: #ffffff;
  --text-secondary: #aaa;
  --border-color: #444;
  --link-color: #66b3ff;
}

body {
  background-color: var(--bg-primary);
  color: var(--text-primary);
}

.track-item {
  background-color: var(--bg-secondary);
  border-color: var(--border-color);
}

a {
  color: var(--link-color);
}
```

- [ ] **Step 3: Add dark mode toggle logic to popup.js**

Add to `popup/popup.js`:

```javascript
// Load dark mode preference on popup open
document.addEventListener('DOMContentLoaded', () => {
  chrome.storage.local.get('darkMode', (data) => {
    if (data.darkMode) {
      document.body.classList.add('dark-mode');
      document.getElementById('darkMode').checked = true;
    }
  });
  
  // Listen for dark mode toggle
  document.getElementById('darkMode').addEventListener('change', (e) => {
    const isDarkMode = e.target.checked;
    chrome.storage.local.set({ darkMode: isDarkMode });
    
    if (isDarkMode) {
      document.body.classList.add('dark-mode');
    } else {
      document.body.classList.remove('dark-mode');
    }
  });
});
```

- [ ] **Step 4: Commit**

```bash
git add popup/popup.html popup/popup.js popup/popup.css
git commit -m "feat: implement dark mode with persistent toggle"
```

---

### Task 7: Fix UI Responsiveness and Autoscaling

**Files:**
- Modify: `popup/popup.css` — add responsive design

**Context:** Popup should scale properly on different screen sizes and handle long track lists.

- [ ] **Step 1: Update popup.css for responsive layout**

Add/modify in `popup/popup.css`:

```css
body {
  width: 100%;
  max-width: 600px;
  min-width: 300px;
  margin: 0;
  padding: 10px;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  font-size: 14px;
}

#trackList {
  max-height: 500px;
  overflow-y: auto;
  border: 1px solid var(--border-color);
  border-radius: 4px;
  padding: 10px;
}

.track-item {
  display: flex;
  align-items: center;
  padding: 10px;
  margin-bottom: 8px;
  border-left: 3px solid var(--border-color);
  border-radius: 4px;
  word-break: break-word;
}

.track-info {
  flex: 1;
  min-width: 0;
  margin-right: 10px;
}

.track-title {
  font-weight: bold;
  white-space: normal;
  word-wrap: break-word;
}

.track-artist {
  font-size: 12px;
  color: var(--text-secondary);
  white-space: normal;
  word-wrap: break-word;
}

.track-link {
  white-space: nowrap;
  flex-shrink: 0;
  padding: 4px 8px;
  border-radius: 3px;
  text-decoration: none;
  font-size: 12px;
}

@media (max-width: 400px) {
  body {
    max-width: 100%;
    padding: 8px;
  }
  
  .track-item {
    flex-direction: column;
    align-items: flex-start;
  }
  
  .track-link {
    margin-top: 8px;
    width: 100%;
    text-align: center;
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add popup/popup.css
git commit -m "fix: improve UI responsiveness and autoscaling for different screen sizes"
```

---

### Task 8: Add Progress Tracking During Extraction

**Files:**
- Modify: `background/background.js` — add progress updates
- Modify: `popup/popup.js` — display progress

**Context:** Users should see live progress during extraction of large playlists.

- [ ] **Step 1: Add progress tracking to extractBandcampLinks**

Modify `background/background.js`:

```javascript
async function extractBandcampLinks(
  tracks,
  clientId,
  anyDownloadSource = false,
  trackLinksOnly = false,
  forceSearch = false
) {
  const results = [];
  const total = tracks.length;
  
  for (let i = 0; i < tracks.length; i++) {
    const track = tracks[i];
    
    // Send progress update
    chrome.runtime.sendMessage({
      action: 'extractionProgress',
      current: i + 1,
      total: total
    }).catch(() => {
      // Popup may be closed, ignore error
    });
    
    let bandcampLink = await fetchBandcampLink(track, clientId, forceSearch);
    
    if (bandcampLink) {
      results.push({
        id: track.id,
        title: track.title,
        artist: track.artist,
        url: bandcampLink,
        source: 'bandcamp',
        isAlt: false,
        trackUrl: track.url
      });
    } else if (anyDownloadSource) {
      results.push({
        id: track.id,
        title: track.title,
        artist: track.artist,
        url: track.url,
        source: 'soundcloud',
        isAlt: true,
        trackUrl: track.url
      });
    }
  }
  
  return results;
}
```

- [ ] **Step 2: Add progress display to popup.js**

Add to `popup/popup.js`:

```javascript
// Listen for extraction progress updates
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'extractionProgress') {
    const { current, total } = request;
    const percent = Math.round((current / total) * 100);
    document.getElementById('status').textContent = 
      `Extracting... ${current}/${total} (${percent}%)`;
  }
});
```

- [ ] **Step 3: Commit**

```bash
git add background/background.js popup/popup.js
git commit -m "feat: add live progress tracking during extraction"
```

---

### Task 9: Implement "Track Links Only" Option (Resolve Album Links)

**Files:**
- Modify: `background/background.js` — add album resolution logic

**Context:** When "Track links only" is enabled, resolve Bandcamp album links to individual track links.

- [ ] **Step 1: Add album resolution function**

Add to `background/background.js`:

```javascript
async function resolveAlbumToTrack(albumUrl) {
  // If it's already a track link, return as-is
  if (albumUrl.includes('/track/')) {
    return albumUrl;
  }
  
  // If it's an album link, try to get the first track
  if (albumUrl.includes('/album/')) {
    try {
      const response = await fetchWithRetry(albumUrl);
      const html = await response.text();
      
      // Look for first track link in album page
      // Pattern: href="/artist/track/track-name"
      const match = html.match(/href="(\/[^\/]+\/track\/[^"]+)"/);
      if (match) {
        return `https://bandcamp.com${match[1]}`;
      }
    } catch (error) {
      console.log('Failed to resolve album link', albumUrl, error);
    }
  }
  
  return albumUrl; // Return original if resolution fails
}
```

- [ ] **Step 2: Update extractBandcampLinks to use album resolution**

Modify the results building in `extractBandcampLinks`:

```javascript
if (bandcampLink) {
  // Resolve album links to track links if trackLinksOnly is enabled
  if (trackLinksOnly) {
    bandcampLink = await resolveAlbumToTrack(bandcampLink);
  }
  
  results.push({
    id: track.id,
    title: track.title,
    artist: track.artist,
    url: bandcampLink,
    source: 'bandcamp',
    isAlt: false,
    trackUrl: track.url
  });
}
```

- [ ] **Step 3: Commit**

```bash
git add background/background.js
git commit -m "feat: implement album-to-track resolution for 'Track links only' option"
```

---

### Task 10: Add Automatic Link Validation

**Files:**
- Modify: `background/background.js` — add validation logic

**Context:** Validate that extracted links are still accessible (404 check) and replace with fallback if needed.

- [ ] **Step 1: Add link validation function**

Add to `background/background.js`:

```javascript
async function validateLink(url) {
  try {
    const response = await fetch(url, { method: 'HEAD' });
    return response.ok; // Return true if 2xx status
  } catch (error) {
    console.log('Link validation failed for', url, error);
    return false;
  }
}

async function validateAndFixLink(link) {
  // Check if Bandcamp link is still valid
  if (link.source === 'bandcamp') {
    const isValid = await validateLink(link.url);
    if (!isValid) {
      // Fallback to SoundCloud URL
      return {
        ...link,
        url: link.trackUrl,
        source: 'soundcloud',
        isAlt: true
      };
    }
  }
  
  return link;
}
```

- [ ] **Step 2: Apply validation to results**

Modify `extractBandcampLinks` to validate results before returning:

```javascript
// After building results array, validate all links
const validatedResults = await Promise.all(
  results.map(link => validateAndFixLink(link))
);

return validatedResults;
```

- [ ] **Step 3: Commit**

```bash
git add background/background.js
git commit -m "feat: add automatic link validation with fallback to SoundCloud URLs"
```

---

### Task 11: Fix Message Channel Closing Errors

**Files:**
- Modify: `background/background.js` — improve message handling
- Modify: `content/content.js` — improve message sending

**Context:** Errors occur when popup closes during extraction. Need graceful error handling.

- [ ] **Step 1: Add error handling to message sends**

Modify `content/content.js`:

```javascript
function sendToBackground(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        console.log('Message send error (popup may be closed):', chrome.runtime.lastError);
        reject(chrome.runtime.lastError);
      } else {
        resolve(response);
      }
    });
  });
}
```

- [ ] **Step 2: Update background message handler for robustness**

Modify `background/background.js`:

```javascript
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'extractLinks') {
    extractBandcampLinks(
      request.tracks,
      request.clientId,
      request.anyDownloadSource,
      request.trackLinksOnly,
      request.forceSearch
    ).then(results => {
      // Save to storage first (always succeeds)
      chrome.storage.local.set({ extractedLinks: results });
      
      // Try to send response (may fail if popup closed)
      try {
        sendResponse({ success: true, links: results });
      } catch (error) {
        console.log('Failed to send response (popup closed):', error);
      }
    }).catch(error => {
      chrome.storage.local.set({ extractionError: error.message });
      try {
        sendResponse({ success: false, error: error.message });
      } catch (e) {
        console.log('Failed to send error response:', e);
      }
    });
    return true; // Keep channel open
  }
});
```

- [ ] **Step 3: Commit**

```bash
git add background/background.js content/content.js
git commit -m "fix: improve message handling and error recovery when popup closes"
```

---

### Task 12: Update Test Page and Documentation

**Files:**
- Modify: `test-page.html` — ensure it has 109+ mock tracks
- Modify: `README.md` — document new features
- Modify: `TESTING.md` — add test cases for new features

**Context:** Ensure testing infrastructure supports the new features.

- [ ] **Step 1: Verify test-page.html has sufficient mock data**

Open `test-page.html` and ensure it has at least 109 mock tracks. If not, update the mock data generation:

```javascript
// In test-page.html, in the script section:
const mockTracks = Array.from({ length: 109 }, (_, i) => ({
  id: `track_${i + 1}`,
  title: `Track ${i + 1}`,
  artist: `Artist ${Math.floor(i / 10) + 1}`,
  url: `https://soundcloud.com/artist-${Math.floor(i / 10) + 1}/track-${i + 1}`
}));

window.__sc_hydration = [{
  data: {
    collection: mockTracks
  }
}];
```

- [ ] **Step 2: Update README.md with new features**

Add to `README.md` under "Features":

```markdown
### New in v2.1
- **Any Download Source**: Enable to include SoundCloud track URLs as fallback when Bandcamp links not found
- **Dark Mode**: Toggle dark mode with persistent preference
- **Improved Extraction**: Fixed extraction of large playlists (100+ tracks)
- **Live Progress**: See extraction progress in real-time
- **Link Validation**: Automatic validation with fallback to SoundCloud URLs
- **Persistent Results**: Results saved and displayed even if popup closes during extraction
```

- [ ] **Step 3: Update TESTING.md with test cases**

Add to `TESTING.md`:

```markdown
## Test Cases for v2.1

### Test 1: Extract Large Playlist (109 tracks)
1. Open test-page.html
2. Click "Extract Links"
3. Verify all 109 tracks appear in results
4. Verify progress updates show 1/109, 2/109, etc.
5. Verify extraction completes without errors

### Test 2: Any Download Source
1. Disable "Any download source"
2. Extract links
3. Verify only tracks with Bandcamp links appear
4. Enable "Any download source"
5. Extract again
6. Verify all tracks appear, with SoundCloud URLs for missing Bandcamp links
7. Verify alt-source entries have orange styling and "ALT" badge

### Test 3: Dark Mode Persistence
1. Toggle dark mode on
2. Close popup
3. Reopen popup
4. Verify dark mode is still on
5. Toggle dark mode off
6. Close and reopen
7. Verify dark mode is off

### Test 4: Results Persistence
1. Extract links
2. Close popup during extraction
3. Reopen popup
4. Verify previously extracted results are displayed

### Test 5: Copy All with Alt Sources
1. Enable "Any download source"
2. Extract links
3. Click "Copy All"
4. Paste into text editor
5. Verify all links are copied (both Bandcamp and SoundCloud)
6. Disable "Any download source"
7. Click "Copy All" again
8. Verify only Bandcamp links are copied
```

- [ ] **Step 4: Commit**

```bash
git add test-page.html README.md TESTING.md
git commit -m "docs: update test page and documentation for v2.1 features"
```

---

## Verification Checklist

After all tasks complete, verify:

- [ ] All 109 tracks extracted successfully
- [ ] No new tabs opened during extraction
- [ ] Progress updates display correctly
- [ ] Dark mode toggles and persists
- [ ] Alt-source entries styled correctly (orange)
- [ ] Results persist when popup closes
- [ ] Copy All respects anyDownloadSource setting
- [ ] No console errors or warnings
- [ ] Extension loads without Developer Mode
- [ ] All tests pass

---

## Execution Options

**Plan complete.** Two execution paths:

### Option 1: Subagent-Driven (Recommended)
Fresh sub-agent per task, review between tasks, fast iteration.
- Requires: `subagent-driven-development` skill
- Best for: Parallel work, independent tasks

### Option 2: Inline Execution
Execute tasks in this session with checkpoints.
- Requires: `executing-plans` skill
- Best for: Sequential work, tight feedback loop

**Which approach would you prefer?**
