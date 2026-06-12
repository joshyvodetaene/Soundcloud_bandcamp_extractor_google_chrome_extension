// SoundCloud to Bandcamp Link Extractor - Background Service Worker (v2.0)
// Uses SoundCloud API v2 as primary method, falls back to HTML hydration parsing
// Service worker keepalive prevents timeout during long extraction runs

console.log('[Background] v2.0 initializing…');

// ===== SERVICE WORKER LIFECYCLE =====

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    chrome.storage.local.set({
      soundcloudBandcampLinks: [],
      settings: { autoExtract: false, includeTrackNames: true }
    });
  }
  console.log('[Background] installed, reason:', details.reason);
});

// ===== KEEPALIVE HEARTBEAT =====
// Prevents MV3 service worker from terminating during long operations

let heartbeatInterval = null;

function startHeartbeat() {
  if (heartbeatInterval) return;
  heartbeatInterval = setInterval(() => {
    chrome.runtime.getPlatformInfo().catch(() => {});
  }, 20 * 1000);
}

function stopHeartbeat() {
  if (heartbeatInterval) {
    clearInterval(heartbeatInterval);
    heartbeatInterval = null;
  }
}

// ===== MESSAGE HANDLER =====

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  switch (request.action) {
    case 'getStoredLinks':
      chrome.storage.local.get(['soundcloudBandcampLinks'], (r) => {
        sendResponse({ links: r.soundcloudBandcampLinks || [] });
      });
      return true;

    case 'getStoredTracks':
      chrome.storage.local.get(['soundcloudBandcampTracks', 'soundcloudTotalTracks'], (r) => {
        sendResponse({ tracks: r.soundcloudBandcampTracks || [], totalTracks: r.soundcloudTotalTracks || 0 });
      });
      return true;

    case 'getExtractionStatus':
      chrome.storage.local.get(['extractionStatus'], (r) => {
        sendResponse({ status: r.extractionStatus || { running: false } });
      });
      return true;

    case 'clearStoredLinks':
      chrome.storage.local.remove(['soundcloudBandcampLinks', 'soundcloudBandcampTracks', 'soundcloudTotalTracks'], () => {
        sendResponse({ success: true });
      });
      return true;

    case 'saveLinks':
      chrome.storage.local.set({ soundcloudBandcampLinks: request.links }, () => {
        sendResponse({ success: true });
      });
      return true;

    case 'extractBandcampLinks':
      console.log(`[Background] Received extraction request: ${request.tracks?.length || 0} tracks, clientId: ${request.clientId ? 'yes' : 'no'}, trackLinksOnly: ${!!request.trackLinksOnly}`);

    // Mark extraction as running in storage immediately
    saveExtractionStatus({ running: true, startedAt: Date.now(), totalTracks: request.tracks?.length || 0, linksFound: 0 });
    // Clear old results so stale data from previous playlist doesn't show
    chrome.storage.local.remove(['soundcloudBandcampLinks', 'soundcloudBandcampTracks', 'soundcloudTotalTracks']).catch(() => {});

      extractBandcampLinks(request.tracks, request.playlistTitle, request.clientId, request.trackLinksOnly, request.forceSearch, request.anyDownloadSource)
        .then(result => {
          console.log(`[Background] Extraction complete: ${result.linksFound.length} links found`);
          // Save results to storage so popup can see them even if closed
          saveExtractionResults(result.allResults, result.linksFound, request.tracks.length);
          sendResponse({ success: true, links: result });
        })
        .catch(error => {
          console.error('[Background] Extraction failed:', error.message);
          saveExtractionStatus({ running: false, error: error.message });
          sendResponse({ success: false, error: error.message });
        });

      return true;
  }

  return false;
});

// ===== MAIN EXTRACTION ORCHESTRATOR =====

async function extractBandcampLinks(tracks, playlistTitle, clientId, trackLinksOnly = false, forceSearch = false, anyDownloadSource = false) {
  if (!tracks || tracks.length === 0) {
    saveExtractionStatus({ running: false, error: 'No tracks provided' });
    throw new Error('No tracks provided');
  }

  startHeartbeat();
  const startTime = Date.now();
  if (trackLinksOnly) {
    broadcastProgress({ type: 'info', message: 'Track-only mode: resolving album links…' });
  }

  try {
    // Determine if API v2 is likely to work (test it first)
    let apiAvailable = false;
    if (clientId) {
      apiAvailable = await testAPIAccess(clientId);
      if (apiAvailable) {
        console.log('[Background] API v2 accessible — using fast JSON extraction');
      } else {
        console.warn('[Background] API v2 not accessible — falling back to HTML');
        broadcastProgress({ type: 'info', message: 'API unavailable, using HTML extraction (slower but reliable)' });
      }
    }

    let result;

    if (apiAvailable) {
      // PLAN A: SoundCloud API v2
      result = await extractViaAPI(tracks, playlistTitle, clientId, trackLinksOnly, forceSearch, anyDownloadSource);
      if (result.linksFound.length === 0 && tracks.length > 5) {
        // If API returned 0 for many tracks, verify with HTML
        console.log('[Background] API returned 0 links — cross-checking with HTML…');
        broadcastProgress({ type: 'info', message: 'Cross-checking with HTML extraction…' });
        const htmlResult = await extractViaHTML(tracks, playlistTitle, trackLinksOnly, forceSearch, anyDownloadSource);
        if (htmlResult.linksFound.length > 0) result = htmlResult;
      }
    } else {
      // PLAN B: HTML hydration
      result = await extractViaHTML(tracks, playlistTitle, trackLinksOnly, forceSearch, anyDownloadSource);
    }

    // After normal extraction + validation, run force search for remaining tracks
    if (forceSearch && result.allResults) {
      const missingTracks = result.allResults.filter(ar => !ar.hasLink);
      if (missingTracks.length > 0) {
        console.log(`[Background] 🔍 Force search: scanning ${missingTracks.length} remaining tracks on Bandcamp…`);
        broadcastProgress({ type: 'info', message: `Force-searching ${missingTracks.length} tracks on Bandcamp…` });
        const forceFound = await forceSearchMissing(missingTracks, result.linksFound.length, tracks.length);
        // Merge force-search results back
        for (const ff of forceFound) {
          const arIdx = result.allResults.findIndex(ar => ar.index === ff.index);
          if (arIdx !== -1 && !result.allResults[arIdx].hasLink) {
            result.allResults[arIdx] = { ...result.allResults[arIdx], ...ff };
          }
          // Add to linksFound (avoid duplicates)
          if (!result.linksFound.find(l => l.url === ff.url)) {
            result.linksFound.push({
              url: ff.url,
              track: ff.track,
              artist: ff.artist,
              playlist: playlistTitle || '',
              index: ff.index,
              trackUrl: ff.trackUrl || '',
              source: 'force_search'
            });
          }
        }
        console.log(`[Background] Force search complete: +${forceFound.length} new links`);
        broadcastProgress({ type: 'info', message: `Force search: ${forceFound.length} new links found` });
      } else {
        console.log('[Background] All tracks already have links — skipping force search');
      }
    }

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    const resolvedMsg = trackLinksOnly ? ' (all track links)' : '';
    console.log(`[Background] Done in ${elapsed}s: ${result.linksFound.length} links${resolvedMsg} from ${tracks.length} tracks`);

    // Save final results to storage BEFORE returning (survives popup close)
    await saveExtractionResults(result.allResults, result.linksFound, tracks.length);

    return result;

  } finally {
    stopHeartbeat();
  }
}

