import type { Player } from "../api/types";

export interface StableSpeakerProjection {
  visibleSpeakers: Player[];
  hiddenCount: number;
  localPlayer: Player | null;
}

export interface DesktopSpeakerEntry {
  id: string;
  isLocal: boolean;
  player: Player | null;
}

function comparePlayersStably(a: Player, b: Player): number {
  const nameDiff = (a.display_name || a.name).localeCompare(b.display_name || b.name, undefined, {
    sensitivity: "base",
    numeric: true,
  });
  if (nameDiff !== 0) return nameDiff;
  return a.player_id.localeCompare(b.player_id);
}

/**
 * Compute a spatially stable speaker list that NEVER reorders when switching
 * active speakers or toggling play/pause.
 *
 * - Normal available speakers stay in fixed alphabetical order.
 * - When `showHidden` is enabled, unavailable/hidden speakers are appended
 *   alphabetically after the available speakers so existing positions never shift.
 */
export function buildStableSpeakerList(
  allPlayers: Player[],
  localClientId: string | null,
  showHidden: boolean
): StableSpeakerProjection {
  let localPlayer: Player | null = null;
  const available: Player[] = [];
  const hidden: Player[] = [];

  for (const p of allPlayers) {
    if (localClientId && p.player_id === localClientId) {
      localPlayer = p;
      continue;
    }
    const isHidden =
      !p.enabled ||
      !p.available ||
      Boolean(p.hide_in_ui) ||
      (p.provider === "sendspin" && p.private);
    if (isHidden) {
      hidden.push(p);
    } else {
      available.push(p);
    }
  }

  available.sort(comparePlayersStably);
  if (showHidden) {
    hidden.sort(comparePlayersStably);
  }

  return {
    visibleSpeakers: showHidden ? [...available, ...hidden] : available,
    hiddenCount: hidden.length,
    localPlayer,
  };
}

/**
 * Desktop horizontal Speaker Stage entries in rock-solid spatial order:
 * `This browser` is always anchored first (matching mobile's "This device" section),
 * followed by room speakers in fixed alphabetical order regardless of selection or playback state.
 */
export function buildStableDesktopSpeakerEntries(
  visibleSpeakers: Player[],
  localClientId: string | null,
  localPlayer: Player | null,
  localConnected: boolean
): DesktopSpeakerEntry[] {
  const entries: DesktopSpeakerEntry[] = [];
  if (localClientId) {
    entries.push({
      id: localClientId,
      isLocal: true,
      player: localConnected ? localPlayer : null,
    });
  }
  for (const p of visibleSpeakers) {
    entries.push({ id: p.player_id, isLocal: false, player: p });
  }
  return entries;
}
