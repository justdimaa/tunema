import { describe, expect, it } from "vitest";
import { snapImageSize } from "../maClient";
import { parseLrc, playerCapabilities } from "../../utils/format";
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
});
