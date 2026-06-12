# SoundCloud to Bandcamp Link Extractor

## Tech Stack
- **Application**: Chrome Extension (Manifest V3)
- **Frontend**: Vanilla JavaScript, HTML5, CSS3
- **Storage**: Chrome Storage API (local)
- **Platform**: Chrome/Chromium browsers (cross-platform)

## Struktur
```
C:\coding\Sc_Bc_chrome_extension\
├── manifest.json          # Extension manifest (MV3)
├── popup/                 # Popup UI
│   ├── popup.html        # Popup structure
│   ├── popup.js          # Popup controller
│   └── popup.css         # Popup styles
├── content/               # Content scripts
│   └── content.js        # SoundCloud page scraper
├── background/            # Background service worker
│   └── background.js     # Event handling & storage
├── icons/                 # Extension icons
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── test-page.html         # Mock SoundCloud page for testing
├── README.md              # User documentation
├── TESTING.md             # Testing guide
├── CHANGELOG.md           # Version history
├── package.json           # Node.js scripts
├── generate-icons.js      # Icon generation script
├── verify-extension.js    # Structure verification
└── package-release.js     # Release packaging script
```

## Conventions

### Code Style
- **JavaScript**: ES6+ features, async/await for promises
- **Naming**: camelCase for variables/functions, PascalCase for classes
- **Formatting**: 2-space indentation, semicolons required
- **Comments**: JSDoc style for functions, inline comments for complex logic

### Extension Architecture
- **Manifest V3**: Service worker background, no persistent background pages
- **Content Scripts**: Injected programmatically, isolated from page JS
- **Message Passing**: chrome.runtime.onMessage for communication
- **Storage**: chrome.storage.local for persistence
- **Permissions**: Minimal set (activeTab, storage, scripting)

### Error Handling
- Try-catch blocks for async operations
- User-friendly status messages in popup
- Console logging for debugging (development only)
- Graceful degradation when features fail

### Testing
- Manual testing via test-page.html (mock SoundCloud page)
- Verification script: `node verify-extension.js`
- Cross-browser testing on Chrome, Edge, Brave
- Real SoundCloud playlist testing required

## Commands

### Development
```bash
# Generate icons (requires canvas package)
npm install
npm run generate-icons

# Verify extension structure
node verify-extension.js

# Open test page in Chrome
# Use File → Open File → select test-page.html
```

### Testing
```bash
# Open test page and load extension in developer mode
# See TESTING.md for detailed test procedures
```

### Release
```bash
# Package for distribution
node package-release.js
# Then manually zip the extension files
```

## Build/Deployment Info

### Loading in Chrome
1. Open `chrome://extensions/`
2. Enable "Developer mode" (top right)
3. Click "Load unpacked"
4. Select project directory
5. Extension appears in toolbar

### Chrome Web Store Submission
1. Create ZIP of all extension files (exclude dev files)
2. Go to Chrome Developer Dashboard
3. Upload ZIP, fill metadata
4. Wait for review (typically 3-7 days)
5. Publish upon approval

### Versioning
- Semantic versioning: MAJOR.MINOR.PATCH
- Update version in manifest.json and CHANGELOG.md
- Tag releases in git: `git tag v1.0.0`

## Notes

- **No build step**: Vanilla JS, no transpilation needed
- **Hot reload**: After code changes, reload extension in chrome://extensions/
- **Debugging**: Use DevTools on popup, content script, and background worker
- **SoundCloud changes**: DOM selectors may need updates if SoundCloud UI changes

## Project Status
- **Phase**: Production Ready (v2.0.0)
- **Last Updated**: 2026-06-12
- **Maintainer**: Project Manager Agent

## Architecture v2.0

### Data Flow
```
SoundCloud Playlist Page
  ↓ (content.js: extract window.__sc_hydration + client_id from JS bundles)
Content Script
  ↓ (chrome.runtime.sendMessage → background.js)
Background Service Worker (with keepalive heartbeat)
  ↓ PLAN A: SoundCloud API v2 (api-v2.soundcloud.com/tracks/{id}?client_id={client_id})
  ↓ PLAN B: HTML fetch + __sc_hydration parsing
  ↓ PLAN C: DOMParser + DOM selectors
  ↓ (progress updates broadcast to popup)
Links stored in chrome.storage.local, displayed in popup
```

### Key Improvements in v2.0
- **No DOM scraping**: Tracks from `window.__sc_hydration` JSON
- **API v2 first**: JSON extraction is 5-10x faster than HTML
- **Keepalive**: Service worker prevented from timing out
- **Retry with backoff**: Handles rate limiting gracefully
- **Progressive fallback**: API → HTML → DOM, each level more resilient
