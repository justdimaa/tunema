import { describe, expect, it } from "vitest";
import type { MediaItem, Player, PlayerQueue } from "../types";
import {
  getActivePlaybackProviderDomains,
  getMediaProviderDomains,
  normalizeProviderDomain,
  normalizeSvgDataUriForDark,
} from "../../utils/providers";
import {
  buildStableDesktopSpeakerEntries,
  buildStableSpeakerList,
} from "../../utils/speakers";

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

function decodeSvgDataUri(uri: string): string {
  return Buffer.from(uri.replace("data:image/svg+xml;base64,", ""), "base64").toString("utf8");
}

const mkPlayer = (overrides: Partial<Player> = {}): Player => ({
  player_id: "p-1",
  provider: "alexa",
  type: "player",
  name: "Speaker",
  available: true,
  enabled: true,
  powered: true,
  playback_state: "idle",
  supported_features: [],
  volume_level: 40,
  volume_muted: false,
  elapsed_time: 0,
  elapsed_time_last_updated: 0,
  group_members: [],
  can_group_with: [],
  synced_to: null,
  active_group: null,
  active_source: null,
  current_media: null,
  ...overrides,
});

describe("Provider domain resolution & dark-mode SVG normalization", () => {
  it("resolves provider domains from mappings, provider instance, URI, library playlists, and folder fallback", () => {
    expect(normalizeProviderDomain("ytmusic--inst123")).toBe("ytmusic");
    expect(normalizeProviderDomain("library")).toBeNull();
    expect(normalizeProviderDomain("recommendations")).toBeNull();

    const multiTrack: MediaItem = {
      item_id: "1",
      provider: "library",
      uri: "library://track/1",
      name: "Shared Song",
      media_type: "track",
      provider_mappings: [
        { item_id: "jf1", provider_domain: "jellyfin", provider_instance: "jellyfin--1", available: false },
        { item_id: "yt1", provider_domain: "ytmusic", provider_instance: "ytmusic--1", available: true },
        { item_id: "yt2", provider_domain: "ytmusic", provider_instance: "ytmusic--2", available: true },
      ],
    };
    // Available mapping first, deduplicated
    expect(getMediaProviderDomains(multiTrack)).toEqual(["ytmusic", "jellyfin"]);

    // URI scheme fallback when provider is library and mappings are empty
    const uriOnly: MediaItem = {
      item_id: "2",
      provider: "library",
      uri: "spotify--abc://track/XYZ",
      name: "Spot Track",
      media_type: "track",
    };
    expect(getMediaProviderDomains(uriOnly)).toEqual(["spotify"]);

    // Library playlist stub resolved via knownPlaylists
    const knownPl: MediaItem = {
      item_id: "42",
      provider: "library",
      uri: "library://playlist/42",
      name: "Sleep",
      media_type: "playlist",
      provider_mappings: [
        { item_id: "PL_SLEEP", provider_domain: "ytmusic", provider_instance: "ytmusic--1", available: true },
      ],
    };
    const stubPl: MediaItem = {
      item_id: "42",
      provider: "library",
      uri: "library://playlist/42",
      name: "Sleep",
      media_type: "playlist",
      provider_mappings: [],
    };
    expect(getMediaProviderDomains(stubPl, { knownPlaylists: [knownPl] })).toEqual(["ytmusic"]);

    // Folder fallback for lightweight recommendation items
    const folderItem: MediaItem = {
      item_id: "99",
      provider: "library",
      uri: "library://track/99",
      name: "Mix Track",
      media_type: "track",
    };
    expect(getMediaProviderDomains(folderItem, { fallbackProvider: "ytmusic--abc" })).toEqual([
      "ytmusic",
    ]);
  });

  it("extracts active playback provider from queue item or player current_media URI", () => {
    const player = mkPlayer({
      current_media: { uri: "ytmusic--inst1://track/ABC", title: "Track 1" },
    });
    const queue = {
      queue_id: "p-1",
      active: true,
      display_name: "Speaker",
      available: true,
      items: 1,
      shuffle_enabled: false,
      repeat_mode: "off" as const,
      current_index: 0,
      elapsed_time: 5,
      elapsed_time_last_updated: 100,
      state: "playing" as const,
      current_item: null,
      next_item: null,
    } as PlayerQueue;

    expect(getActivePlaybackProviderDomains(player, queue)).toEqual(["ytmusic"]);
  });

  it("lightens black/currentColor/implicit-unfilled SVGs while preserving colored brand icons", () => {
    // Implicit unfilled SVG (e.g. Wikipedia)
    const wiki = svgDataUri('<svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>');
    expect(decodeSvgDataUri(normalizeSvgDataUriForDark(wiki))).toContain('fill="#f5f5f7"');

    // currentColor SVG (e.g. ORF Radiothek, AirPlay Receiver)
    const currentCol = svgDataUri(
      '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M1 1h10"/></svg>'
    );
    expect(decodeSvgDataUri(normalizeSvgDataUriForDark(currentCol))).toContain('fill="#f5f5f7"');

    // Explicit black-only SVG (e.g. Nicovideo)
    const blackOnly = svgDataUri('<svg viewBox="0 0 24 24"><path fill="#000" d="M1 1h10"/></svg>');
    expect(decodeSvgDataUri(normalizeSvgDataUriForDark(blackOnly))).toContain('fill="#f5f5f7"');

    // Brand colored SVG (e.g. YouTube Music) stays untouched
    const ytm = svgDataUri(
      '<svg viewBox="0 0 24 24"><circle fill="#FF0000" r="12"/><path fill="white" d="M0 0"/></svg>'
    );
    expect(normalizeSvgDataUriForDark(ytm)).toBe(ytm);

    // Gradient SVG with black root fill (e.g. Apple Music) stays untouched
    const apple = svgDataUri(
      '<svg fill="#000000" viewBox="0 0 24 24"><linearGradient id="g"><stop stop-color="#FA233B"/></linearGradient><rect fill="url(#g)"/></svg>'
    );
    expect(normalizeSvgDataUriForDark(apple)).toBe(apple);
  });
});

