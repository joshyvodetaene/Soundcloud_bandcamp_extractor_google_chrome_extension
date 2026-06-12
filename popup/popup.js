// SoundCloud to Bandcamp Link Extractor - Popup Script

class PopupController {
  constructor() {
    this.links = [];
    this.allLinks = [];
    this.currentTab = null;
    this.trackLinksOnly = false;
    this.forceSearch = false;
    this.anyDownloadSource = false;
    this.darkMode = false;
    
    this.init();
  }

  async init() {
    try {
      // Get current tab
      this.currentTab = await this.getCurrentTab();
      
      if (!this.currentTab || !this.currentTab.url.includes('soundcloud.com')) {
        this.showStatus('error', 'Not on SoundCloud page');
        this.disableExtractButton();
        return;
      }

      await this.loadSettings();
      this.applyDarkMode();
      this.setupEventListeners();
      await this.loadStoredLinks();
      await this.checkExtractionStatus();
      this.showStatus('ready', 'Ready to extract');
    } catch (error) {
      console.error('Popup init error:', error);
      this.showStatus('error', 'Initialization failed');
    }
  }

  async loadSettings() {
    try {
      const result = await chrome.storage.local.get(['trackLinksOnly', 'forceSearch', 'anyDownloadSource', 'darkMode']);

      // Load trackLinksOnly
      this.trackLinksOnly = result.trackLinksOnly === true;
      const cb = document.getElementById('trackLinksOnly');
      if (cb) cb.checked = this.trackLinksOnly;

      // Load forceSearch
      this.forceSearch = result.forceSearch === true;
      const fsCb = document.getElementById('forceSearch');
      if (fsCb) fsCb.checked = this.forceSearch;

      // Load anyDownloadSource
      this.anyDownloadSource = result.anyDownloadSource === true;
      const adsCb = document.getElementById('anyDownloadSource');
      if (adsCb) adsCb.checked = this.anyDownloadSource;

      // Load dark mode
      this.darkMode = result.darkMode === true;
      const dmCb = document.getElementById('darkModeCheckbox');
      if (dmCb) dmCb.checked = this.darkMode;
      const dmToggle = document.getElementById('darkModeToggle');
      if (dmToggle) dmToggle.textContent = this.darkMode ? '☀️' : '🌙';
      const dmLabel = document.getElementById('darkModeLabel');
      if (dmLabel) dmLabel.textContent = this.darkMode ? '☀️ Light' : '🌙 Dark';

    } catch (_) {
      this.trackLinksOnly = false;
      this.forceSearch = false;
      this.anyDownloadSource = false;
      this.darkMode = false;
    }
  }

  applyDarkMode() {
    if (this.darkMode) {
      document.body.classList.add('dark-mode');
    } else {
      document.body.classList.remove('dark-mode');
    }
  }

  async toggleDarkMode(enabled) {
    this.darkMode = enabled;
    
    // Update UI
    this.applyDarkMode();
    
    // Update toggle button in header
    const dmToggle = document.getElementById('darkModeToggle');
    if (dmToggle) dmToggle.textContent = enabled ? '☀️' : '🌙';
    
    // Update checkbox in options bar
    const dmCb = document.getElementById('darkModeCheckbox');
    if (dmCb) dmCb.checked = enabled;
    
    // Update label
    const dmLabel = document.getElementById('darkModeLabel');
    if (dmLabel) dmLabel.textContent = enabled ? '☀️ Light' : '🌙 Dark';

    // Save persistently
    try {
      await chrome.storage.local.set({ darkMode: enabled });
    } catch (_) {
      // Storage write failed — non-critical
    }
  }