// ===== API ACCESS TEST =====

async function testAPIAccess(clientId) {
  try {
    const res = await fetch(
      `https://api-v2.soundcloud.com/search/tracks?q=test&client_id=${clientId}&limit=1`,
      {
        signal: AbortSignal.timeout(5000),
        headers: {
          'Accept': 'application/json',
          'Origin': 'https://soundcloud.com',
          'Referer': 'https://soundcloud.com/',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      }
    );
    if (res.ok) {
      const data = await res.json();
      return !!data?.collection;
    }
    return false;
  } catch {
    return false; // Blocked, timeout, or error
  }
}

// ===== PLAN A: SoundCloud API v2 Extraction =====

async function extractViaAPI(tracks, playlistTitle, clientId, trackLinksOnly = false, forceSearch = false, anyDownloadSource = false) {
   const allResults = [];
   const links = [];
   const API_BASE = 'https://api-v2.soundcloud.com';
   const CONCURRENCY = 3;

   for (let i = 0; i < tracks.length; i += CONCURRENCY) {
     const batch = tracks.slice(i, i + CONCURRENCY);

     broadcastProgress({
       type: 'batch',
       current: i + 1,
       total: tracks.length,
       message: `Fetching tracks ${i + 1}–${Math.min(i + CONCURRENCY, tracks.length)} via API`
     });

     const results = await Promise.allSettled(
       batch.map(track => fetchTrackViaAPI(track, clientId, API_BASE, trackLinksOnly))
     );

     for (let j = 0; j < results.length; j++) {
       const r = results[j];
       const track = batch[j];
       const trackNum = i + j + 1;
       const found = r.status === 'fulfilled' && r.value;

       allResults.push({
         url: found ? r.value.url : null,
         track: track.title,
         artist: track.artist,
         index: trackNum,
         trackUrl: track.url,
         source: found ? r.value.source : null,
         hasLink: !!found
       });

       if (found) {
         links.push(r.value);
         broadcastProgress({
           type: 'link_found',
           current: trackNum,
           total: tracks.length,
           linksFound: links.length,
           trackTitle: track.title,
           message: `✓ #${trackNum}: Bandcamp link found`
         });
       } else {
         broadcastProgress({
           type: 'no_link',
           current: trackNum,
           total: tracks.length,
           linksFound: links.length,
           trackTitle: track.title,
           message: `✗ #${trackNum}: no link`
         });
       }
     }

     // Small delay between batches
     if (i + CONCURRENCY < tracks.length) await delay(300 + Math.random() * 500);
   }

   // ============================================
   // Validate ALL found links in parallel
   // Remove 404s and try to find replacements
   // ============================================
   if (links.length > 0) {
     broadcastProgress({ type: 'info', message: `Validating ${links.length} links…` });
     const validResults = await validateAllLinks(links, allResults, anyDownloadSource);
     links.length = 0;
     links.push(...validResults.links);
     allResults.length = 0;
     allResults.push(...validResults.allResults);
   }

   return { allResults, linksFound: links };
}

async function fetchTrackViaAPI(track, clientId, API_BASE, trackLinksOnly = false) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      // Use trackId if available, otherwise resolve by URL
      const url = track.trackId
        ? `${API_BASE}/tracks/${track.trackId}?client_id=${clientId}`
        : null;

      if (!url) {
        // Fall back to resolve endpoint
        return await fetchTrackByURL(track, clientId, API_BASE, trackLinksOnly);
      }

      const response = await fetch(url, {
        credentials: 'omit',
        headers: {
          'Accept': 'application/json, text/javascript, */*; q=0.01',
          'Origin': 'https://soundcloud.com',
          'Referer': 'https://soundcloud.com/',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        },
        signal: AbortSignal.timeout(10000)
      });

      if (!response.ok) {
        if (response.status === 429) {
          await delay(2000 * (attempt + 1));
          continue;
        }
        if (response.status === 401 || response.status === 403) {
          throw new Error('API access denied');
        }
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();
      // Update track with REAL data from API response (stub tracks only have fake names)
      // IMPORTANT: mutate in-place so allResults sees real names
      if (data.title && track.title !== data.title) {
        track.title = data.title;
      }
      const realArtist = data.user?.username || data.user?.permalink || '';
      if (realArtist && (track.artist === 'Unknown' || !track.artist || track.artist.startsWith('Track #'))) {
        track.artist = realArtist;
      }
      return await findBandcampLinkInTrackData(data, track, null, trackLinksOnly);

    } catch (error) {
      if (error.name === 'AbortError') continue;
      if (error.message === 'API access denied') throw error;
      if (attempt === 0) continue; // retry once
      console.warn(`[API] Failed track ${track.trackId || track.title}: ${error.message}`);
      // Fall back to HTML for this individual track
      return fetchSingleTrackHTML(track, null, trackLinksOnly);
    }
  }
  return null;
}

