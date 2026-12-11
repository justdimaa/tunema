# TuneMA

A fast, modern **YouTube Music–inspired** replacement UI for **Music Assistant** inside **Home Assistant** — distributed as a **Home Assistant Marketplace** custom integration with a native sidebar tab.

## Highlights

* **YouTube Music look & feel (desktop + mobile):** True-black dark UI, ambient artwork-tinted headers driven by Music Assistant's color palettes, horizontal Home shelves (`Listen again`, `Mixed for you`, `New releases`, `Recently played`), 4-row Quick Picks grid, collapsible desktop rail, mobile bottom tab bar + sticky mini-player + slide-up Now Playing sheet with **Up Next**, **Synced Lyrics (LRCLIB)**, and **Related**.
* **Lag-free, zero-spam volume control:** High-latency / cloud players (like **Amazon Alexa / Echo**) use **commit-on-release** dragging (zero network calls while dragging, single `volume_set` on release), single-flight coalescing (never queues bursts), a settle lock so stale server pushes never yank the slider back, remembered volume when a speaker reports `volume_level: null`, and coalesced `−`/`+`/wheel steps.
* **Effortless speaker switching:** Spotify Connect / Cast–style speaker picker with **This Device** (browser playback via official `@sendspin/sendspin-js`), live room speaker cards, inline smooth volume sliders, **1-tap Queue Transfer**, and capability-aware sync grouping.
* **Universal provider setup (not an afterthought):** Full dynamic renderer for Music Assistant's native Config Flows (`config/providers/setup`, `config/flows/*`, `config/providers/reconfigure`, `config/providers/save`), supporting all Music Assistant music, player, metadata, and plugin providers — with tailored guidance for **YouTube Music**, **Alexa**, and **Jellyfin**.
* **Zero CORS, zero extra containers:** Built-in authenticated reverse proxy (`/api/tunema/*`) using Home Assistant's user session (single-use WebSocket bootstrap code → `HttpOnly` signed session cookie) and auto-discovery of your installed Music Assistant integration.

## Installation (Home Assistant 2026.11+ Marketplace)

1. Open Home Assistant → **Settings → Marketplace**.
2. Click the menu (`⋮`) → **Custom repositories**, add:
   ```text
   https://github.com/justdimaa/tunema
   ```
   with category **Integration**.
3. Search for **TuneMA** and click **Download**.
4. Go to **Settings → Devices & Services → Add Integration → TuneMA**.
   * Your Music Assistant URL is auto-detected from the official Music Assistant integration if installed.
   * Leave the optional token empty to sign in per browser with your Music Assistant account, or supply a long-lived token for instant sign-in.
5. **Music** appears immediately in your Home Assistant sidebar!

> **Standalone borderless desktop app:** After opening TuneMA once in Home Assistant, you can also open `https://<your-ha-url>/api/tunema/app/` directly and use your browser's **Install App** option for a dedicated window without the Home Assistant sidebar.

> **Note on iOS local playback:** Browsing, speaker switching, Echo control, lyrics, and provider setup work great on iOS inside the Home Assistant app or Safari. For *locked-screen audio played locally on an iPhone's speakers/AirPods* or CarPlay, Apple WebKit restricts web audio in the background — pair TuneMA with a native iOS Sendspin client (such as Mobile MA or the official Music Assistant mobile app) for on-device iPhone playback.

## Local Development

```bash
cd web
npm install
# Create web/.env.local (gitignored) with:
# VITE_DEV_MA_URL=http://<your-music-assistant-host>:8095
npm run dev
```

Build the bundled SPA into `custom_components/tunema/www/`:

```bash
cd web
npm run build
```

Run tests:

```bash
cd web && npm test
python tests/test_proxy.py
```

## License

MIT
