// SoundCloud to Bandcamp Link Extractor - Content Script (v2.0)
// Extracts playlist data from window.__sc_hydration + client_id from JS bundles

class SoundCloudLinkExtractor {
  constructor() {
    this.isExtracting = false;
    this.extractionQueue = [];
    this.lastExtractedUrl = null; // Track URL to detect SPA navigation
    this.setupMessageListener();
  }

  setupMessageListener() {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'ping') {
        sendResponse({ success: true, version: '2.0' });
        return true;
      }

      if (request.action === 'extractLinks') {
        const currentUrl = window.location.href;

        // Detect SPA navigation: if URL changed since last extraction, reset state
        if (this.lastExtractedUrl && this.lastExtractedUrl !== currentUrl) {
          console.log(`[SC-BC] SPA navigation detected: ${this.lastExtractedUrl} → ${currentUrl}`);
          this.isExtracting = false;
          this.extractionQueue = [];
          this.lastExtractedUrl = null;
        }

        if (this.isExtracting) {
          this.extractionQueue.push({ sendResponse, trackLinksOnly: request.trackLinksOnly, forceSearch: request.forceSearch, anyDownloadSource: request.anyDownloadSource });
          return true;
        }
        this.extractAllLinks(request.trackLinksOnly, request.forceSearch, request.anyDownloadSource)
          .then(result => sendResponse({ success: true, links: result.links, allTracks: result.allTracks, totalTracks: result.totalTracks }))
          .catch(error => sendResponse({ success: false, error: error.message }));
        return true;
      }

