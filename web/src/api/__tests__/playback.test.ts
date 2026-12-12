import { describe, expect, it } from "vitest";
import type { MediaItem, Player, PlayerQueue } from "../types";
import {
  isActivePlaybackPlaying,
  isPlaylistCurrentlyLoading,
  isPlaylistCurrentlyPlaying,
  isTrackCurrentlyLoading,
  matchesActiveTrack,
  shouldClearPendingPlay,
  type PendingPlayState,
  type PlayingContext,
} from "../../utils/playback";

const basePlayer = (overrides: Partial<Player> = {}): Player => ({
  player_id: "spk-1",
  provider: "sendspin",
  type: "player",
  name: "Web Player",
  available: true,
  enabled: true,
  powered: true,
  playback_state: "playing",
  supported_features: [],
  volume_level: 50,
  volume_muted: false,
  elapsed_time: 10,
  elapsed_time_last_updated: 1000,
  group_members: [],
  can_group_with: [],
  synced_to: null,
  active_group: null,
  active_source: null,
  current_media: {
    uri: "ytmusic--demo1://track/TRACK_DEMO_1",
    media_type: "track",
    title: "Song A",
  },
  ...overrides,
});

const baseQueue = (overrides: Partial<PlayerQueue> = {}): PlayerQueue => ({
  queue_id: "spk-1",
  active: true,
  display_name: "Web Player",
  available: true,
  items: 5,
  shuffle_enabled: false,
  repeat_mode: "off",
  current_index: 0,
  elapsed_time: 10,
  elapsed_time_last_updated: 1000,
  state: "playing",
  current_item: {
    queue_id: "spk-1",
    queue_item_id: "qi-1",
    name: "Song A",
    duration: 200,
    sort_index: 0,
    media_item: {
      item_id: "TRACK_DEMO_1",
      provider: "ytmusic--demo1",
      uri: "ytmusic--demo1://track/TRACK_DEMO_1",
      name: "Song A",
      media_type: "track",
      provider_mappings: [
        {
          item_id: "TRACK_DEMO_1",
          provider_domain: "ytmusic",
          provider_instance: "ytmusic--demo1",
          available: true,
        },
      ],
    },
  },
  next_item: null,
  ...overrides,
});

describe("Canonical playback matching & pending-play lifecycle", () => {
  it("matches library:// tracks against playing provider:// URIs via provider_mappings", () => {
    const libraryTrack: MediaItem = {
      item_id: "13",
      provider: "library",
      uri: "library://track/13",
      name: "Song A",
      media_type: "track",
      provider_mappings: [
        {
          item_id: "TRACK_DEMO_1",
          provider_domain: "ytmusic",
          provider_instance: "ytmusic--demo1",
          available: true,
        },
      ],
    };
    const otherTrack: MediaItem = {
      item_id: "99",
      provider: "library",
      uri: "library://track/99",
      name: "Song B",
      media_type: "track",
      provider_mappings: [
        {
          item_id: "OTHER_ID",
          provider_domain: "ytmusic",
          provider_instance: "ytmusic--demo1",
          available: true,
        },
      ],
    };

    const player = basePlayer();
    const queue = baseQueue();
    expect(matchesActiveTrack(libraryTrack, player, queue)).toBe(true);
    expect(matchesActiveTrack(otherTrack, player, queue)).toBe(false);

    // Works even if player.current_media is null while queue.current_item is populated
    expect(matchesActiveTrack(libraryTrack, basePlayer({ current_media: null }), queue)).toBe(true);
  });

  it("treats queue.state === playing as playing even before player.playback_state catches up", () => {
    const player = basePlayer({ playback_state: "idle" });
    const queue = baseQueue({ state: "playing" });
    expect(isActivePlaybackPlaying(player, queue)).toBe(true);
    expect(isActivePlaybackPlaying(basePlayer({ playback_state: "paused" }), baseQueue({ state: "paused" }))).toBe(false);
  });

  it("tracks playlist loading and playing state and clears pendingPlay only when target track plays", () => {
    const playlist: MediaItem = {
      item_id: "14",
      provider: "library",
      uri: "library://playlist/14",
      name: "Focus",
      media_type: "playlist",
      provider_mappings: [
        { item_id: "PL_FOCUS", provider_domain: "ytmusic", provider_instance: "ytmusic--1", available: true },
      ],
    };
    const clickedTrack: MediaItem = {
      item_id: "25",
      provider: "library",
      uri: "library://track/25",
      name: "Song B",
      media_type: "track",
      provider_mappings: [
        { item_id: "TRACK_B", provider_domain: "ytmusic", provider_instance: "ytmusic--1", available: true },
      ],
    };

    const pending: PendingPlayState = {
      gen: 2,
      playerId: "spk-1",
      trackUri: clickedTrack.uri,
      trackKey: "ytmusic:TRACK_B",
      playlistKey: "ytmusic:PL_FOCUS",
      previousUri: "ytmusic--1://track/OLD",
      startedAt: Date.now(),
    };
    const ctx: PlayingContext = {
      playerId: "spk-1",
      playlistKey: "ytmusic:PL_FOCUS",
      playlistUri: playlist.uri,
    };

    expect(isTrackCurrentlyLoading(clickedTrack, pending, "spk-1")).toBe(true);
    expect(isPlaylistCurrentlyLoading(playlist, pending, "spk-1")).toBe(true);

    // Still playing OLD track -> do NOT clear pending yet
    expect(
      shouldClearPendingPlay(
        pending,
        basePlayer({ current_media: { uri: "ytmusic--1://track/OLD" }, playback_state: "playing" }),
        baseQueue({ current_item: null, state: "playing" })
      )
    ).toBe(false);

    // Target track started -> clear pending and mark playlist playing
    const nowPlayer = basePlayer({
      current_media: { uri: "ytmusic--1://track/TRACK_B" },
      playback_state: "playing",
    });
    const nowQueue = baseQueue({ current_item: null, state: "playing" });
    expect(shouldClearPendingPlay(pending, nowPlayer, nowQueue)).toBe(true);
    expect(isPlaylistCurrentlyPlaying(playlist, ctx, "spk-1", nowPlayer, nowQueue)).toBe(true);
  });
});
