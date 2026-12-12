import type { MediaItem, Player, PlayerQueue } from "../api/types";
import { canonicalMediaKey } from "./playlists";

export interface PlayingContext {
  playerId: string;
  playlistKey: string;
  playlistUri: string;
}

export interface PendingPlayState {
  gen: number;
  playerId: string;
  trackUri: string | null;
  trackKey: string | null;
  playlistKey: string | null;
  previousUri: string | null;
  startedAt: number;
}

export interface ParsedUri {
  raw: string;
  provider: string;
  domain: string;
  mediaType: string;
  itemId: string;
}

export function parseMediaUri(uri: string | null | undefined): ParsedUri | null {
  if (!uri || typeof uri !== "string") return null;
  const schemeIdx = uri.indexOf("://");
  if (schemeIdx <= 0) return null;
  const provider = uri.slice(0, schemeIdx);
  const rest = uri.slice(schemeIdx + 3);
  const slashIdx = rest.indexOf("/");
  if (slashIdx <= 0) return null;
  const mediaType = rest.slice(0, slashIdx);
  const itemId = rest.slice(slashIdx + 1);
  if (!itemId) return null;
  const domain = provider.split("--")[0];
  return { raw: uri, provider, domain, mediaType, itemId };
}

/**
 * True when either the active player or its queue reports active playback.
 * Handles Sendspin / Alexa timing where queue.state can lead player.playback_state.
 */
export function isActivePlaybackPlaying(
  player: Player | null | undefined,
  queue: PlayerQueue | null | undefined
): boolean {
  if (queue?.state) {
    if (queue.state === "playing") return true;
    if (queue.state === "paused" || queue.state === "idle") {
      return player?.playback_state === "playing";
    }
  }
  return player?.playback_state === "playing";
}

function itemIdentityTokens(
  item: Pick<MediaItem, "uri" | "provider" | "item_id" | "provider_mappings"> | null | undefined
): Set<string> {
  const tokens = new Set<string>();
  if (!item) return tokens;

  if (item.uri) {
    tokens.add(`uri:${item.uri}`);
    const parsed = parseMediaUri(item.uri);
    if (parsed) {
      tokens.add(`prov:${parsed.provider}:${parsed.itemId}`);
      tokens.add(`dom:${parsed.domain}:${parsed.itemId}`);
    }
  }
  if (item.provider && item.item_id) {
    tokens.add(`prov:${item.provider}:${item.item_id}`);
    tokens.add(`dom:${item.provider.split("--")[0]}:${item.item_id}`);
  }
  for (const pm of item.provider_mappings || []) {
    if (!pm.item_id) continue;
    if (pm.provider_instance) tokens.add(`prov:${pm.provider_instance}:${pm.item_id}`);
    if (pm.provider_domain) tokens.add(`dom:${pm.provider_domain}:${pm.item_id}`);
  }
  return tokens;
}

/**
 * Canonical track matcher resilient to library:// vs provider:// URI differences
 * (e.g. Library/All favorited tracks returning library://track/13 while MA plays
 * ytmusic--xxx://track/TRACK_ID).
 */
export function matchesActiveTrack(
  item: Pick<MediaItem, "uri" | "provider" | "item_id" | "provider_mappings"> | null | undefined,
  player: Player | null | undefined,
  queue: PlayerQueue | null | undefined
): boolean {
  if (!item) return false;
  const candidateTokens = itemIdentityTokens(item);
  if (candidateTokens.size === 0) return false;

  const activeTokens = new Set<string>();
  const playerUri = player?.current_media?.uri;
  if (playerUri) {
    activeTokens.add(`uri:${playerUri}`);
    const parsed = parseMediaUri(playerUri);
    if (parsed) {
      activeTokens.add(`prov:${parsed.provider}:${parsed.itemId}`);
      activeTokens.add(`dom:${parsed.domain}:${parsed.itemId}`);
    }
  }

  const queueMedia = queue?.current_item?.media_item;
  if (queueMedia) {
    for (const tok of itemIdentityTokens(queueMedia)) {
      activeTokens.add(tok);
    }
  }

  for (const tok of candidateTokens) {
    if (activeTokens.has(tok)) return true;
  }
  return false;
}