async function fetchTrackByURL(track, clientId, API_BASE, trackLinksOnly = false) {
  try {
    if (!track.url) return null; // can't resolve stub tracks via URL
    const response = await fetch(
      `${API_BASE}/resolve?url=${encodeURIComponent(track.url)}&client_id=${clientId}`,
      {
        credentials: 'omit',
        headers: {
          'Accept': 'application/json',
          'Origin': 'https://soundcloud.com',
          'Referer': 'https://soundcloud.com/',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        },
        signal: AbortSignal.timeout(10000)
      }
    );
    if (!response.ok) throw new Error(`Resolve HTTP ${response.status}`);
    const data = await response.json();
    return await findBandcampLinkInTrackData(data, track, null, trackLinksOnly);
  } catch (error) {
    console.warn(`[API] Resolve failed for ${track.title}: ${error.message}`);
    return fetchSingleTrackHTML(track, null, trackLinksOnly);
  }
}

async function findBandcampLinkInTrackData(data, track, playlistTitle, trackLinksOnly = false) {
  const searchFields = [
    data.description,
    data.tag_list,
    data.purchase_url,
    data.purchase_title,
    data.license,
    data.genre,
    data.label_name,
    data.label?.name,
    data.publisher_artist?.description,
    data.publisher_artist?.website,
    data.label?.description,
    data.label?.website,
    data.user?.description,
    data.user?.website,
    data.user?.website_title
  ].filter(s => s && typeof s === 'string');

  let hasBandcampMention = false;

  for (const field of searchFields) {
    const bcUrl = extractBandcampLink(field);
    if (bcUrl) {
      // If trackLinksOnly is on, resolve album URLs to individual track URLs
      if (trackLinksOnly) {
        const resolved = await resolveIfAlbum(bcUrl, track.title, track.artist);
        if (!resolved) continue; // can't resolve → skip this link
        return {
          url: resolved,
          track: track.title,
          artist: track.artist,
          playlist: playlistTitle || '',
          index: track.index,
          trackUrl: track.url,
          source: 'direct'
        };
      }
      return {
        url: bcUrl,
        track: track.title,
        artist: track.artist,
        playlist: playlistTitle || '',
        index: track.index,
        trackUrl: track.url,
        source: 'direct'
      };
    }
    // Check for bandcamp mention WITHOUT URL
    if (!hasBandcampMention && /bandcamp/i.test(field) && !/https?:\/\/(?:[a-zA-Z0-9-]+\.)?bandcamp\.com/i.test(field)) {
      hasBandcampMention = true;
    }
  }

  // No direct URL found, but track mentions Bandcamp → search for it
  if (hasBandcampMention && track.artist && track.title) {
    const foundUrl = await searchBandcampForTrack(track.artist, track.title);
    if (foundUrl) {
      // If trackLinksOnly is on, resolve search result to track URL
      if (trackLinksOnly) {
        const resolved = await resolveIfAlbum(foundUrl, track.title, track.artist);
        if (!resolved) return null;
        console.log(`[Background] 🔍 Found bandcamp TRACK link via search: ${resolved}`);
        return {
          url: resolved,
          track: track.title,
          artist: track.artist,
          playlist: playlistTitle || '',
          index: track.index,
          trackUrl: track.url,
          source: 'search'
        };
      }
      console.log(`[Background] 🔍 Found bandcamp link via search for "${track.artist} - ${track.title}": ${foundUrl}`);
      return {
        url: foundUrl,
        track: track.title,
        artist: track.artist,
        playlist: playlistTitle || '',
        index: track.index,
        trackUrl: track.url,
        source: 'search'
      };
    }
  }

  return null;
}
/**
 * When trackLinksOnly is active: if URL is an album link, resolve to individual track.
 * If /track/ → return as-is.
 * If /album/ → try to resolve; if fail → return null (skip, only track links allowed).
 * Other types (fan page, etc.) → keep as-is.
 */
async function resolveIfAlbum(url, scTitle, scArtist) {
  if (!url) return null;
  if (url.includes('/track/')) return url; // already a single track link — perfect

  // Non-album URLs (fan page, home page, etc.) are not album links — keep them
  if (!url.includes('/album/')) {
    console.log(`[Background] ⏭ Not an album link, keeping: ${url}`);
    return url;
  }

  console.log(`[Background] 🔄 Resolving album link to track: "${scTitle}" in ${url}`);
  const resolved = await resolveAlbumToTrack(url, scTitle, scArtist);
  if (resolved) {
    console.log(`[Background] ✅ Resolved "${scTitle}" → ${resolved}`);
    return resolved;
  }

  // Album could not be resolved — skip it in trackLinksOnly mode
  console.log(`[Background] ❌ Skipping unresolvable album: ${url}`);
  return null;
}