  async getCurrentTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab;
  }

  setupEventListeners() {
    document.getElementById('extractBtn').addEventListener('click', () => this.extractLinks());
    document.getElementById('copyBtn').addEventListener('click', () => this.copyAllLinks());
    document.getElementById('clearBtn').addEventListener('click', () => this.clearLinks());
    document.getElementById('toggleAll').addEventListener('click', () => this.toggleAllCheckboxes());
    document.getElementById('helpLink').addEventListener('click', (e) => {
      e.preventDefault();
      this.showHelp();
    });
    
    // Listen for progress updates from content script
    this.setupProgressListener();

    // Track links only checkbox
    document.getElementById('trackLinksOnly').addEventListener('change', (e) => {
      this.trackLinksOnly = e.target.checked;
      chrome.storage.local.set({ trackLinksOnly: this.trackLinksOnly }).catch(() => {});
    });

    // Force Bandcamp search checkbox
    document.getElementById('forceSearch').addEventListener('change', (e) => {
      this.forceSearch = e.target.checked;
      chrome.storage.local.set({ forceSearch: this.forceSearch }).catch(() => {});
    });

    // Any download source checkbox
    document.getElementById('anyDownloadSource').addEventListener('change', (e) => {
      this.anyDownloadSource = e.target.checked;
      chrome.storage.local.set({ anyDownloadSource: this.anyDownloadSource }).catch(() => {});
    });

    // Dark mode toggle (header button)
    document.getElementById('darkModeToggle').addEventListener('click', () => {
      this.toggleDarkMode(!this.darkMode);
    });

    // Dark mode toggle (options bar checkbox)
    document.getElementById('darkModeCheckbox').addEventListener('change', (e) => {
      this.toggleDarkMode(e.target.checked);
    });
  }

  setupProgressListener() {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'progressUpdate') {
        this.handleProgressUpdate(request.data);
        return true;
      }
      return false;
    });
  }

  handleProgressUpdate(data) {
    // data: { type, message, current, total, linksFound, trackTitle, ... }
    const { type, message, current, total, linksFound, trackTitle } = data;
    
    // Update status based on type
    let statusText = 'Processing…';
    let statusType = 'processing';
    
    switch (type) {
      case 'start':
        statusText = 'Starting extraction…';
        this.clearProgressDetails();
        if (data.playlist) {
          this.addProgressDetail(`📋 Playlist: ${data.playlist}`, 'highlight');
        }
        break;
      case 'scrolling':
        statusText = `Loading tracks… (${current} loaded)`;
        break;
      case 'tracks_found':
        statusText = `Found ${total} tracks`;
        this.addProgressDetail(`✓ ${total} tracks detected`, 'highlight');
        break;
      case 'info':
        statusText = message || '';
        this.addProgressDetail(`ℹ️ ${message}`, '');
        break;
      case 'batch':
        statusText = message || `Batch ${data.batch}/${data.totalBatches}`;
        break;
      case 'link_found':
        statusText = `🔗 Found ${linksFound} link${linksFound !== 1 ? 's' : ''}`;
        this.addProgressDetail(`✓ #${current}: Bandcamp link found for "${this.truncate(trackTitle, 28)}"`, 'highlight');
        break;
      case 'no_link':
        statusText = `Track ${current}/${total}`;
        if (trackTitle) {
          this.addProgressDetail(`✗ #${current}: "${this.truncate(trackTitle, 28)}"`);
        } else {
          this.addProgressDetail(`✗ #${current}: No Bandcamp link`);
        }
        break;
      case 'complete':
        statusText = `✅ Complete! ${linksFound} link${linksFound !== 1 ? 's' : ''} found`;
        statusType = 'success';
        this.addProgressDetail(`✅ Extraction finished — ${linksFound} Bandcamp link${linksFound !== 1 ? 's' : ''}`, 'highlight');
        this.showProgress(false);
        // Reload final results from storage (background saved them)
        setTimeout(() => this.loadStoredLinks(), 300);
        break;
      case 'error':
        statusText = '❌ Error occurred';
        statusType = 'error';
        this.addProgressDetail(`❌ ${message}`, 'highlight');
        this.showProgress(false);
        break;
    }
    
    // Update progress bar
    if (total > 0) {
      const percent = Math.min(100, Math.round((current / total) * 100));
      this.updateProgress(percent, statusText);
    } else {
      this.updateProgress(0, statusText);
    }
    
    // Update stats
    const statsEl = document.getElementById('progressStats');
    if (statsEl) {
      if (linksFound !== undefined) {
        statsEl.textContent = `${linksFound} links`;
      } else if (total !== undefined) {
        statsEl.textContent = `${current}/${total} tracks`;
      }
    }
    
    // Update status indicator
    this.showStatus(statusType, statusText);
  }

  /**
   * When popup opens, check if background extraction is running.
   * If so, show progress UI instead of "Ready to extract".
   * Polls until extraction finishes, then reloads results from storage.
   */
  async checkExtractionStatus() {
    try {
      const result = await chrome.runtime.sendMessage({ action: 'getExtractionStatus' });
      const s = result?.status;
      if (!s) return;

      if (s.running) {
        // Extraction still in progress — show live status
        this.showStatus('processing', s.message || 'Extraction in progress…');
        this.showProgress(true);
        if (s.totalTracks > 0) {
          const pct = s.current ? Math.min(100, Math.round((s.current / s.totalTracks) * 100)) : 0;
          this.updateProgress(pct, `${s.linksFound || 0} links from ${s.current || 0}/${s.totalTracks} tracks`);
        }
        // Show any partial results already in storage
        if (this.allTracks && this.allTracks.length > 0) {
          this.renderAllTracks();
        }
        // Poll again in 3s to detect completion
        setTimeout(() => this.checkExtractionStatus(), 3000);
      } else if (s.completedAt) {
        // Extraction finished while popup was open — reload fresh results from storage
        console.log('[Popup] Extraction completed, reloading results…');
        this.showStatus('success', 'Extraction complete!');
        this.showProgress(false);
        await this.loadStoredLinks();
      }
    } catch (_) {
      // Background may not be ready yet
    }
  }

  clearProgressDetails() {
    const detailsEl = document.getElementById('progressDetails');
    if (detailsEl) {
      detailsEl.innerHTML = '';
    }
  }

  addProgressDetail(text, highlight = false) {
    const detailsEl = document.getElementById('progressDetails');
    if (!detailsEl) return;
    
    const line = document.createElement('div');
    line.className = 'detail-line' + (highlight ? ' highlight' : '');
    line.textContent = text;
    detailsEl.appendChild(line);
    
    // Auto-scroll to bottom
    detailsEl.scrollTop = detailsEl.scrollHeight;
    
    // Keep only last 20 lines to prevent memory issues
    while (detailsEl.children.length > 20) {
      detailsEl.removeChild(detailsEl.firstChild);
    }
  }

  async extractLinks() {
    if (!this.currentTab) {
      this.showStatus('error', 'No active tab');
      return;
    }

    // Clear previous results before starting new extraction
    this.allLinks = [];
    this.allTracks = [];
    this.totalTracks = 0;
    this.links = [];
    this.renderAllTracks();

    this.showStatus('processing', 'Extracting links...');
    this.showProgress(true);
    this.updateProgress(0, 'Starting extraction...');

    try {
      // Inject content script if not already injected
      await this.ensureContentScript();

      // Send message to content script to start extraction
      const response = await chrome.tabs.sendMessage(this.currentTab.id, {
        action: 'extractLinks',
        timestamp: Date.now(),
        trackLinksOnly: this.trackLinksOnly,
        forceSearch: this.forceSearch,
        anyDownloadSource: this.anyDownloadSource
      });

      if (response && response.success) {
        this.allLinks = response.links || [];
        this.allTracks = response.allTracks || [];
        this.totalTracks = response.totalTracks || 0;
        this.links = [...this.allLinks];
        this.saveLinks();
        this.renderAllTracks();
        this.updateProgress(100, `Found ${this.links.length} links from ${this.totalTracks} tracks`);
        this.showStatus('success', 'Extraction complete!');
      } else {
        throw new Error(response?.error || 'No response from content script');
      }
    } catch (error) {
      console.error('Extraction error:', error);
      this.showStatus('error', `Failed: ${error.message}`);
    } finally {
      this.showProgress(false);
    }
  }

  async ensureContentScript() {
    // Check if content script is already injected
    try {
      await chrome.tabs.sendMessage(this.currentTab.id, { action: 'ping' });
    } catch {
      // Content script not injected, inject it manually
      await chrome.scripting.executeScript({
        target: { tabId: this.currentTab.id },
        files: ['content/content.js']
      });
    }
  }

  renderAllTracks() {
    const linksList = document.getElementById('linksList');
    const resultsHeader = document.getElementById('resultsHeader');
    const copyBtn = document.getElementById('copyBtn');
    const clearBtn = document.getElementById('clearBtn');
    const linkCount = document.getElementById('linkCount');

    if (!this.allTracks || this.allTracks.length === 0) {
      linksList.innerHTML = `
        <div class="empty-state">
          <p>No tracks found.</p>
          <p>Navigate to a SoundCloud playlist and try again.</p>
        </div>
      `;
      resultsHeader.classList.add('hidden');
      copyBtn.disabled = true;
      clearBtn.disabled = true;
      return;
    }

    resultsHeader.classList.remove('hidden');
    copyBtn.disabled = this.links.length === 0;
    clearBtn.disabled = false;
    linkCount.textContent = `${this.links.length} link${this.links.length !== 1 ? 's' : ''} from ${this.allTracks.length} tracks`;
    document.getElementById('toggleAll').classList.add('hidden');

    linksList.innerHTML = this.allTracks.map((item, index) => {
      const hasLink = item.hasLink;
      const source = item.source || '';
      const icon = hasLink ? (source === 'search' ? '🔍' : '✅') : ' ';
      const url = item.url || '';
      const label = hasLink ? 'Link found' : 'No link';
      const styleClass = hasLink ? 'track-item found' : 'track-item no-link';

      return `
        <div class="${styleClass}" data-index="${index}">
          <span class="track-icon">${icon}</span>
          <span class="track-num">#${item.index || index + 1}</span>
          <div class="link-content">
            <div class="track-title">${this.escapeHtml(item.track || 'Unknown')}</div>
            <div class="track-artist">${this.escapeHtml(item.artist || '')}</div>
            ${hasLink ? `<a href="${this.escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="link-url">${this.escapeHtml(url)}</a>` : `<span class="no-link-text">${label}</span>`}
          </div>
          ${hasLink ? `<div class="link-actions"><button class="link-action-btn" data-action="copy" data-url="${this.escapeHtml(url)}">Copy</button></div>` : ''}
        </div>
      `;
    }).join('');

    // Add event listeners
    linksList.querySelectorAll('.link-action-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const url = e.target.dataset.url;
        if (url) this.copyLink(url);
      });
    });
  }

  renderLinks() {
    // Legacy: keep for backward compatibility with stored data
    this.renderAllTracks();
  }

  async copyAllLinks() {
    const selectedLinks = this.links.filter(link => link.selected !== false);
    if (selectedLinks.length === 0) {
      this.showStatus('error', 'No links selected');
      return;
    }

    const urls = selectedLinks.map(link => link.url).join('\n');
    await this.copyToClipboard(urls);
    this.showStatus('success', `Copied ${selectedLinks.length} link${selectedLinks.length !== 1 ? 's' : ''} to clipboard!`);
  }

  async copyLink(url) {
    await this.copyToClipboard(url);
    this.showStatus('success', 'Link copied!');
  }

  async copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (err) {
      // Fallback for older Chrome versions
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.opacity = '0';
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
    }
  }

  toggleAllCheckboxes() {
    const checkboxes = document.querySelectorAll('.link-checkbox');
    const allChecked = Array.from(checkboxes).every(cb => cb.checked);
    
    checkboxes.forEach(cb => {
      cb.checked = !allChecked;
      const index = parseInt(cb.dataset.index);
      if (this.links[index]) {
        this.links[index].selected = !allChecked;
      }
    });
  }

  clearLinks() {
    this.links = [];
    this.allLinks = [];
    this.allTracks = [];
    this.totalTracks = 0;
    chrome.storage.local.remove(['soundcloudBandcampLinks', 'soundcloudBandcampTracks', 'soundcloudTotalTracks']);
    this.renderAllTracks();
    this.showStatus('ready', 'Links cleared');
  }

  async loadStoredLinks() {
    try {
      const result = await chrome.storage.local.get(['soundcloudBandcampLinks', 'soundcloudBandcampTracks', 'soundcloudTotalTracks', 'extractionStatus']);
      
      // First check if we have allTracks (v2.0+ format)
      if (result.soundcloudBandcampTracks && result.soundcloudBandcampTracks.length > 0) {
        this.allTracks = result.soundcloudBandcampTracks;
        this.totalTracks = result.soundcloudTotalTracks || this.allTracks.length;
        this.allLinks = result.soundcloudBandcampLinks || [];
        this.links = [...this.allLinks];
        this.renderAllTracks();
        console.log(`[Popup] Loaded ${this.links.length} links, ${this.allTracks.length} tracks from storage`);
        return;
      }
      
      // Fallback: old format (only links array)
      if (result.soundcloudBandcampLinks && result.soundcloudBandcampLinks.length > 0) {
        this.allLinks = result.soundcloudBandcampLinks;
        this.links = [...this.allLinks];
        // Convert old data format to new allTracks format
        this.allTracks = this.links.map((link, i) => ({
          url: link.url,
          track: link.track || 'Unknown',
          artist: link.artist || '',
          index: link.index || i + 1,
          trackUrl: link.trackUrl || '',
          source: link.source || 'direct',
          hasLink: true
        }));
        this.totalTracks = this.allTracks.length;
        this.renderAllTracks();
        console.log(`[Popup] Loaded ${this.links.length} links (legacy format) from storage`);
        return;
      }
      
      // Nothing in storage — show empty state (no console noise)
    } catch (error) {
      console.error('[Popup] Failed to load stored links:', error);
    }
  }

  saveLinks() {
    chrome.storage.local.set({
      soundcloudBandcampLinks: this.allLinks,
      soundcloudBandcampTracks: this.allTracks || [],
      soundcloudTotalTracks: this.totalTracks || 0
    }).catch(console.error);
  }

  showStatus(type, message) {
    const status = document.querySelector('.status');
    const icon = status.querySelector('.status-icon');
    const text = status.querySelector('.status-text');

    status.className = 'status ' + type;
    
    const icons = {
      ready: '⏳',
      processing: '🔄',
      success: '✅',
      error: '❌'
    };
    
    icon.textContent = icons[type] || '⏳';
    text.textContent = message;
  }

  showProgress(show) {
    const progress = document.getElementById('progress');
    if (show) {
      progress.classList.remove('hidden');
    } else {
      progress.classList.add('hidden');
    }
  }

  updateProgress(percent, text) {
    const fill = document.getElementById('progressFill');
    const statusEl = document.getElementById('progressStatus');
    const statsEl = document.getElementById('progressStats');
    
    fill.style.width = percent + '%';
    if (text && statusEl) {
      statusEl.textContent = text;
    }
  }

  disableExtractButton() {
    document.getElementById('extractBtn').disabled = true;
  }

  showHelp() {
    alert(
      'SoundCloud → Bandcamp Link Extractor v2.0.2\n\n' +
      'How to use:\n' +
      '1. Navigate to a SoundCloud playlist/set page\n' +
      '2. Click "Extract Bandcamp Links"\n' +
      '3. Progress is shown in real-time\n' +
      '4. Select links and click "Copy All" to export\n\n' +
      'Extracts Bandcamp links from:\n' +
      '• Track descriptions\n' +
      '• Purchase/Buy links\n' +
      '• Tag lists and metadata\n' +
      '• 🔍 Force Bandcamp search — finds tracks even without mentions\n\n' +
      'Uses SoundCloud API v2 + HTML hydration — no tabs needed!\n\n' +
      '💡 Dark Mode: Toggle via 🌙/☀️ button in header or options bar.\n' +
      '💡 Force Search: For every track without a direct link, actively searches Bandcamp.com.'
    );
  }

  truncate(str, maxLen) {
    if (!str) return '';
    return str.length > maxLen ? str.substring(0, maxLen) + '…' : str;
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

// Initialize popup when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  new PopupController();
});
