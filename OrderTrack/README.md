# OrderTrack


OrderTrack automatically captures online order confirmations and exports tidy monthly CSVs.


## Install (dev)
1. Go to `edge://extensions` → toggle **Developer mode**.
2. **Load unpacked** → select this folder.


## Build
No build step. MV3 with vanilla JS/HTML/CSS.


## Files
- `background/` service worker
- `content/` detector & extractor
- `popup/` controls & monthly stats
- `options/` settings (detection, sites, CSV)
- `utils/` CSV, dedupe, heuristics
- `privacy/` local privacy page


## Permissions
`storage`, `activeTab`, `scripting`, `<all_urls>` for detection/capture.


## Privacy
All data stays in `chrome.storage.local`. No external servers.