async function resolveAlbumToTrack(albumUrl, scTitle, scArtist) {
  try {
    // Use a more browser-like request with proper headers
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);

    const response = await fetch(albumUrl, {
      credentials: 'omit',
      headers: {
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'Referer': 'https://bandcamp.com/',
        'Accept-Language': 'en-US,en;q=0.9'
      },
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!response.ok) {
      console.warn(`[Background] ⚠ Album page HTTP ${response.status} for ${albumUrl}`);
      return null;
    }

    const html = await response.text();

    // ============================================
    // METHOD 1: Parse JSON-LD structured data
    // ============================================
    const jsonldRegex = /<script\s+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    for (const match of html.matchAll(jsonldRegex)) {
      try {
        const data = JSON.parse(match[1].trim());
        // Bandcamp JSON-LD: track is ItemList with itemListElement[]
        // or a flat array of MusicRecording
        const trackContainer = data?.track;
        if (!trackContainer) continue;
        const items = Array.isArray(trackContainer)
          ? trackContainer
          : (trackContainer?.itemListElement || []);
        for (const entry of items) {
          const item = entry?.item || entry;
          const bcTitle = item?.name;
          // URL can be @id or mainEntityOfPage
          const bcUrl = item?.['@id'] || item?.mainEntityOfPage || entry?.url || '';
          if (bcTitle && bcUrl && titlesMatch(scTitle, bcTitle)) {
            const clean = cleanBandcampUrl(bcUrl);
            if (clean) {
              console.log(`[Background] ✅ Resolved "${scTitle}" → ${clean} (JSON-LD)`);
              return clean;
            }
          }
        }
      } catch (_) { /* try next script tag */ }
    }

    // ============================================
    // METHOD 2: Parse HTML tracklist table
    // ============================================
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html');

      // Select all track rows in the track_list table
      const trackRows = doc.querySelectorAll(
        '#track_table tr.track_row_view, ' +
        'table.track_list tr.track_row_view, ' +
        'tr.track_row_view'
      );

      for (const row of trackRows) {
        const titleLink = row.querySelector('a[href*="/track/"]');
        if (!titleLink) continue;
        const name = (titleLink.querySelector('.track-title') || titleLink).textContent.trim();
        const href = titleLink.getAttribute('href');
        if (name && href && titlesMatch(scTitle, name)) {
          const base = new URL(albumUrl);
          const fullUrl = cleanBandcampUrl(new URL(href, base.origin).href);
          if (fullUrl) {
            console.log(`[Background] ✅ Resolved "${scTitle}" → ${fullUrl} (HTML)`);
            return fullUrl;
          }
        }
      }

      // Fallback: any a[href*="/track/"] on the page with matching text
      const allTrackLinks = doc.querySelectorAll('a[href*="/track/"]');
      for (const link of allTrackLinks) {
        const name = (link.querySelector('.track-title') || link).textContent.trim();
        const href = link.getAttribute('href');
        if (!name || !href) continue;
        // Skip if this was already checked in the table method
        if (href === '#' || href.startsWith('#')) continue;
        if (titlesMatch(scTitle, name)) {
          const base = new URL(albumUrl);
          const fullUrl = cleanBandcampUrl(new URL(href, base.origin).href);
          if (fullUrl) {
            console.log(`[Background] ✅ Resolved "${scTitle}" → ${fullUrl} (HTML fallback)`);
            return fullUrl;
          }
        }
      }
    } catch (_) { /* DOM parsing failed */ }

    // ============================================
    // METHOD 3: Parse TralbumData JS variable
    // Bandcamp embeds all track data in a JS variable:
    //   var TralbumData = { ... };
    // Contains: trackinfo[], artist, title, url, etc.
    // This is the most reliable method!
    // ============================================
    try {
      const tralbumMatch = html.match(/var\s+TralbumData\s*=\s*(\{[\s\S]*?\});/);
      if (tralbumMatch) {
        const tralbumData = JSON.parse(tralbumMatch[1]);
        const trackInfo = tralbumData.trackinfo || [];
        if (trackInfo.length > 0) {
          console.log(`[Background] Found ${trackInfo.length} tracks in TralbumData`);
          for (const t of trackInfo) {
            const bcTitle = t.title || '';
            const bcUrl = t.track_url || (t.title ? titleToSlug(t.title) : '');
            if (bcTitle && titlesMatch(scTitle, bcTitle)) {
              if (bcUrl.startsWith('http')) {
                return cleanBandcampUrl(bcUrl);
              }
              // Build full URL from slug
              const base = new URL(albumUrl).origin;
              const slug = titleToSlug(bcTitle);
              return cleanBandcampUrl(`${base}/track/${slug}`);
            }
          }
        }
      }
    } catch (_) { /* TralbumData parse failed */ }

    // ============================================
    // METHOD 4: Try Bandcamp's own search endpoint
    // for finding the track on this specific album
    // ============================================
    // Extract band/album identifiers from URL
    const pathParts = new URL(albumUrl).pathname.split('/').filter(Boolean);
    if (pathParts.length >= 2) {
      const albumSlug = pathParts[pathParts.length - 1];
      try {
        // Bandcamp's search API sometimes returns album contents
        const searchQuery = encodeURIComponent(`${scArtist} ${scTitle} ${albumSlug}`);
        const searchRes = await fetch(
          `https://bandcamp.com/api/search/1?q=${searchQuery}&page=1`,
          {
            headers: {
              'Accept': 'application/json',
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
              'Referer': 'https://bandcamp.com/'
            },
            signal: AbortSignal.timeout(6000)
          }
        );
        if (searchRes.ok) {
          const searchData = await searchRes.json();
          const items = searchData?.auto?.results || searchData?.results || [];
          for (const item of items) {
            if (item.type === 't' && item.url && titlesMatch(scTitle, item.title)) {
              const clean = cleanBandcampUrl(item.url);
              if (clean) {
                console.log(`[Background] ✅ Resolved "${scTitle}" → ${clean} (search API)`);
                return clean;
              }
            }
          }
        }
      } catch (_) { /* search API failed */ }
    }

    // ============================================
    // METHOD 5: Slug-based track URL construction
    // Build a URL from the SoundCloud title slug.
    // No fetch needed for album page — just a quick HEAD.
    // Try many slug variations for maximum matches.
    // ============================================
    try {
      const albumParsed = new URL(albumUrl);
      const baseOrigin = albumParsed.origin; // e.g. https://artist.bandcamp.com
      const slug = titleToSlug(scTitle);

      // Generate ALL plausible slug variations
      const slugCandidates = new Set();
      slugCandidates.add(slug);                           // the main slug
      slugCandidates.add(slug.replace(/-\d+$/, ''));      // without trailing number
      slugCandidates.add(slug.replace(/-/g, ''));          // collapsed (no hyphens)
      // Truncated versions (Bandcamp often truncates long titles)
      const parts = slug.split('-');
      if (parts.length > 4) {
        for (let len = 4; len <= parts.length; len++) {
          slugCandidates.add(parts.slice(0, len).join('-'));
        }
      }
      // Remove common filler words
      const filtered = parts.filter(w => !['the', 'a', 'an', 'of', 'in', 'on', 'at', 'my', 'your', 'feat', 'ft'].includes(w)).join('-');
      if (filtered !== slug) slugCandidates.add(filtered);

      for (const candidate of [...slugCandidates]) {
        const trackUrl = `${baseOrigin}/track/${candidate}`;
        try {
          const headRes = await fetch(trackUrl, {
            method: 'HEAD',
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
              'Referer': baseOrigin + '/'
            },
            signal: AbortSignal.timeout(4000)
          });
          if (headRes.ok || headRes.status === 200 || headRes.status === 206) {
            const clean = cleanBandcampUrl(trackUrl);
            if (clean) {
              console.log(`[Background] ✅ Resolved "${scTitle}" → ${clean} (slug)`);
              return clean;
            }
          }
        } catch (_) { /* HEAD failed — try next candidate */ }
      }
    } catch (_) { /* URL parsing failed */ }

    console.log(`[Background] Could not resolve album link: ${albumUrl}`);
    return null;

  } catch (error) {
    console.warn(`[Background] ⚠ Failed to fetch album page ${albumUrl}: ${error.message}`);
    return null;
  }
}

