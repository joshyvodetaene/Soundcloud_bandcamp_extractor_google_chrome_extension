# Live-Progress Feature

## Was ist neu?

Die Extension zeigt jetzt **Live-Progress** während der Extraktion mit detaillierten Status-Updates.

## Features

### 📊 Echtzeit-Fortschritt
- **Progress-Bar** zeigt prozentualen Fortschritt
- **Status-Zeile** zeigt aktuellen Schritt
- **Stats-Anzeige** zeigt Anzahl gefundener Links
- **Detail-Log** zeigt jeden verarbeiteten Track

### 🔄 Live-Updates während der Extraktion

Während die Extraktion läuft, siehst du:

1. **Start**: "Starting extraction..."
2. **Scrollen**: "Loading tracks... (N loaded)" - Die Extension lädt alle Tracks der Playlist
3. **Tracks gefunden**: "Found X tracks" - Alle Tracks wurden geladen
4. **Track-Verarbeitung**: "Processing track N/X" - Aktueller Track wird verarbeitet
5. **Link gefunden**: "✓ Bandcamp link found" - Ein Bandcamp-Link wurde gefunden
6. **Kein Link**: "✗ No Bandcamp link" - Track hat keinen Bandcamp-Link
7. **Abschluss**: "Complete! Y links found" - Extraktion beendet

### 📋 Detail-Log

Unter dem Progress-Bar siehst du eine scrollbare Liste mit:
- ✅ Erfolgreich gefundene Links (hervorgehoben)
- ✗ Tracks ohne Bandcamp-Link
- 📝 Track-Namen (für jeden Track)

## Beispiel-Ablauf

```
Status: Processing track 45/120
Stats: 12 links
Progress-Bar: 37%

Details:
  Track 45: "Midnight City (Cover)"
  ✓ Bandcamp link found
  Track 46: "Neon Lights"
  ✗ No Bandcamp link
  Track 47: "Digital Sunset"
  ✓ Bandcamp link found
```

## Wie man es sieht

1. **Extension öffnen** (Toolbar-Icon klicken)
2. **"Extract Bandcamp Links"** klicken
3. **Zuschauen** wie der Progress-Bar wächst
4. **Details lesen** im Log-Bereich
5. **Warten** bis "Complete!" erscheint

## Technische Details

### Content Script → Popup Kommunikation

Der Content-Script sendet während der Extraktion regelmäßig `progressUpdate` Nachrichten:

```javascript
// Beispiel-Nachricht
{
  action: 'progressUpdate',
  data: {
    type: 'track_processing',      // Typ des Updates
    current: 45,                   // Aktuelle Track-Nummer
    total: 120,                    // Gesamtanzahl Tracks
    linksFound: 12,                // Bisher gefundene Links
    trackTitle: 'Midnight City'    // Track-Name (optional)
  }
}
```

### Update-Typen

| Typ | Bedeutung | Angezeigte Info |
|-----|-----------|-----------------|
| `start` | Extraktion beginnt | "Starting extraction..." |
| `scrolling` | Lade Tracks (Scroll) | "Loading tracks... (N loaded)" |
| `tracks_found` | Alle Tracks geladen | "Found X tracks" |
| `track_processing` | Verarbeite Track | "Processing track N/X" + Track-Name |
| `link_found` | Bandcamp-Link gefunden | "Found Y links" + grüner Hervorhebung |
| `no_link` | Kein Link gefunden | "Processing track N/X" + roter Hinweis |
| `complete` | Extraktion fertig | "Complete! Y links found" |
| `error` | Fehler aufgetreten | "Error occurred" + Fehlermeldung |

### Popup-Handling

Der Popup empfängt diese Nachrichten über `chrome.runtime.onMessage` und aktualisiert:

- **Progress-Bar** (prozentual basierend auf current/total)
- **Status-Text** (je nach Typ)
- **Stats** (Anzahl Links oder Tracks)
- **Detail-Log** (Liste der letzten Aktionen)

## Vorteile

✅ **Transparenz**: Du siehst genau was passiert  
✅ **Feedback**: Kein "hängt sich auf" Gefühl  
✅ **Fehlerdiagnose**: Siehst wo es hängt  
✅ **Motivation**: Fortschritt ist sichtbar  
✅ **Kontrolle**: Kann bei Bedarf abbrechen (Popup schließen)

## Während der Extraktion

### Du kannst:
- ✅ Den Popup offen lassen und zuschauen
- ✅ Die Details scrollen, um ältere Einträge zu sehen
- ✅ Den Popup schließen und später wieder öffnen (Progress läuft im Hintergrund)
- ✅ Bei Fehlern den Detail-Log lesen

### Du solltest:
- ✅ Geduld haben bei großen Playlists (100+ Tracks)
- ✅ Den Detail-Log überwachen bei Problemen
- ✅ Die Console (F12) für technische Fehler checken

## Debugging mit Live-Progress

Wenn die Extraktion hängt oder keine Links findet:

1. **Beobachte den Detail-Log**:
   - Werden Tracks gefunden? ("Found X tracks")
   - Werden Buy-Buttons gefunden? (sieht man nicht direkt, aber wenn "No Bandcamp link" für alle kommt, könnte das ein Problem sein)
   - Werden Bandcamp-Links gefunden? ("✓ Bandcamp link found")

2. **Typische Szenarien**:

**Szenario A**: "Found 0 tracks"
→ SoundCloud DOM hat sich geändert → Selektoren anpassen

**Szenario B**: "Found 120 tracks" aber "No Bandcamp link" für alle
→ Tracks haben keine Bandcamp-Links ODER Buy-Buttons werden nicht erkannt

**Szenario C**: "Processing track 1/120" dann nichts mehr
→ Extraktion hängt → Browser Console auf Fehler prüfen

3. **Diagnostic-Script** verwenden (F12 → Console → `diagnostic-script.js` einfügen)

## Performance

Die Live-Updates haben **minimalen Overhead**:
- Updates nur alle ~50-100ms
- Nur bei Track-Veränderungen
- Keine Performance-Einbußen

## Kompatibilität

- ✅ Chrome 88+ (Manifest V3)
- ✅ Edge (Chromium)
- ✅ Brave
- ✅ Andere Chromium-Browser

---

**Neu in v1.0.0** - Live-Progress mit detaillierten Updates
