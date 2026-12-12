import { describe, expect, it } from "vitest";
import type { MediaItem, ProviderInstance, SidebarPreferences } from "../types";
import {
  DEFAULT_SIDEBAR_PREFERENCES,
  canDeletePlaylist,
  canEditPlaylistTracks,
  canRenamePlaylist,
  canonicalMediaKey,
  getPlaylistCreateProviders,
  isBuiltInAutoMix,
  isItemFavorite,
  matchesDetailPlaylist,
  projectSidebarPlaylists,
} from "../../utils/playlists";

const providers: ProviderInstance[] = [
  {
    instance_id: "builtin",
    domain: "builtin",
    type: "music",
    name: "Music Assistant",
    available: true,
    supported_features: [
      "library_playlists",
      "library_playlists_edit",
      "playlist_create",
      "playlist_tracks_edit",
    ],
  },
  {
    instance_id: "ytmusic--abc",
    domain: "ytmusic",
    type: "music",
    name: "YouTube Music",
    available: true,
    supported_features: ["library_playlists", "recommendations"],
  },
  {
    instance_id: "spotify--xyz",
    domain: "spotify",
    type: "music",
    name: "Spotify",
    available: true,
    supported_features: [
      "library_playlists",
      "library_playlists_edit",
      "playlist_create",
      "playlist_tracks_edit",
    ],
  },
];

const mkPlaylist = (overrides: Partial<MediaItem>): MediaItem => ({
  item_id: "1",
  provider: "library",
  uri: "library://playlist/1",
  name: "Playlist",
  media_type: "playlist",
  is_editable: false,
  favorite: false,
  provider_mappings: [],
  ...overrides,
});