function titlesMatch(a, b) {
  if (!a || !b) return false;
  const norm = s => s.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
  const na = norm(a);
  const nb = norm(b);
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  return false;
}

function titleToSlug(title) {
  if (!title) return '';
  // Bandcamp slug rules:
  // - lowercase
  // - remove apostrophes, quotes, special chars
  // - replace non-alphanumeric with hyphens
  // - collapse multiple hyphens
  // - trim leading/trailing hyphens
  // - SoundCloud often has "feat.", "ft.", "(Official Video)" etc.
  let slug = title.toLowerCase();
  // Remove bracketed content that Bandcamp doesn't use
  slug = slug.replace(/\(.*?\)/g, '');
  slug = slug.replace(/\[.*?\]/g, '');
  // Remove common SoundCloud suffixes
  slug = slug.replace(/\s*(feat\.?|ft\.?)\s.*$/, '');
  slug = slug.replace(/\s*(official\s+(video|audio|lyric|music|visualizer))/g, '');
  slug = slug.replace(/\s*(hd|4k|audio|lyrics?)\s*$/i, '');
  // Remove special musical symbols
  slug = slug.replace(/[♥♡★☆♪♫øØ]/g, '');
  slug = slug.replace(/[''´`"“”]+/g, '');
  slug = slug.replace(/[^a-z0-9]+/g, '-');
  slug = slug.replace(/^-+|-+$/g, '');
  slug = slug.replace(/-+/g, '-');
  // Limit length
  if (slug.length > 60) slug = slug.substring(0, 60).replace(/-+$/, '');
  return slug;
}

async function searchBandcampForTrack(artist, title) {
  // Use Bandcamp's own search API to find the track
  const searchTerms = [artist, title].filter(Boolean).join(' ');
  const query = encodeURIComponent(searchTerms);

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(
        `https://bandcamp.com/api/search/1?q=${query}&page=1`,
        {
          headers: {
            'Accept': 'application/json',
            'Referer': 'https://bandcamp.com/',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
          },
          signal: AbortSignal.timeout(8000)
        }
      );

      if (!response.ok) {
        if (response.status === 429) {
          await delay(3000 * (attempt + 1));
          continue;
        }
        return null;
      }

      const data = await response.json();
      const artistLower = artist.toLowerCase();
      const titleLower = title.toLowerCase();

      // Priority 1: Tracks with matching artist
      if (data.tracks?.length > 0) {
        for (const t of data.tracks) {
          const trackArtist = (t.artist || '').toLowerCase();
          const trackName = (t.name || t.title || '').toLowerCase();
          const artistMatch = trackArtist.includes(artistLower) || artistLower.includes(trackArtist);
          const titleMatch = trackName.includes(titleLower) || titleLower.includes(trackName);
          if (artistMatch && titleMatch) {
            const url = cleanBandcampUrl(t.url || t.track_url || t.trackUrl);
            if (url) return url;
          }
        }
        // Fallback: first track with matching artist
        for (const t of data.tracks) {
          const trackArtist = (t.artist || '').toLowerCase();
          if (trackArtist.includes(artistLower) || artistLower.includes(trackArtist)) {
            const url = cleanBandcampUrl(t.url || t.track_url || t.trackUrl);
            if (url) return url;
          }
        }
      }

      // Priority 2: Matching albums (might be a bandcamp-album-track)
      if (data.albums?.length > 0) {
        for (const a of data.albums) {
          const albumArtist = (a.artist || '').toLowerCase();
          const albumName = (a.name || a.title || '').toLowerCase();
          const artistMatch = albumArtist.includes(artistLower) || artistLower.includes(albumArtist);
          const titleMatch = albumName.includes(titleLower) || titleLower.includes(albumName);
          if (artistMatch && (titleMatch || albumName.includes(titleLower.substring(0, 8)))) {
            const url = cleanBandcampUrl(a.url || a.album_url || a.albumUrl);
            if (url) return url;
          }
        }
      }

      return null;

    } catch (error) {
      if (error.name === 'AbortError' && attempt === 0) continue;
      return null;
    }
  }
  return null;
}

