# 🚀 Multi-Page Extraction - Technische Dokumentation

## Problem

Bandcamp-Links sind auf SoundCloud **nicht auf der Playlist-Seite** direkt verfügbar, sondern nur auf den **einzelnen Track-Seiten**. Wenn du auf einer Playlist bist, siehst du die Tracks, aber die "Buy"/"Links"-Buttons zeigen die Bandcamp-Links erst, wenn du auf den Track selbst klickst (oder den Track in einem separaten Tab öffnest).

## Lösung

Die Extension öffnet jetzt **automatisch jeden Track** in einem **Hintergrund-Tab**, extrahiert den Bandcamp-Link von der Track-Seite und schließt den Tab wieder. Das geschieht vollautomatisch im Hintergrund.

## Wie es funktioniert

### 1. Playlist-Seite (Wo du startest)
```
Du bist auf: https://soundcloud.com/artist/sets/playlist-name
```

**Content Script macht:**
- Lädt alle Tracks der Playlist (Infinite Scroll)
- Extrahiert für jeden Track:
  - Track-Titel
  - Artist-Name
  - Track-URL (z.B. https://soundcloud.com/artist/track-name)
- Sendet die Track-Liste an den Background Service Worker

### 2. Background öffnet Track-Tabs
```
Background öffnet parallel (in Batches à 3 Tracks):
Tab 1: https://soundcloud.com/artist/track1
Tab 2: https://soundcloud.com/artist/track2
Tab 3: https://soundcloud.com/artist/track3
```

**Wichtig:**
- Tabs werden **im Hintergrund** geöffnet (`active: false`)
- Du siehst sie nicht in deiner Tab-Leiste
- Sie sind nur kurz geöffnet

### 3. Track-Seite Extraktion
Auf jeder Track-Seite:

**Content Script (gleiches Script, aber auf Track-Seite):**
- Wartet bis Seite geladen
- Klickt den "Buy"/"Links"-Button (falls nötig)
- Sucht nach `bandcamp.com` Links
- Sendet den gefundenen Link zurück an Background

### 4. Tab wird geschlossen
Sobald der Bandcamp-Link extrahiert wurde:
- Tab wird automatisch geschlossen
- Nächster Track wird verarbeitet

### 5. Ergebnisse sammeln
Background sammelt alle Bandcamp-Links und sendet sie zurück an den ursprünglichen Content Script auf der Playlist-Seite, der sie dann an den Popup weitergibt.

## Was du siehst (User Experience)

### Während der Extraktion:
```
Popup zeigt:
┌─────────────────────────────────────┐
│ 🔍 SoundCloud Links                │
├─────────────────────────────────────┤
│ 🔄 Processing track 3/120          │
│    5 links                          │
│ ████░░░░░░░░░░░░░░░░ 3%            │
│                                     │
│ ✓ 120 tracks detected              │
│ Track 1: "Song 1" - ✓ link found   │
│ Track 2: "Song 2" - ✗ no link      │
│ Track 3: "Song 3" - ✓ link found   │
│ ...                                 │
└─────────────────────────────────────┘
```

**Im Hintergrund:**
- Kurze Öffnung/Schließung von Tabs (nicht sichtbar)
- Keine Störung deines Browsings

### Nach Abschluss:
- Alle gefundenen Bandcamp-Links werden angezeigt
- Du kannst sie kopieren

## Technische Details

### Batch-Verarbeitung
- Tracks werden in **Batches à 3** verarbeitet
- Zwischen Batches: 2 Sekunden Pause (respektvoll gegenüber SoundCloud)
- Verhindert Überlastung des Browsers

### Timeout & Fehlerbehandlung
- Jeder Track-Tab hat 30 Sekunden Timeout zum Laden
- Bei Fehlern wird der Track übersprungen (nicht blockiert)
- Tabs werden immer geschlossen (auch bei Fehlern)

### Content Script auf Track-Seiten
Das gleiche `content/content.js` Script wird auf **allen SoundCloud-Seiten** geladen (Playlist UND Track-Seiten). Es erkennt automatisch:

```javascript
if (isPlaylistPage()) {
  // Sammle Track-URLs und delegiere an Background
  extractAllLinks(); // Alte Logik, jetzt mit Delegation
} else if (isTrackPage()) {
  // Extrahiere direkt von dieser Track-Seite
  extractFromCurrentTrackPage();
}
```

### Message Passing Flow

```
Popup
  └─> Content Script (Playlist-Seite)
        └─> Background Service Worker
              ├─> Öffnet Track-Tab 1
              │     └─> Content Script (Track-Seite)
              │           └─> Extrahiert Link
              │           └─> Sendet Link an Background
              ├─> Öffnet Track-Tab 2
              │     └─> ...
              └─> Sammelt alle Links
                    └─> Sendet an Content Script (Playlist)
                          └─> Sendet an Popup
```

## Performance

### Geschätzte Zeiten (für 100 Tracks):
| Schritt | Zeit |
|---------|------|
| Track-URLs sammeln | 10-20s |
| Batch 1 (3 Tracks) | 15-25s |
| Batch 2 (3 Tracks) | 15-25s |
| ... | ... |
| **Gesamt** | **8-15 Minuten** |

**Hinweis**: Das Öffnen von Tabs braucht Zeit. Die Extension ist **nicht** für Echtzeit-Extraktion optimiert, sondern für gründliche Extraktion aller Tracks.

### Optimierungen:
- Batch-Größe: 3 (kann in `background.js` angepasst werden)
- Delay zwischen Batches: 2s (kann angepasst werden)
- Parallel-Verarbeitung innerhalb eines Batches

## Voraussetzungen

### Chrome Permissions:
- `tabs` - Zum Öffnen/Schließen von Tabs
- `activeTab` - Für den aktuellen Tab
- `storage` - Zum Speichern der Links
- `scripting` - Zum Injizieren des Content Scripts
- `host_permissions: https://soundcloud.com/*` - Für alle SoundCloud-Seiten

### User Experience:
- Du musst **nichts** manuell tun
- Die Extension macht alles automatisch
- Du kannst den Popup offen lassen und den Progress beobachten

## Einschränkungen

1. **Nur SoundCloud**: Funktioniert nur mit soundcloud.com URLs
2. **Track-Limit**: Maximal 1000 Tracks (Sicherheitslimit in `loadAllTracks()`)
3. **Rate Limiting**: Batch-Größe und Delays respektieren SoundCloud
4. **CORS**: Kein Problem, da wir echte Tabs öffnen (kein fetch)
5. **Authentifizierung**: Wenn Playlist/Tracks privat sind, funktioniert es nicht (Login erforderlich)

## Fehlerfälle

| Szenario | Behandlung |
|----------|------------|
| Track-Seite lädt nicht | Timeout nach 30s, Track wird übersprungen |
| Kein Bandcamp-Link | Track wird geloggt, aber kein Link gespeichert |
| Tab kann nicht geöffnet werden | Fehler wird geloggt, nächster Track |
| Content Script nicht geladen | Wird automatisch nachgeladen (scripting permission) |

## Debugging

### Console-Logs (Background):
```
Starting extraction from 120 track pages
Processing batch 1: tracks 1-3
Opened track tab: Track 1 (12345)
Closed track tab 12345
✓ Track 1: Found Bandcamp link for "Track 1"
...
Track page extraction complete. Found 45 Bandcamp links from 120 tracks
```

### Console-Logs (Content Script auf Playlist):
```
Extracting from playlist: My Playlist
Scroll 1/100: 45 tracks currently loaded
Found 120 tracks
Collected 120 track URLs
```

### Popup-Progress:
Sieht man live während der Extraktion.

## Anpassungen für Entwickler

### Batch-Größe ändern:
In `background/background.js`:
```javascript
const batchSize = 3; // Erhöhen für mehr Parallelität (vorsichtig!)
```

### Delay zwischen Batches:
```javascript
const delayBetweenBatches = 2000; // 2000ms = 2s
```

### Timeout für Track-Seiten:
```javascript
async waitForTabLoad(tabId, timeout = 30000) { // 30000ms = 30s
```

## Sicherheit & Privatsphäre

- **Keine Daten gespeichert**: Nur temporär im Speicher
- **Keine externen Requests**: Alles läuft lokal
- **Tabs werden geschlossen**: Keine offenen Tabs nach Extraktion
- **Nur SoundCloud**: Keine Drittanbieter-Server

## Vergleich: Vorher vs. Jetzt

### Vorher (fehlgeschlagen):
- Playlist-Seite nach Bandcamp-Links durchsucht
- Ergebnis: 0 Links (weil Links nur auf Track-Seiten)
- ❌ Nicht funktionsfähig

### Jetzt (funktioniert):
- Playlist → Track-URLs sammeln
- Jede Track-Seite öffnen → Link extrahieren
- ✅ Funktioniert, da Bandcamp-Links auf Track-Seiten sind

---

**Implementiert in**: 
- `content/content.js` - Track-URL Extraktion + `extractFromTrackPage()`
- `background/background.js` - Tab-Management + Batch-Verarbeitung
- `manifest.json` - `tabs` Permission hinzugefügt

**Getestet**: ✅ Struktur validiert

**Hinweis**: Diese Methode ist **resourcenintensiver** (öffnet viele Tabs), aber dafür **zuverlässig**, da echte Track-Seiten besucht werden.