describe("Spatially stable speaker ordering", () => {
  it("keeps This browser first and room speakers alphabetically fixed regardless of playback state", () => {
    const localId = "local-browser";
    const local = mkPlayer({ player_id: localId, provider: "sendspin", name: "Web Player", playback_state: "idle" });
    const zed = mkPlayer({ player_id: "p-z", name: "Studio", playback_state: "playing" });
    const alpha = mkPlayer({ player_id: "p-a", name: "Den speaker", playback_state: "idle" });
    const mid = mkPlayer({ player_id: "p-m", name: "Kitchen", playback_state: "playing" });
    const offline = mkPlayer({ player_id: "p-off", name: "Attic", available: false });

    const proj1 = buildStableSpeakerList([zed, local, offline, mid, alpha], localId, false);
    expect(proj1.visibleSpeakers.map((p) => p.name)).toEqual([
      "Den speaker",
      "Kitchen",
      "Studio",
    ]);
    expect(proj1.hiddenCount).toBe(1);

    const desktop1 = buildStableDesktopSpeakerEntries(
      proj1.visibleSpeakers,
      localId,
      proj1.localPlayer,
      true
    );
    expect(desktop1.map((e) => e.id)).toEqual([localId, "p-a", "p-m", "p-z"]);

    // Flip playback states completely -> positions must NOT move at all
    const proj2 = buildStableSpeakerList(
      [
        { ...zed, playback_state: "idle" },
        { ...local, playback_state: "playing" },
        offline,
        { ...mid, playback_state: "idle" },
        { ...alpha, playback_state: "playing" },
      ],
      localId,
      false
    );
    const desktop2 = buildStableDesktopSpeakerEntries(
      proj2.visibleSpeakers,
      localId,
      proj2.localPlayer,
      true
    );
    expect(desktop2.map((e) => e.id)).toEqual(desktop1.map((e) => e.id));

    // Revealing hidden speakers appends them after available ones without shifting indices 0..3
    const projWithHidden = buildStableSpeakerList([zed, local, offline, mid, alpha], localId, true);
    expect(projWithHidden.visibleSpeakers.map((p) => p.name)).toEqual([
      "Den speaker",
      "Kitchen",
      "Studio",
      "Attic",
    ]);
  });
});