/**
 * Force-search Bandcamp for ALL tracks that didn't find a link.
 * Searches in parallel batches for speed.
 * Only runs when forceSearch option is enabled.
 */
async function forceSearchMissing(missingTracks, existingLinkCount, totalTracks) {
  if (!missingTracks || missingTracks.length === 0) return [];
  
  const found = [];
  const CONCURRENCY = 4;
  const BATCH_DELAY = 800;
  
  for (let i = 0; i < missingTracks.length; i += CONCURRENCY) {
    const batch = missingTracks.slice(i, i + CONCURRENCY);
    
    broadcastProgress({
      type: 'info',
      message: `Force search: ${i + 1}–${Math.min(i + CONCURRENCY, missingTracks.length)}/${missingTracks.length}`
    });
    
    const results = await Promise.allSettled(
      batch.map(mt => searchBandcampForTrack(mt.artist, mt.track))
    );
    
    for (let j = 0; j < results.length; j++) {
      const r = results[j];
      const track = batch[j];
      const url = r.status === 'fulfilled' ? r.value : null;
      
      if (url) {
        // Validate the found URL too
        const valid = await validateBandcampLink(url, 5000);
        if (valid.valid === true) {
          found.push({
            url: url,
            track: track.track,
            artist: track.artist,
            index: track.index,
            trackUrl: track.trackUrl || '',
            hasLink: true,
            source: 'force_search'
          });
          broadcastProgress({
            type: 'link_found',
            current: existingLinkCount + found.length,
            total: totalTracks,
            linksFound: existingLinkCount + found.length,
            trackTitle: track.track,
            message: `🔍 Force-search found: ${track.track}`
          });
        }
      }
    }
    
    // Polite delay between batches to avoid rate limiting
    if (i + CONCURRENCY < missingTracks.length) await delay(BATCH_DELAY + Math.random() * 400);
  }
  
  return found;
}

// ===== PLAN B: HTML Hydration Extraction =====

async function extractViaHTML(tracks, playlistTitle, trackLinksOnly = false, forceSearch = false, anyDownloadSource = false) {
   const allResults = [];
   const links = [];
   const CONCURRENCY = 3;

   for (let i = 0; i < tracks.length; i += CONCURRENCY) {
     const batch = tracks.slice(i, i + CONCURRENCY);

     broadcastProgress({
       type: 'batch',
       current: i + 1,
       total: tracks.length,
       message: `Fetching tracks ${i + 1}–${Math.min(i + CONCURRENCY, tracks.length)} via HTML`
     });

     const results = await Promise.allSettled(
       batch.map(track => fetchSingleTrackHTML(track, playlistTitle, trackLinksOnly))
     );

     for (let j = 0; j < results.length; j++) {
       const r = results[j];
       const track = batch[j];
       const trackNum = i + j + 1;
       const found = r.status === 'fulfilled' && r.value;

       allResults.push({
         url: found ? r.value.url : null,
         track: track.title,
         artist: track.artist,
         index: trackNum,
         trackUrl: track.url,
         source: found ? (r.value.source || 'direct') : null,
         hasLink: !!found
       });

       if (found) {
         links.push(r.value);
         broadcastProgress({
           type: 'link_found',
           current: trackNum,
           total: tracks.length,
           linksFound: links.length,
           trackTitle: track.title
         });
       } else {
         broadcastProgress({
           type: 'no_link',
           current: trackNum,
           total: tracks.length,
           linksFound: links.length,
           trackTitle: track.title
         });
       }
     }

     if (i + CONCURRENCY < tracks.length) await delay(500 + Math.random() * 500);
   }

   // ============================================
   // Validate ALL found links in parallel
   // Remove 404s and try to find replacements
   // ============================================
   if (links.length > 0) {
     broadcastProgress({ type: 'info', message: `Validating ${links.length} links…` });
     const validResults = await validateAllLinks(links, allResults, anyDownloadSource);
     links.length = 0;
     links.push(...validResults.links);
     allResults.length = 0;
     allResults.push(...validResults.allResults);
   }

   return { allResults, linksFound: links };
}

