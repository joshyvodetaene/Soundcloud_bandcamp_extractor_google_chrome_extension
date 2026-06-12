# Quick Start Guide

Get the SoundCloud to Bandcamp Link Extractor up and running in 5 minutes!

## 1. Load the Extension

1. Open Chrome and go to `chrome://extensions/`
2. Toggle **"Developer mode"** in the top right corner
3. Click **"Load unpacked"**
4. Select the folder: `C:\coding\Sc_Bc_chrome_extension`
5. You should see the extension icon (orange square with "SC") in your toolbar

## 2. Test with Mock Page (Optional)

1. Open `test-page.html` in Chrome (File → Open File → select test-page.html)
2. This simulates a SoundCloud playlist with test tracks
3. Click the extension icon and test extraction

## 3. Use on Real SoundCloud

1. Go to any SoundCloud playlist page (URL contains `/sets/`)
2. Click the extension icon in your toolbar
3. Click **"Extract Bandcamp Links"**
4. Wait for extraction to complete
5. View, select, and copy links as needed

## Tips

- **Large playlists**: May take 30-60 seconds for 100+ tracks
- **No links found**: Not all tracks have Bandcamp links in their "Buy" section
- **Copy all**: Select/deselect checkboxes before copying
- **Clear**: Use the Clear button to reset stored links

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Extension icon not showing | Reload extension in chrome://extensions/ |
| "Not on SoundCloud page" error | Make sure URL contains `/sets/` or `/playlist/` |
| No links extracted | Try a different playlist; some tracks don't have Bandcamp links |
| Extraction fails | Refresh SoundCloud page and try again; check console for errors |

## Need Help?

- See **README.md** for full documentation
- See **TESTING.md** for comprehensive testing procedures
- Check **CHANGELOG.md** for version history

---

**Version**: 1.0.0  
**Ready to use!** 🎵
