<p align="center">
  <img src="docs/assets/banner.png" alt="TuneMA" width="840" />
</p>

<p align="center">
  <a href="https://github.com/justdimaa/tunema/releases/latest">
    <img src="https://img.shields.io/github/v/release/justdimaa/tunema?style=flat-square&color=E5197C&label=release" alt="Latest release" />
  </a>
  <a href="https://github.com/justdimaa/tunema/blob/main/LICENSE">
    <img src="https://img.shields.io/github/license/justdimaa/tunema?style=flat-square&color=7C3AED" alt="License" />
  </a>
  <img src="https://img.shields.io/badge/Home%20Assistant-Marketplace-222228?style=flat-square" alt="Home Assistant Marketplace" />
</p>

<p align="center">
  <a href="#preview">Preview</a> &middot;
  <a href="#features">Features</a> &middot;
  <a href="#installation">Installation</a> &middot;
  <a href="#development">Development</a>
</p>

<br />

TuneMA is a dark, responsive replacement interface for [Music Assistant](https://music-assistant.io/) built directly as a Home Assistant Marketplace integration. It adds a dedicated **Music** tab to your Home Assistant sidebar with a YouTube Music inspired layout, built-in browser audio, smooth speaker switching, and full Music Assistant provider setup.

## Preview

<p align="center">
  <img src="docs/assets/preview-home.png" alt="TuneMA desktop home view" width="100%" />
</p>

<table>
  <tr>
    <td width="50%">
      <img src="docs/assets/preview-now-playing.png" alt="Now Playing with Up Next queue and Autoplay" width="100%" />
      <p align="center"><sub><strong>Now Playing</strong> with Up Next, Autoplay, synced lyrics, and related tracks</sub></p>
    </td>
    <td width="50%">
      <img src="docs/assets/preview-speakers.png" alt="Speaker switcher with inline volume sliders and queue transfer" width="100%" />
      <p align="center"><sub><strong>Speaker Switcher</strong> with browser audio, smooth volume sliders, and one-click Move</sub></p>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/assets/preview-mobile.png" alt="TuneMA mobile home and Now Playing views" width="100%" />
  <br />
  <sub><strong>Mobile layout</strong> with bottom navigation, sticky mini-player, and full-screen Now Playing</sub>
</p>

## Features

- **Clean dark interface for desktop and mobile:** Collapsible sidebar with your playlists, ambient artwork-tinted headers, 4-row Quick Picks grid, horizontal recommendation shelves, and a mobile layout with a sticky mini-player and slide-up Now Playing sheet.
- **Continuous playback:** Clicking any song immediately starts playing and fills **Up Next** with similar tracks, alongside an **Autoplay** toggle, synced lyrics, and a **Related** tab.
- **Instant browser audio:** Select **This browser** in the speaker picker to play directly on your computer via Sendspin. Once selected, it stays selected across reloads and connects automatically when you play a track.
- **Smooth volume for cloud speakers:** Echo/Alexa and other high-latency speakers only send a volume update when you release the slider (zero request spam while dragging), hold the slider steady while the speaker settles, and remember the last level when a speaker does not report volume back.
- **Speaker switching and queue transfer:** Switch outputs, adjust individual speaker volumes inline, group compatible speakers, or move the active queue between rooms in one click.
- **Built-in provider management:** Add, edit, sync, and reconfigure any Music Assistant music, player, metadata, or plugin provider (such as YouTube Music, Jellyfin, Alexa, Sonos, or Cast) directly inside TuneMA.
- **Zero extra containers:** Ships as a standard Home Assistant custom integration with a built-in authenticated reverse proxy and automatic discovery of your Music Assistant server.

## Installation

Requires **Home Assistant 2026.11+** with the built-in Marketplace and a running **Music Assistant** server.

1. Open Home Assistant and go to **Settings > Marketplace**.
2. Open the top-right menu (`⋮`) > **Custom repositories** and add:
   ```text
   https://github.com/justdimaa/tunema
   ```
   Select **Integration** as the category.
3. Search for **TuneMA** and click **Download**.
4. Go to **Settings > Devices & Services > Add Integration > TuneMA**.
   - If the official Music Assistant integration is already installed, your server URL is detected automatically.
   - Leave the access token empty for per-browser sign-in, or paste a long-lived Music Assistant token for automatic sign-in.
5. **Music** appears in your Home Assistant sidebar right away.

### Tips

- **Standalone desktop window:** After opening TuneMA once in Home Assistant, visit `https://<your-ha-url>/api/tunema/app/` and use your browser's **Install App** option for a dedicated window without the Home Assistant sidebar.
- **iOS background audio:** Browsing, casting, speaker switching, Echo control, lyrics, and provider setup all work in Safari and the Home Assistant iOS app. For locked-screen playback directly on iPhone speakers, AirPods, or CarPlay, WebKit restricts background web audio, so pair TuneMA with a native iOS Sendspin client when listening locally on an iPhone.

## Development

```bash
cd web
npm install
```

Create `web/.env.local` pointing to your Music Assistant instance:

```bash
VITE_DEV_MA_URL=http://<your-music-assistant-host>:8095
```

Start the dev server or build the production bundle into `custom_components/tunema/www/`:

```bash
npm run dev
npm run build
```

Run tests:

```bash
cd web && npm test
python tests/test_proxy.py
```

## License

[MIT](LICENSE)