async function fetchSingleTrackHTML(track, playlistTitle, trackLinksOnly = false) {
  // Cannot fetch HTML for stub tracks (no URL); API path handles these via trackId
  if (!track.url) return null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(track.url, {
        credentials: 'include',
        headers: {
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0'
        },
        signal: AbortSignal.timeout(15000)
      });

      if (!response.ok) {
        if (response.status === 429) {
          await delay(3000 * (attempt + 1));
          continue;
        }
        throw new Error(`HTTP ${response.status}`);
      }

      const html = await response.text();

      // PRIMARY: Parse __sc_hydration from HTML text
      const match = html.match(/window\.__sc_hydration\s*=\s*(\[[\s\S]*?\]);/);
      if (match) {
        try {
          const hydration = JSON.parse(match[1]);
          const soundEntry = hydration.find(item => item.hydratable === 'sound');
          if (soundEntry?.data) {
            const bcLink = await findBandcampLinkInTrackData(soundEntry.data, track, playlistTitle, trackLinksOnly);
            if (bcLink) return bcLink;
          }
        } catch (_) { /* continue to fallback */ }
      }

      // FALLBACK: DOMParser
      try {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const visited = new Set();
        for (const link of doc.querySelectorAll('a[href*="bandcamp.com"]')) {
          const cleanUrl = cleanBandcampUrl(link.href);
          if (!cleanUrl || visited.has(cleanUrl)) continue;
          visited.add(cleanUrl);

          // If trackLinksOnly is on, resolve album links
          if (trackLinksOnly) {
            const resolved = await resolveIfAlbum(cleanUrl, track.title, track.artist);
            if (!resolved) continue; // skip album that can't be resolved
            return { url: resolved, track: track.title, artist: track.artist, playlist: playlistTitle, index: track.index, trackUrl: track.url };
          }

          return { url: cleanUrl, track: track.title, artist: track.artist, playlist: playlistTitle, index: track.index, trackUrl: track.url };
        }
      } catch (_) { /* DOM parsing failed */ }

      return null;

    } catch (error) {
      if (error.name === 'AbortError' || error.name === 'TypeError') {
        // Network error (possibly blocked) - skip this track
        return null;
      }
      if (attempt === 0) continue;
      return null;
    }
  }
  return null;
}

// ===== BANDCAMP LINK DETECTION =====

function extractBandcampLink(text) {
  if (!text || typeof text !== 'string') return null;

  // Priority 1: Specific Bandcamp paths (album/track/music/merch/download)
  const specific = text.match(/https?:\/\/(?:[a-zA-Z0-9-]+\.)?bandcamp\.com\/(?:album|track|music|merch|download)\/[a-zA-Z0-9_\/-]+/gi);
  if (specific) {
    for (const url of specific) {
      const cleaned = cleanBandcampUrl(url);
      if (cleaned) return cleaned;
    }
  }

  // Priority 2: Markdown-style [text](url)
  const md = text.matchAll(/\[([^\]]*)\]\((https?:\/\/(?:[a-zA-Z0-9-]+\.)?bandcamp\.com\/[^)]+)\)/gi);
  for (const m of md) {
    const cleaned = cleanBandcampUrl(m[2]);
    if (cleaned) return cleaned;
  }

  // Priority 3: Any bandcamp.com URL
  const generic = text.match(/https?:\/\/(?:[a-zA-Z0-9-]+\.)?bandcamp\.com\/[a-zA-Z0-9_\/%-]+/gi);
  if (generic) {
    for (const url of generic) {
      const cleaned = cleanBandcampUrl(url);
      if (cleaned) return cleaned;
    }
  }

  return null;
}

function cleanBandcampUrl(url) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.endsWith('bandcamp.com')) return null;
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return null;
  }
}

// ===== UTILITIES =====

/**
 * Post-process all found links: validate each, replace 404s via fallback search.
 * If anyDownloadSource is enabled, add SoundCloud fallback for broken links.
 * Runs in parallel for maximum speed.
 * 
 * @param {Array} links - Found Bandcamp links
 * @param {Array} allResults - All track results (with/without links)
 * @param {boolean} anyDownloadSource - If true, add SoundCloud fallback for 404s
 */
async function validateAllLinks(links, allResults, anyDownloadSource = false) {
   if (!links || links.length === 0) return { links: [], allResults };

   // Build a map of index → linkEntry for quick lookup
   const linkMap = new Map();
   links.forEach((link, idx) => { linkMap.set(link.index, { link, idx }); });

   // Validate all links in parallel
   const validations = await Promise.allSettled(
     links.map(link => validateBandcampLink(link.url))
   );

   const finalLinks = [];
   const needsReplacement = []; // tracks needing fallback search

   for (let i = 0; i < validations.length; i++) {
     const v = validations[i];
     const link = links[i];
     const result = v.status === 'fulfilled' ? v.value : { valid: null, url: link.url };

     if (result.valid === true) {
       // Link is good — keep it
       finalLinks.push(link);
     } else if (result.valid === false) {
       // 404 — try to find a replacement via search
       console.log(`[Background] 🔄 Link 404, searching replacement for "${link.track}"…`);
       const replacement = await searchBandcampForTrack(link.artist, link.track);
       if (replacement) {
         // Validate the replacement too
         const repValid = await validateBandcampLink(replacement, 5000);
         if (repValid.valid === true) {
           const newLink = { ...link, url: replacement, source: 'replaced_404' };
           finalLinks.push(newLink);
         } else {
           needsReplacement.push({ link, reason: 'replacement_also_broken' });
         }
       } else {
         // No Bandcamp replacement found
         if (anyDownloadSource) {
           // Try alternative source (SoundCloud fallback)
           console.log(`[Background] 🔗 No Bandcamp replacement, trying alternative source for "${link.track}"…`);
           const altSource = await searchAlternativeSources(link);
           if (altSource) {
             finalLinks.push(altSource);
             console.log(`[Background] ✓ Alternative source found: ${altSource.source}`);
           } else {
             needsReplacement.push({ link, reason: 'no_alternative_source' });
           }
         } else {
           needsReplacement.push({ link, reason: 'no_replacement_found' });
         }
       }
     } else {
       // Network error / timeout — keep link but mark uncertain
       if (result.status && result.status !== 200 && result.status !== 206) {
         console.log(`[Background] ⚠ Keeping link despite HTTP ${result.status}: ${link.url}`);
       }
       finalLinks.push(link);
     }
   }

   // Update allResults: remove invalidated entries, mark replacements
   for (const orphan of needsReplacement) {
     const entry = linkMap.get(orphan.link.index);
     if (entry) {
       const arIdx = allResults.findIndex(ar => ar.index === orphan.link.index);
       if (arIdx !== -1) {
         allResults[arIdx].hasLink = false;
       }
     }
   }

   // Update allResults for replaced links (url changed)
   for (const link of finalLinks) {
     const arIdx = allResults.findIndex(ar => ar.index === link.index);
     if (arIdx !== -1) {
       if (link.source === 'replaced_404' || link.source === 'soundcloud_fallback') {
         allResults[arIdx].url = link.url;
         allResults[arIdx].source = link.source;
         allResults[arIdx].hasLink = true;
       }
     }
   }

   return { links: finalLinks, allResults };
}