export function isTrackCurrentlyLoading(
  track: Pick<MediaItem, "uri" | "provider" | "item_id" | "provider_mappings"> | null | undefined,
  pendingPlay: PendingPlayState | null,
  activePlayerId: string | null
): boolean {
  if (!track || !pendingPlay || !activePlayerId || pendingPlay.playerId !== activePlayerId) {
    return false;
  }
  if (pendingPlay.trackUri && track.uri === pendingPlay.trackUri) return true;
  if (pendingPlay.trackKey && canonicalMediaKey(track) === pendingPlay.trackKey) return true;
  return false;
}

export function isPlaylistCurrentlyLoading(
  playlist: Pick<MediaItem, "uri" | "provider" | "item_id" | "provider_mappings"> | null | undefined,
  pendingPlay: PendingPlayState | null,
  activePlayerId: string | null
): boolean {
  if (!playlist || !pendingPlay || !activePlayerId || pendingPlay.playerId !== activePlayerId) {
    return false;
  }
  return Boolean(pendingPlay.playlistKey && pendingPlay.playlistKey === canonicalMediaKey(playlist));
}

export function isPlaylistCurrentlyPlaying(
  playlist: Pick<MediaItem, "uri" | "provider" | "item_id" | "provider_mappings"> | null | undefined,
  playingContext: PlayingContext | null,
  activePlayerId: string | null,
  player: Player | null | undefined,
  queue: PlayerQueue | null | undefined
): boolean {
  if (
    !playlist ||
    !playingContext ||
    !activePlayerId ||
    playingContext.playerId !== activePlayerId
  ) {
    return false;
  }
  if (!isActivePlaybackPlaying(player, queue)) return false;
  return (
    playingContext.playlistKey === canonicalMediaKey(playlist) ||
    (Boolean(playingContext.playlistUri) && playingContext.playlistUri === playlist.uri)
  );
}

/**
 * Determine whether a fresh player/queue state satisfies and clears `pendingPlay`.
 */
export function shouldClearPendingPlay(
  pendingPlay: PendingPlayState | null,
  player: Player | null | undefined,
  queue: PlayerQueue | null | undefined
): boolean {
  if (!pendingPlay) return false;
  if (!isActivePlaybackPlaying(player, queue)) return false;

  // Specific track click: wait until that exact track (or mapped provider track) is active & playing
  if (pendingPlay.trackUri || pendingPlay.trackKey) {
    const syntheticItem = {
      uri: pendingPlay.trackUri || "",
      provider: pendingPlay.trackKey?.split(":")[0] || "",
      item_id: pendingPlay.trackKey?.includes(":")
        ? pendingPlay.trackKey.slice(pendingPlay.trackKey.indexOf(":") + 1)
        : "",
      provider_mappings: pendingPlay.trackKey?.includes(":")
        ? [
            {
              provider_domain: pendingPlay.trackKey.split(":")[0],
              provider_instance: pendingPlay.trackKey.split(":")[0],
              item_id: pendingPlay.trackKey.slice(pendingPlay.trackKey.indexOf(":") + 1),
              available: true,
            },
          ]
        : [],
    };
    return matchesActiveTrack(syntheticItem, player, queue);
  }

  // Playlist / container play: clear once playback is active and track changed (or 1.2s elapsed after request)
  const currentUri = queue?.current_item?.media_item?.uri || player?.current_media?.uri || null;
  if (currentUri && currentUri !== pendingPlay.previousUri) return true;
  if (currentUri && Date.now() - pendingPlay.startedAt >= 1200) return true;
  return false;
}
