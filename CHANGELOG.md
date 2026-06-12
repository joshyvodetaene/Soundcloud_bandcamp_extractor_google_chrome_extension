# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.0.2] - 2026-06-12

### Added
- **🔍 Force Bandcamp search**: New option in the popup options bar that actively searches Bandcamp.com for EVERY track — even if no Bandcamp link is mentioned in the SoundCloud data
- **forceSearchMissing()**: Background function that runs `searchBandcampForTrack()` in parallel batches (concurrency 4) for all tracks that didn't find a direct link
- **Poly Buffer**: 800ms delay between batches with jitter to avoid rate limiting

### Changed
- `extractBandcampLinks()` now accepts `forceSearch` parameter forwarding from popup → content → background
- Popup help dialog updated to v2.0.2 with new Force Search feature description
- Version bumped to 2.0.2

## [2.0.1] - 2026-06-12

### Added
- **Dark mode**: Full theme toggle with persistent storage (🌙/☀️ button in header + checkbox in options bar)
- **Automatic link validation**: Every found Bandcamp link is verified via HEAD request; broken 404 links are replaced via search fallback
- **TralbumData parsing (METHOD 3)**: Bandcamp album pages now parsed via embedded JS variable `TralbumData = { trackinfo: [...] }` — most reliable album→track resolution

### Changed
- **Popup CSS**: Complete rewrite using CSS custom properties (86 theme variables) for clean dark/light switching
- **Popup JS**: `loadStoredLinks()` — new format (v2.0+ allTracks) checked first, legacy fallback, early return
- **`titleToSlug()`**: Improved — strips `(feat. Artist)`, `♫ (Official Video)`, `[HD]`, musical symbols, limits to 60 chars
- **Host permissions**: Added `https://*.bandcamp.com/*` to cover all Bandcamp artist subdomains

### Fixed
- **Null URL crash**: `fetchTrackByURL()` now guards against `track.url === null` (stub tracks)
- **BACKGROUND.md → AGENTS.md**: Renamed for OpenCode compatibility

## [2.0.0] - 2026-06-12

### Added
- **SoundCloud API v2 integration**: Fast JSON-based track data extraction using SoundCloud's internal API
- **client_id extraction**: Automatically extracts client_id from SoundCloud JS bundles for API access
- **Service worker keepalive**: Prevents timeout during long extraction runs (heartbeat every 20s)
- **Exponential backoff**: Automatic retry with delay on rate limiting (429 responses)
- **Batch progress reporting**: Shows real-time batch progress during extraction

### Changed
- **Primary extraction method**: SoundCloud API v2 (JSON) → HTML fallback → DOM fallback
- **Content script**: Now extracts `window.__sc_hydration` for instant playlist data + client_id from JS bundles
- **Popup**: Live per-track progress showing which tracks have/found links
- **Help text**: Updated to reflect v2.0 capabilities

### Improved
- **5-10x faster extraction**: API v2 returns JSON (few KB) instead of full HTML pages (500KB+ each)
- **No DOM scraping**: Tracks extracted from JSON hydration data, not DOM selectors
- **Better Bandcamp detection**: Searches descriptions, purchase_urls, tag_lists, and nested metadata
- **Robust error handling**: 3 retry attempts per track, falls back gracefully between methods
- **Progress detail lines**: Now show track names and whether links were found

## [1.0.0] - 2026-06-11

### Added
- Initial release of SoundCloud to Bandcamp Link Extractor
- Extract Bandcamp links from SoundCloud playlist tracks
- Popup interface with link list and selective copy
- Pagination support (infinite scroll handling)
- Local storage for link persistence
- Cross-platform support (Windows, macOS, Linux)

### Features
- Manual extraction via toolbar button
- Progress indicator during extraction
- Copy all selected links to clipboard
- Individual link copy action
- Clear stored links functionality
- Track name display alongside links

### Technical
- Chrome Extension Manifest V3
- Vanilla JavaScript (no frameworks)
- Content script for DOM extraction
- Background service worker for coordination
- Chrome storage API for persistence

## [1.0.0] - 2026-06-11

### Added
- First stable release
- Core extraction functionality
- Basic UI with extract, copy, and clear actions
- Support for SoundCloud playlist pages
- Bandcamp link detection from "Buy" / "Links" sections

[Unreleased]: https://github.com/yourusername/soundcloud-bandcamp-extractor/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/yourusername/soundcloud-bandcamp-extractor/releases/tag/v1.0.0