/**
 * Search for alternative download sources when Bandcamp link is not available.
 * Returns SoundCloud track URL as primary fallback (always available).
 * 
 * @param {Object} link - Link object with url, track, artist, trackUrl, index
 * @returns {Promise<Object|null>} - Alternative source link or null
 */
async function searchAlternativeSources(link) {
  if (!link || !link.trackUrl) return null;

  try {
    // Primary fallback: SoundCloud track URL (always available, user can stream/download)
    const scUrl = link.trackUrl;
    if (scUrl && scUrl.includes('soundcloud.com')) {
      return {
        url: scUrl,
        track: link.track,
        artist: link.artist,
        playlist: link.playlist || '',
        index: link.index,
        trackUrl: scUrl,
        source: 'soundcloud_fallback'
      };
    }
  } catch (error) {
    console.warn(`[Background] Failed to get alternative source for "${link.track}":`, error.message);
  }

  return null;
}

/**
 * Validate a Bandcamp URL by issuing a fast HEAD request.
 * Does NOT fetch the full page — just checks HTTP status.
 * 
 * @param {string} url - The Bandcamp URL to validate
 * @param {number} [timeout=5000] - Request timeout in ms
 * @returns {Promise<{valid: boolean|null, url: string, status?: number}>}
 *   { valid: true, url }  → link exists and is accessible
 *   { valid: false, url }  → link returns 404 (definitely broken)
 *   { valid: null, url }   → network error / timeout (uncertain, keep anyway)
 */
async function validateBandcampLink(url, timeout = 5000) {
  if (!url) return { valid: null, url };

  try {
    const response = await fetch(url, {
      method: 'HEAD',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://bandcamp.com/'
      },
      signal: AbortSignal.timeout(timeout)
    });

    if (response.ok || response.status === 206) {
      return { valid: true, url };
    }

    if (response.status === 404) {
      console.log(`[Background] 🔍 Link 404 (broken): ${url}`);
      return { valid: false, url, status: 404 };
    }

    // Other status codes (3xx redirects, 401, 403, 429, 5xx) — uncertain
    console.log(`[Background] ⚠ Link HTTP ${response.status}: ${url} (uncertain, keeping)`);
    return { valid: null, url, status: response.status };

  } catch (error) {
    if (error.name === 'AbortError') {
      console.log(`[Background] ⏱ Link validation timeout: ${url} (keeping)`);
    }
    return { valid: null, url };
  }
}

function delay(ms) {
  return new Promise(r => setTimeout(r, ms));
}

let _lastProgressSave = 0;

function broadcastProgress(data) {
  chrome.runtime.sendMessage({ action: 'progressUpdate', data }).catch(() => {});
  // Throttle storage writes to at most once per 2s to avoid excessive I/O
  const now = Date.now();
  if (now - _lastProgressSave > 2000) {
    _lastProgressSave = now;
    saveExtractionStatus({
      running: true,
      current: data.current || 0,
      totalTracks: data.total || 0,
      linksFound: data.linksFound || 0,
      type: data.type || 'progress',
      message: data.message || ''
    });
  }
}

/**
 * Save final extraction results to chrome.storage so they survive popup close.
 * Popup reads these in loadStoredLinks() when it reopens.
 */
async function saveExtractionResults(allResults, linksFound, totalTracks) {
  try {
    await chrome.storage.local.set({
      soundcloudBandcampTracks: allResults || [],
      soundcloudBandcampLinks: linksFound || [],
      soundcloudTotalTracks: totalTracks || 0,
      extractionStatus: { running: false, completedAt: Date.now(), linksFound: linksFound?.length || 0, totalTracks }
    });
    console.log(`[Background] ✅ Results saved to storage (${linksFound?.length || 0} links, ${allResults?.length || 0} tracks)`);
  } catch (err) {
    console.warn('[Background] Failed to save results:', err.message);
  }
}

/**
 * Persist extraction status to storage so popup can show progress
 * even if it was closed and re-opened mid-extraction.
 */
async function saveExtractionStatus(status) {
  try {
    // Merge with existing to preserve _previous state if partial update
    const existing = await chrome.storage.local.get('extractionStatus');
    const merged = { ...existing.extractionStatus, ...status };
    await chrome.storage.local.set({ extractionStatus: merged });
  } catch (_) { /* storage write failed — non-critical */ }
}

console.log('[Background] v2.0 ready (API v2 + HTML fallback + keepalive)');