      return false;
    });
  }

  isPlaylistPage() {
    const path = window.location.pathname;
    return path.includes('/sets/') || path.includes('/playlist/');
  }

  getPlaylistTitle() {
    try {
      const hydration = this.getHydrationData();
      const playlistItem = hydration.find(item => item.hydratable === 'playlist');
      if (playlistItem?.data?.title) return playlistItem.data.title;
    } catch (_) { /* fall through */ }

    for (const sel of ['h1', 'meta[property="og:title"]']) {
      const el = document.querySelector(sel);
      if (el) {
        const text = sel.includes('meta') ? el.getAttribute('content') : el.textContent;
        if (text?.trim()) return text.trim();
      }
    }
    return document.title || 'Unknown Playlist';
  }

  getHydrationData() {
    // Direct access (already parsed by page JS)
    if (window.__sc_hydration && Array.isArray(window.__sc_hydration)) {
      console.log(`[SC-BC] Found window.__sc_hydration: ${window.__sc_hydration.length} entries`);
      return window.__sc_hydration;
    }

    // Fallback: parse from DOM script tags
    for (const script of document.querySelectorAll('script')) {
      const text = script.textContent || '';
      const match = text.match(/window\.__sc_hydration\s*=\s*(\[[\s\S]*?\]);/);
      if (match) {
        try { return JSON.parse(match[1]); } catch (_) { /* retry next */ }
      }
    }

    throw new Error('No SoundCloud hydration data found on this page');
  }

  async extractClientId() {
    // Method 1: Extract from SoundCloud's JS bundles (most reliable)
    const assetScripts = document.querySelectorAll('script[src*="a-v2.sndcdn.com/assets"]');
    for (const script of assetScripts) {
      try {
        const resp = await fetch(script.src, { credentials: 'omit' });
        if (!resp.ok) continue;
        const js = await resp.text();
        // client_id is a 32-char alphanumeric string
        const m = js.match(/client_id["']?\s*[:=]\s*["']([a-zA-Z0-9]{32})["']/);
        if (m) {
          console.log('[SC-BC] client_id extracted from JS bundle');
          return m[1];
        }
      } catch (_) { /* try next script */ }
    }

    // Method 2: Look for client_id in the page HTML (sometimes in inline scripts)
    const html = document.documentElement.outerHTML;
    const m = html.match(/client_id["']?\s*[:=]\s*["']([a-zA-Z0-9]{32})["']/);
    if (m) {
      console.log('[SC-BC] client_id extracted from page HTML');
      return m[1];
    }

    console.warn('[SC-BC] Could not extract client_id');
    return null;
  }

  async extractAllLinks(trackLinksOnly = false, forceSearch = false, anyDownloadSource = false) {
    if (this.isExtracting) throw new Error('Already extracting');
    this.isExtracting = true;
    this.lastExtractedUrl = window.location.href; // Lock URL for this extraction

    try {
      if (!this.isPlaylistPage()) {
        throw new Error('Navigate to a SoundCloud playlist page (URL must contain /sets/)');
      }

      const playlistTitle = this.getPlaylistTitle();
      console.log('========================================');
      console.log('[SC-BC] Extracting from:', playlistTitle);
      console.log(`[SC-BC] Method: window.__sc_hydration + SoundCloud API v2 (trackLinksOnly: ${trackLinksOnly}, forceSearch: ${forceSearch}, anyDownloadSource: ${anyDownloadSource})`);
      console.log('========================================');

      this.broadcast({ type: 'start', message: 'Parsing playlist data…', playlist: playlistTitle });

      // Step 1: Extract track data from hydration
      let trackData = this.extractTracksFromHydration();

      // Step 2: Fallback to DOM if hydration returned nothing
      if (trackData.length === 0) {
        console.warn('[SC-BC] Hydration returned 0 tracks → DOM fallback');
        trackData = await this.extractTracksFromDOM();
      }

      if (trackData.length === 0) {
        throw new Error('No tracks found in this playlist');
      }

      // Step 3: Extract client_id for API v2
      const clientId = await this.extractClientId();
      if (clientId) {
        console.log('[SC-BC] API v2 available – will use JSON extraction');
      } else {
        console.warn('[SC-BC] No client_id – falling back to HTML extraction');
      }

      this.broadcast({ type: 'tracks_found', total: trackData.length });

      // Step 4: Send to background for extraction (API v2 or HTML fallback)
      const bgResult = await this.requestBackgroundExtraction(trackData, playlistTitle, clientId, trackLinksOnly, forceSearch, anyDownloadSource);
      const extractedLinks = bgResult.linksFound || [];
      const allTrackResults = bgResult.allResults || [];

      console.log(`[SC-BC] Complete: ${extractedLinks.length} links from ${trackData.length} tracks`);
      this.broadcast({ type: 'complete', total: trackData.length, linksFound: extractedLinks.length });

      return {
        links: extractedLinks,
        allTracks: allTrackResults,
        totalTracks: trackData.length
      };

    } catch (error) {
      console.error('[SC-BC] Error:', error);
      this.broadcast({ type: 'error', message: error.message });
      throw error;
    } finally {
      this.isExtracting = false;
      if (this.extractionQueue.length > 0) {
        const next = this.extractionQueue.shift();
        this.extractAllLinks(next.trackLinksOnly || false, next.forceSearch || false, next.anyDownloadSource || false)
          .then(result => next.sendResponse({ success: true, links: result.links, allTracks: result.allTracks, totalTracks: result.totalTracks }))
          .catch(e => next.sendResponse({ success: false, error: e.message }));
      }
    }
  }

  extractTracksFromHydration() {
    try {
      const hydration = this.getHydrationData();

      // DEBUG: Log the structure for analysis
      const hydratables = hydration.map(h => h.hydratable);
      console.log('[SC-BC] Available hydratables:', hydratables);

      // Try multiple track sources in order of likelihood
      for (const src of ['playlist', 'systemPlaylist', 'sound', 'trackList', 'user']) {
        const entry = hydration.find(item => item.hydratable === src);
        if (!entry?.data) continue;

        let tracks = [];

        if (src === 'playlist' || src === 'systemPlaylist') {
          // Playlist: tracks are in a nested array
          tracks = entry.data.tracks || [];
          if (tracks.length === 0 && Array.isArray(entry.data)) {
            tracks = entry.data;
          }
          if (tracks.length > 0) {
            console.log(`[SC-BC] Found ${tracks.length} tracks via "${src}" hydratable`);
            return this.buildTrackList(tracks, entry.data.title || 'Playlist');
          }
        } else if (src === 'trackList' || src === 'sound') {
          // Some pages embed individual sounds
          const sound = entry.data;
          if (sound.permalink && sound.user?.permalink) {
            tracks = [sound];
          }
        } else if (src === 'user') {
          // User page: look for recent tracks in user data
          continue; // Too many false positives
        }
      }

      // Fallback: scan ALL hydration entries for track-like objects
      console.log('[SC-BC] Attempting deep scan of all hydration entries...');
      for (const entry of hydration) {
        const data = entry.data;
        if (!data || typeof data !== 'object') continue;

        // Check if data has tracks array at any level
        const candidates = this.findTrackArrays(data, 0);
        if (candidates.length > 0) {
          // Use the largest candidate array
          candidates.sort((a, b) => b.tracks.length - a.tracks.length);
          const best = candidates[0];
          console.log(`[SC-BC] Deep scan found ${best.tracks.length} tracks in "${entry.hydratable}"`);
          return this.buildTrackList(best.tracks, best.title || 'Playlist');
        }
      }

      console.warn('[SC-BC] No track data found in any hydration entry');
      return [];

    } catch (error) {
      console.warn('[SC-BC] Hydration extraction error:', error);
      return [];
    }
  }

  findTrackArrays(obj, depth) {
    if (depth > 3 || !obj || typeof obj !== 'object') return [];
    const results = [];

    if (Array.isArray(obj)) {
      // Check if this array looks like track data
      const trackLike = obj.filter(item =>
        item && typeof item === 'object' &&
        (item.permalink || item.title) &&
        (item.user || item.artist)
      );
      if (trackLike.length >= 2) {
        results.push({ tracks: trackLike, title: null });
      }
    }

    // Recurse into object properties
    for (const key of Object.keys(obj)) {
      if (key === 'tracks' && Array.isArray(obj[key])) {
        const trackLike = obj[key].filter(item =>
          item && typeof item === 'object' && (item.permalink || item.id)
        );
        if (trackLike.length > 0) {
          results.push({ tracks: trackLike, title: obj.title });
        }
      }
      const childResults = this.findTrackArrays(obj[key], depth + 1);
      results.push(...childResults);
    }

    return results;
  }

  buildTrackList(tracks, playlistTitle) {
    const seen = new Set();
    const fullTracks = [];
    const stubTracks = [];

    // Debug: show first 3 tracks' structure
    for (let i = 0; i < Math.min(3, tracks.length); i++) {
      const t = tracks[i];
      console.log(`[SC-BC] Track[${i}]:`, JSON.stringify(t).substring(0, 200));
    }

    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      if (!t) {
        console.log(`[SC-BC] Track[${i}] is falsy:`, typeof t, t);
        continue;
      }

      // Handle plain number (track ID reference)
      if (typeof t === 'number') {
        const stubId = `num-${t}`;
        if (seen.has(stubId)) continue;
        seen.add(stubId);
        stubTracks.push({
          id: t.toString(),
          trackId: t,
          url: null,
          title: `Track #${i + 1}`,
          artist: 'Unknown',
          index: i + 1,
          duration: 0,
          genre: ''
        });
        continue;
      }

      const permalink = t.permalink || t.permalink_url?.split('/').pop();
      const userPermalink = t.user?.permalink || (t.user?.permalink_url?.split('/').pop());
      const username = t.user?.username || t.user?.full_name || t.user?.permalink || 'Unknown';

      if (permalink && userPermalink) {
        // FULL track with permalink + user permalink
        const trackUrl = `https://soundcloud.com/${userPermalink}/${permalink}`;
        if (seen.has(trackUrl)) continue;
        seen.add(trackUrl);
        fullTracks.push({
          id: t.id ? t.id.toString() : `idx-${i}`,
          trackId: t.id,
          url: trackUrl,
          title: t.title || `Track ${i + 1}`,
          artist: username,
          index: i + 1,
          duration: t.duration || 0,
          genre: t.genre || ''
        });
      } else if (t.permalink_url) {
        // Has permalink_url -> parse path for user/permalink
        try {
          const url = new URL(t.permalink_url);
          const segs = url.pathname.split('/').filter(Boolean);
          if (segs.length >= 2) {
            const trackUrl = t.permalink_url;
            if (seen.has(trackUrl)) continue;
            seen.add(trackUrl);
            fullTracks.push({
              id: t.id ? t.id.toString() : `idx-${i}`,
              trackId: t.id,
              url: trackUrl,
              title: t.title || `Track ${i + 1}`,
              artist: username,
              index: i + 1,
              duration: t.duration || 0,
              genre: t.genre || ''
            });
          }
        } catch (_) { /* skip malformed URL */ }
      } else if (t.id) {
        // STUB track (no permalink/user, but has at least an ID)
        // Background can still fetch via API using trackId
        const stubId = `stub-${t.id}`;
        if (seen.has(stubId)) continue;
        seen.add(stubId);
        stubTracks.push({
          id: t.id.toString(),
          trackId: t.id,
          url: null,
          title: t.title || `Track #${i + 1}`,
          artist: username,
          index: i + 1,
          duration: t.duration || 0,
          genre: t.genre || ''
        });
      } else if (t && typeof t === 'object') {
        // CATCH-ALL: unknown object structure, include as stub anyway
        const uid = `unk-${i}`;
        if (seen.has(uid)) continue;
        seen.add(uid);
        stubTracks.push({
          id: `idx-${i}`,
          trackId: null,
          url: null,
          title: `Track #${i + 1}`,
          artist: 'Unknown',
          index: i + 1,
          duration: 0,
          genre: ''
        });
        console.log(`[SC-BC] Track[${i}]: unknown structure, included as stub`, JSON.stringify(t).substring(0, 150));
      }
      // Skip truly unidentifiable entries (null, undefined, primitive)
    }

    // Log diagnostic
    if (stubTracks.length > 0) {
      console.log(`[SC-BC] Track list: ${fullTracks.length} full + ${stubTracks.length} stubs = ${fullTracks.length + stubTracks.length} total`);
    }

    return [...fullTracks, ...stubTracks];
  }

  async requestBackgroundExtraction(trackData, playlistTitle, clientId, trackLinksOnly = false, forceSearch = false, anyDownloadSource = false) {
    const response = await chrome.runtime.sendMessage({
      action: 'extractBandcampLinks',
      tracks: trackData,
      playlistTitle,
      clientId,
      trackLinksOnly,
      forceSearch,
      anyDownloadSource
    });

    if (response?.success) return response.links || [];
    throw new Error(response?.error || 'Background extraction failed');
  }

  broadcast(data) {
    chrome.runtime.sendMessage({ action: 'progressUpdate', data }).catch(() => {});
  }

  // === DOM fallback (legacy) ===

  async extractTracksFromDOM() {
    await this.loadAllTracks();
    const elements = this.getTrackElements();
    console.log(`[SC-BC] DOM fallback: ${elements.length} elements`);

    const result = [];
    for (let i = 0; i < elements.length; i++) {
      if (!this.isInCurrentPlaylist(elements[i])) continue;
      const url = this.extractTrackUrl(elements[i]);
      const title = this.extractDOMTitle(elements[i]);
      if (url && title) {
        result.push({ id: `dom-${i}`, url, title: title.title, artist: title.artist, index: i + 1 });
      }
    }
    return result;
  }

  async loadAllTracks() {
    let sameCount = 0;
    for (let i = 0; i < 100; i++) {
      const count = this.getTrackElements().length;
      this.broadcast({ type: 'scrolling', current: i + 1, total: 100, tracksLoaded: count });
      window.scrollTo(0, document.body.scrollHeight);
      await new Promise(r => setTimeout(r, 2000));

      const newCount = this.getTrackElements().length;
      if (newCount === count) { sameCount++; if (sameCount >= 3) break; }
      else sameCount = 0;
      if (newCount >= 1000) break;
    }
  }

  getTrackElements() {
    const container = this.findPlaylistContainer();
    let elements = [];
    if (container) {
      for (const sel of ['li[class*="trackItem"]', 'div[class*="trackItem"]', '.trackItem', 'li.sound', 'div.sound']) {
        const found = container.querySelectorAll(sel);
        if (found.length > 0) { elements = Array.from(found); break; }
      }
    }
    if (elements.length === 0) {
      for (const sel of ['li[class*="trackItem"]', '.trackItem', 'li.sound', 'div.sound']) {
        const found = document.querySelectorAll(sel);
        if (found.length > 0) { elements = Array.from(found); break; }
      }
    }
    return elements;
  }

  findPlaylistContainer() {
    const path = window.location.pathname.replace(/^\//, '');
    for (const sel of ['div[class*="trackList"]', 'section[class*="trackList"]', 'div[class*="soundList"]', 'ul[class*="trackList"]']) {
      for (const el of document.querySelectorAll(sel)) {
        if (el.querySelector(`a[href*="?in=${path}"]`)) return el;
      }
    }
    return null;
  }

  isInCurrentPlaylist(el) {
    const container = this.findPlaylistContainer();
    if (container?.contains(el)) return true;
    const path = window.location.pathname.replace(/^\//, '');
    for (const link of el.querySelectorAll('a[href*="?in="]')) {
      if (link.href?.includes('?in=' + path)) return true;
    }
    return false;
  }

  extractTrackUrl(el) {
    const link = el.querySelector('a.trackItem__trackTitle') || el.querySelector('a[href*="/track/"]');
    if (link?.href) return link.href.split('?')[0];
    return null;
  }

  extractDOMTitle(el) {
    for (const link of el.querySelectorAll('a[href]')) {
      const href = link.href;
      const text = link.textContent.trim();
      if (!text || href.includes('bandcamp.com')) continue;
      try {
        const path = new URL(href.startsWith('http') ? href : window.location.origin + href).pathname.split('/').filter(Boolean);
        if (path.length >= 2 && !path.includes('sets') && !path.includes('track') && !path.includes('search')) {
          return { title: text, artist: path[0] };
        }
      } catch (_) { /* skip */ }
    }
    return null;
  }
}

// Initialize
const extractor = new SoundCloudLinkExtractor();
console.log('[SC-BC] v2.0 content script loaded (hydration + API v2)');
