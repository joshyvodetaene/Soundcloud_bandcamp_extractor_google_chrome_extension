# SoundCloud to Bandcamp Link Extractor

> Finde Bandcamp-Links in SoundCloud-Playlists — ein Klick, alle Links.  
> **v2.0.1** — Chrome Extension Manifest V3

---

## ✨ Features

- **🔗 One-Click Extraction** — Scanne eine ganze Playlist mit einem Klick  
- **📋 Copy All** — Kopiere alle Bandcamp-Links auf einmal in die Zwischenablage  
- **⚡ API v2** — SoundClouds interne API (5–10x schneller als HTML-Scraping)  
- **🔍 Auto-Validation** — Jeder Link wird auf Gültigkeit geprüft (404-Erkennung + automatische Suche)  
- **🌙 Dark Mode** — Umschaltbar mit persistenter Einstellung (chrome.storage)  
- **🎯 Track-Links-Only** — Album-Links werden automatisch zu Track-Links aufgelöst  
- **🔄 Live-Progress** — Track-für-Track-Fortschritt im Popup  
- **🎵 100+ Tracks** — Auch grosse Playlists werden komplett verarbeitet  
- **✅ Keine Daten** — Kein Tracking, keine Analytics, keine externen Server

---

## 📦 Installation (Developer Mode)

### Schnellstart

1. **Release ZIP herunterladen** von der [Releases-Seite](https://github.com/YOUR_USERNAME/soundcloud-bandcamp-extractor/releases)
2. ZIP entpacken
3. `chrome://extensions/` in Chrome öffnen
4. **"Developer mode"** einschalten (oben rechts)
5. **"Load unpacked"** klicken
6. Den entpackten Ordner auswählen
7. ✅ Fertig! Das Icon erscheint in der Toolbar

### Oder direkt aus dem Repository

```bash
git clone https://github.com/YOUR_USERNAME/soundcloud-bandcamp-extractor.git
# → Dann chrome://extensions/ → Load unpacked → Ordner auswählen
```

---

## 🎮 Bedienung

1. **SoundCloud-Playlist** öffnen (URL mit `/sets/` oder `/playlist/`)
2. **Extension-Icon** klicken
3. **"Extract Bandcamp Links"** klicken
4. Fortschritt live verfolgen
5. Links kopieren (einzeln oder alle)

### Dark Mode

🌙/☀️ Toggle im Header oder in der Options-Leiste — bleibt beim nächsten Öffnen erhalten.

### Track Links Only

Aktiviert: Album-Links werden automatisch in einzelne Track-Links aufgelöst.  
Deaktiviert: Alle gefundenen Links (auch Album-Seiten) werden angezeigt.

---

## 🔧 Wie es funktioniert

```
SoundCloud Playlist Seite
  ↓ content.js: window.__sc_hydration + client_id aus JS-Bundles
Content Script
  ↓ chrome.runtime.sendMessage()
Background Service Worker (mit Heartbeat-Keepalive)
  ↓ PLAN A: SoundCloud API v2 → JSON (schnell)
  ↓ PLAN B: HTML-Fetch mit __sc_hydration
  ↓ PLAN C: DOMParser + DOM-Selektoren
  ↓ Link-Validierung: HEAD-Request prüft 404 → ggf. Such-Fallback
chrome.storage.local
  ↓ persistiert auch bei Popup-Schliessung
Popup zeigt alle Ergebnisse
```

### Album → Track-Auflösung (4 Methoden)

| Methode | Quelle | Zuverlässigkeit |
|---------|--------|----------------|
| 1. JSON-LD | `<script type="application/ld+json">` | Hoch |
| 2. HTML-Tabelle | `#track_table` DOM | Hoch |
| **3. TralbumData** | **`var TralbumData = {...}`** | **Sehr hoch** |
| 4. Such-API | `bandcamp.com/api/search` | Mittel |
| 5. Slug-HEAD | `{base}/track/{slug}` + HTTP-HEAD | Niedrig |

---

## 📁 Projektstruktur

```
soundcloud-bandcamp-extractor/
├── manifest.json              # Extension Manifest (MV3)
├── popup/
│   ├── popup.html             # Popup-Struktur
│   ├── popup.js               # Popup Controller (ES6 Class)
│   └── popup.css              # Theme-System mit Light/Dark
├── content/
│   └── content.js             # SoundCloud-Seiten-Scanner
├── background/
│   └── background.js          # Service Worker (API, HTML, Validierung)
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── store-listing.md           # Chrome Web Store Beschreibung
├── screenshot-01-light.png    # Screenshot Light Mode
├── screenshot-02-dark.png     # Screenshot Dark Mode
├── screenshot-03-progress.png # Screenshot Fortschritt
└── README.md
```

---

## 🛠 Development

### Voraussetzungen

- Chrome (oder Edge/Brave)
- Node.js (optional, nur für Icons)

### Kein Build-Schritt!

Einfach Dateien editieren → Extension in `chrome://extensions/` neuladen.

### Debugging

| Bereich | Wie |
|---------|-----|
| Popup | Rechtsklick auf Icon → "Inspect popup" |
| Content Script | DevTools auf SoundCloud-Seite → Console |
| Background | `chrome://extensions/` → "Service worker" Link |

### Release erstellen

```bash
node package-release.js   # Erzeugt soundcloud-bandcamp-extractor-vX.X.X.zip
```

---

## 📜 Changelog

Siehe [CHANGELOG.md](./CHANGELOG.md)

---

## 🏪 Chrome Web Store

*In Planung — aktuell nur via Developer Mode installierbar.*

Alternativ: **[Microsoft Edge Add-ons](https://partner.microsoft.com/dashboard/microsoftedge/)** — kostenlos, gleicher Code.

---

## 🔒 Datenschutz

- **Keine Datensammlung** — keine Daten verlassen deinen Browser
- **Nur lokaler Storage** — `chrome.storage.local`, kein externer Server
- **Minimale Permissions** — `activeTab`, `storage`, `scripting`
- **Kein Tracking** — keine Analytics, keine Cookies, keine Logs

---

## 📄 Lizenz

MIT License — frei nutzbar, modifizierbar, verteilbar.

---

**Made for music lovers** 🎧 — [Issues](https://github.com/YOUR_USERNAME/soundcloud-bandcamp-extractor/issues)