describe("Sidebar & playlist curation model", () => {
  it("distinguishes built-in auto-mixes from user-created builtin playlists", () => {
    const autoMix = mkPlaylist({
      item_id: "4",
      name: "500 Random tracks (from library)",
      is_editable: false,
      provider_mappings: [
        { item_id: "random_tracks", provider_domain: "builtin", provider_instance: "builtin", available: true },
      ],
    });
    const userLocal = mkPlaylist({
      item_id: "20",
      name: "Late Night Focus",
      is_editable: true,
      provider_mappings: [
        { item_id: "custom_uuid", provider_domain: "builtin", provider_instance: "builtin", available: true },
      ],
    });

    expect(isBuiltInAutoMix(autoMix)).toBe(true);
    expect(isBuiltInAutoMix(userLocal)).toBe(false);
    expect(canEditPlaylistTracks(autoMix, providers)).toBe(false);
    expect(canEditPlaylistTracks(userLocal, providers)).toBe(true);
    expect(canDeletePlaylist(autoMix, providers)).toBe(false);
    expect(canDeletePlaylist(userLocal, providers)).toBe(true);
    expect(canRenamePlaylist(autoMix, providers)).toBe(false);
    expect(canRenamePlaylist(userLocal, providers)).toBe(true);
  });

  it("gates edit/delete/rename honestly on read-only providers even when is_editable is true", () => {
    const ytOwned = mkPlaylist({
      item_id: "13",
      name: "Road Trip",
      is_editable: true,
      provider_mappings: [
        { item_id: "PL_ROAD", provider_domain: "ytmusic", provider_instance: "ytmusic--abc", available: true },
      ],
    });
    const spotifyOwned = mkPlaylist({
      item_id: "30",
      name: "Gym Mix",
      is_editable: true,
      provider_mappings: [
        { item_id: "sp_gym", provider_domain: "spotify", provider_instance: "spotify--xyz", available: true },
      ],
    });

    // ytmusic lacks playlist_tracks_edit and library_playlists_edit in MA
    expect(canEditPlaylistTracks(ytOwned, providers)).toBe(false);
    expect(canDeletePlaylist(ytOwned, providers)).toBe(false);
    expect(canRenamePlaylist(ytOwned, providers)).toBe(false);

    // spotify advertises playlist_tracks_edit + library_playlists_edit
    expect(canEditPlaylistTracks(spotifyOwned, providers)).toBe(true);
    expect(canDeletePlaylist(spotifyOwned, providers)).toBe(true);
    expect(canRenamePlaylist(spotifyOwned, providers)).toBe(false); // builtin-only safe rename

    expect(getPlaylistCreateProviders(providers).map((p) => p.domain)).toEqual(["builtin", "spotify"]);
  });

  it("uses sync-resilient canonical keys and matches DetailTarget across provider URIs", () => {
    const pl = mkPlaylist({
      item_id: "12",
      uri: "library://playlist/12",
      provider_mappings: [
        { item_id: "PL_SYNCED", provider_domain: "ytmusic", provider_instance: "ytmusic--abc", available: true },
      ],
    });

    expect(canonicalMediaKey(pl)).toBe("ytmusic:PL_SYNCED");
    expect(matchesDetailPlaylist(pl, { mediaType: "playlist", itemId: "12", provider: "library" })).toBe(true);
    expect(matchesDetailPlaylist(pl, { mediaType: "playlist", itemId: "PL_SYNCED", provider: "ytmusic--abc" })).toBe(true);
    expect(matchesDetailPlaylist(pl, { mediaType: "album", itemId: "12", provider: "library" })).toBe(false);
  });

  it("projects Pinned -> Your playlists -> Built-in mixes and tracks hidden playlists separately", () => {
    const mix = mkPlaylist({
      item_id: "1",
      uri: "library://playlist/1",
      name: "500 Random tracks",
      is_editable: false,
      provider_mappings: [
        { item_id: "random_tracks", provider_domain: "builtin", provider_instance: "builtin", available: true },
      ],
    });
    const plA = mkPlaylist({
      item_id: "10",
      uri: "library://playlist/10",
      name: "Chill Synth",
      provider_mappings: [
        { item_id: "PL_A", provider_domain: "ytmusic", provider_instance: "ytmusic--abc", available: true },
      ],
    });
    const plB = mkPlaylist({
      item_id: "11",
      uri: "library://playlist/11",
      name: "Liked Music",
      favorite: true,
      provider_mappings: [
        { item_id: "LM", provider_domain: "ytmusic", provider_instance: "ytmusic--abc", available: true },
      ],
    });
    const plHidden = mkPlaylist({
      item_id: "12",
      uri: "library://playlist/12",
      name: "Old Mix",
      provider_mappings: [
        { item_id: "PL_OLD", provider_domain: "ytmusic", provider_instance: "ytmusic--abc", available: true },
      ],
    });

    const prefs: SidebarPreferences = {
      ...DEFAULT_SIDEBAR_PREFERENCES,
      pinned: [{ key: "ytmusic:LM", mediaType: "playlist", uri: plB.uri }],
      hidden: ["ytmusic:PL_OLD"],
      showBuiltInMixes: true,
    };

    const proj = projectSidebarPlaylists([mix, plA, plB, plHidden], prefs);
    expect(proj.visible.map((p) => p.name)).toEqual(["Liked Music", "Chill Synth", "500 Random tracks"]);
    expect(proj.pinned.map((p) => p.name)).toEqual(["Liked Music"]);
    expect(proj.hiddenCount).toBe(1);
    expect(proj.hiddenItems[0].name).toBe("Old Mix");
    expect(proj.builtInCount).toBe(1);

    // Hiding built-in mixes leaves user playlists intact
    const noMix = projectSidebarPlaylists([mix, plA, plB, plHidden], {
      ...prefs,
      showBuiltInMixes: false,
    });
    expect(noMix.visible.map((p) => p.name)).toEqual(["Liked Music", "Chill Synth"]);

    // Favorite override updates favoritesOnly filtering immediately
    const favProj = projectSidebarPlaylists(
      [mix, plA, plB],
      { ...DEFAULT_SIDEBAR_PREFERENCES, favoritesOnly: true },
      { [plA.uri]: true, [plB.uri]: false }
    );
    expect(favProj.visible.map((p) => p.name)).toEqual(["Chill Synth"]);
    expect(isItemFavorite(plA, { [plA.uri]: true })).toBe(true);
    expect(isItemFavorite(plB, { [plB.uri]: false })).toBe(false);
  });
});
