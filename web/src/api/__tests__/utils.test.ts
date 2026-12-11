import { describe, expect, it } from "vitest";
import { snapImageSize } from "../maClient";
import { dedupeSimilarTracks, formatPlayerLabel, parseLrc, playerCapabilities } from "../../utils/format";
import { pickInitialPlayer } from "../../store/useStore";
import { isEntryVisible } from "../../components/ConfigEntryField";
import type { ConfigEntry, Player } from "../types";

describe("TuneMA utility logic", () => {
  it("parses synced LRC timestamps in chronological order", () => {
    const lines = parseLrc("[00:12.50]Line two\n[00:04.00]Line one\n[00:12.50][00:30.00]Chorus");
    expect(lines).toEqual([
      { time: 4, text: "Line one" },
      { time: 12.5, text: "Line two" },
      { time: 12.5, text: "Chorus" },
      { time: 30, text: "Chorus" },
    ]);
  });

  it("hides unsupported shuffle/repeat/seek/group controls for Alexa players", () => {
    const alexaPlayer: Player = {
      player_id: "echo-room",
      provider: "alexa",
      type: "player",
      name: "Room Speaker",
      available: true,
      enabled: true,
      powered: true,
      playback_state: "idle",
      supported_features: ["pause", "volume_set", "play_media"],
      volume_level: null,
      volume_muted: null,
      elapsed_time: null,
      elapsed_time_last_updated: null,
      group_members: [],
      can_group_with: [],
      synced_to: null,
      active_group: null,
      active_source: null,
      current_media: null,
    };

    const caps = playerCapabilities(alexaPlayer, null);
    expect(caps.isAlexa).toBe(true);
    expect(caps.canShuffle).toBe(false);
    expect(caps.canRepeat).toBe(false);
    expect(caps.canSeek).toBe(false);
    expect(caps.canGroup).toBe(false);
    expect(caps.canVolume).toBe(true);
  });

  it("evaluates ConfigEntry depends_on, hidden, and advanced rules", () => {
    const depEntry: ConfigEntry = {
      key: "token_url",
      type: "string",
      depends_on: "use_po_token",
      depends_on_value: true,
    };
    expect(isEntryVisible(depEntry, { use_po_token: false }, false)).toBe(false);
    expect(isEntryVisible(depEntry, { use_po_token: true }, false)).toBe(true);

    const advEntry: ConfigEntry = { key: "log_level", type: "string", advanced: true };
    expect(isEntryVisible(advEntry, {}, false)).toBe(false);
    expect(isEntryVisible(advEntry, {}, true)).toBe(true);
  });

  it("snaps imageproxy sizes to MA's supported bucket whitelist", () => {
    expect(snapImageSize(0)).toBe(0);
    expect(snapImageSize(64)).toBe(80);
    expect(snapImageSize(128)).toBe(160);
    expect(snapImageSize(256)).toBe(256);
    expect(snapImageSize(384)).toBe(512);
    expect(snapImageSize(640)).toBe(1024);
    expect(snapImageSize(2048)).toBe(1024);
  });

  it("deduplicates similar tracks against the seed by URI and title+artist", () => {
    const mkArtist = (id: string, provider: string, name: string) => ({
      item_id: id,
      provider,
      name,
      uri: `${provider}://artist/${id}`,
      media_type: "artist" as const,
    });
    const seed = {
      item_id: "q1",
      provider: "ytmusic",
      media_type: "track" as const,
      uri: "ytmusic://track/q1",
      name: "Internet Baby",
      artists: [mkArtist("a1", "ytmusic", "S3RL")],
    };
    const candidates = [
      { ...seed }, // exact same URI
      { ...seed, item_id: "lib1", provider: "library", uri: "library://track/lib1" }, // same title+artist across providers
      {
        item_id: "q2",
        provider: "ytmusic",
        media_type: "track" as const,
        uri: "ytmusic://track/q2",
        name: "Tripping on Mushrooms",
        artists: [mkArtist("a1", "ytmusic", "S3RL")],
      },
      {
        item_id: "q2-dup",
        provider: "library",
        media_type: "track" as const,
        uri: "library://track/q2-dup",
        name: "tripping on mushrooms ",
        artists: [mkArtist("a1", "library", "s3rl")],
      },
      {
        item_id: "q3",
        provider: "ytmusic",
        media_type: "track" as const,
        uri: "ytmusic://track/q3",
        name: "Clouds",
        artists: [mkArtist("a2", "ytmusic", "LaXal")],
      },
    ];
    const result = dedupeSimilarTracks(seed, candidates);
    expect(result.map((t) => t.uri)).toEqual(["ytmusic://track/q2", "ytmusic://track/q3"]);
  });

  it("formats local browser player labels concisely while respecting custom names", () => {
    const mkPlayer = (name: string, displayName?: string): Player => ({
      player_id: "local-id",
      provider: "sendspin",
      type: "player",
      name,
      display_name: displayName,
      available: true,
      enabled: true,
      powered: true,
      playback_state: "idle",
      supported_features: ["play_media", "volume_set"],
      volume_level: 80,
      volume_muted: false,
      elapsed_time: null,
      elapsed_time_last_updated: null,
      group_members: [],
      can_group_with: [],
      synced_to: null,
      active_group: null,
      active_source: null,
      current_media: null,
    });

    expect(formatPlayerLabel(null, true)).toBe("This browser");
    expect(formatPlayerLabel(mkPlayer("TuneMA (Chrome on Windows)"), true)).toBe("This browser");
    expect(formatPlayerLabel(mkPlayer("TuneMA (Chrome on Windows)", "Desk PC"), true)).toBe(
      "Desk PC"
    );
    expect(formatPlayerLabel(mkPlayer("Living Room"), false)).toBe("Living Room");
    expect(formatPlayerLabel(null, false)).toBe("Select speaker");
  });

  it("preserves a saved local browser speaker even before Sendspin reconnects", () => {
    const echo: Player = {
      player_id: "echo-room",
      provider: "alexa",
      type: "player",
      name: "Room Speaker",
      available: true,
      enabled: true,
      powered: true,
      playback_state: "idle",
      supported_features: ["play_media"],
      volume_level: null,
      volume_muted: null,
      elapsed_time: null,
      elapsed_time_last_updated: null,
      group_members: [],
      can_group_with: [],
      synced_to: null,
      active_group: null,
      active_source: null,
      current_media: null,
    };
    const offlineBrowser: Player = {
      ...echo,
      player_id: "browser-client-1",
      provider: "sendspin",
      name: "TuneMA (Chrome on Windows)",
      available: false,
    };

    // Reload when browser was previously selected: must keep browser selected even while offline
    expect(pickInitialPlayer([echo, offlineBrowser], "browser-client-1", "browser-client-1")).toBe(
      "browser-client-1"
    );
    // Fresh user with no room speakers: defaults straight to browser
    expect(pickInitialPlayer([], "browser-client-1", null)).toBe("browser-client-1");
    // Fresh user with an available room speaker: selects room speaker until they switch
    expect(pickInitialPlayer([echo, offlineBrowser], "browser-client-1", null)).toBe("echo-room");
  });
});
