import type { MediaItem, MediaItemPalette, Player, PlayerQueue } from "../api/types";

export function formatTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const padS = s < 10 ? `0${s}` : `${s}`;
  if (h > 0) {
    const padM = m < 10 ? `0${m}` : `${m}`;
    return `${h}:${padM}:${padS}`;
  }
  return `${m}:${padS}`;
}

export function artistNames(item: MediaItem | null | undefined): string {
  if (!item) return "";
  if (item.artists && item.artists.length > 0) {
    return item.artists.map((a) => a.name).join(", ");
  }
  if (item.owner) return item.owner;
  return "";
}

export function mediaSubtitle(item: MediaItem): string {
  const parts: string[] = [];
  if (item.media_type === "artist") {
    parts.push("Artist");
  } else if (item.media_type === "album") {
    parts.push("Album");
    const a = artistNames(item);
    if (a) parts.push(a);
    if (item.year) parts.push(String(item.year));
  } else if (item.media_type === "playlist") {
    parts.push("Playlist");
    if (item.owner) parts.push(item.owner);
  } else if (item.media_type === "radio") {
    parts.push("Radio");
  } else {
    const a = artistNames(item);
    if (a) parts.push(a);
    if (item.album?.name) parts.push(item.album.name);
  }
  return parts.join(" • ");
}

export function providerBadgeLabel(provider: string | undefined): string {
  if (!provider) return "";
  const domain = provider.split("--")[0].toLowerCase();
  const map: Record<string, string> = {
    ytmusic: "YT Music",
    jellyfin: "Jellyfin",
    spotify: "Spotify",
    apple_music: "Apple Music",
    tidal: "TIDAL",
    qobuz: "Qobuz",
    opensubsonic: "Subsonic",
    filesystem_local: "Local",
    filesystem_smb: "SMB",
    alexa: "Alexa",
    sendspin: "This Device",
    sonos: "Sonos",
    chromecast: "Cast",
    airplay: "AirPlay",
    library: "Library",
  };
  return map[domain] || domain.replace(/_/g, " ");
}

export interface LrcLine {
  time: number;
  text: string;
}

export function parseLrc(lrc: string | null | undefined): LrcLine[] {
  if (!lrc) return [];
  const lines: LrcLine[] = [];
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  for (const raw of lrc.split(/\r?\n/)) {
    const matches = [...raw.matchAll(regex)];
    if (matches.length === 0) continue;
    const text = raw.replace(regex, "").trim();
    if (!text) continue;
    for (const m of matches) {
      const min = Number(m[1]);
      const sec = Number(m[2]);
      const frac = m[3] ? Number(m[3].padEnd(3, "0")) / 1000 : 0;
      lines.push({ time: min * 60 + sec + frac, text });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

export function formatPlayerLabel(
  player: Player | null | undefined,
  isLocal = false
): string {
  if (isLocal) {
    const custom = (player?.display_name || player?.name || "").trim();
    if (custom && !custom.startsWith("TuneMA (")) {
      return custom;
    }
    return "This browser";
  }
  if (!player) return "Select speaker";
  return player.display_name || player.name;
}

export function playerCapabilities(player: Player | null | undefined, queue?: PlayerQueue | null) {
  const feats = new Set(player?.supported_features || []);
  const src = player?.source_list?.find((s) => s.id === player.active_source) || player?.source_list?.[0];
  const isAlexa = (player?.provider || "").toLowerCase().startsWith("alexa");
  const isSendspin = (player?.provider || "").toLowerCase() === "sendspin";

  return {
    isAlexa,
    canPlayPause: src?.can_play_pause || Boolean(queue?.current_item) || true,
    canNextPrev: src?.can_next_previous || Boolean(queue) || true,
    canSeek: !isAlexa && (Boolean(src?.can_seek) || Boolean(queue?.current_item) || feats.has("seek") || isSendspin),
    canShuffle: !isAlexa && (Boolean(src?.can_shuffle) || Boolean(queue) || isSendspin),
    canRepeat: !isAlexa && (Boolean(src?.can_repeat) || Boolean(queue) || isSendspin),
    canVolume: feats.has("volume_set") || player?.volume_control !== "none",
    canMute: feats.has("volume_mute") || player?.mute_control === "native",
    canGroup: (player?.can_group_with?.length ?? 0) > 0,
  };
}

export function paletteGradient(palette: MediaItemPalette | null | undefined): string {
  const primary = palette?.primary || palette?.background_dark;
  const accent = palette?.accent || primary;
  if (!primary) {
    return [
      "radial-gradient(ellipse 84% 62% at 54% 0%, rgba(255, 255, 255, 0.08) 0%, rgba(3, 3, 3, 0) 72%)",
      "radial-gradient(ellipse 46% 52% at 8% 0%, rgba(255, 255, 255, 0.05) 0%, rgba(3, 3, 3, 0) 68%)",
    ].join(", ");
  }
  const [r1, g1, b1] = primary;
  const [r2, g2, b2] = accent || primary;
  return [
    `radial-gradient(ellipse 86% 64% at 54% 0%, rgba(${r1}, ${g1}, ${b1}, 0.50) 0%, rgba(${r2}, ${g2}, ${b2}, 0.16) 46%, rgba(3, 3, 3, 0) 82%)`,
    `radial-gradient(ellipse 48% 58% at 8% 0%, rgba(${r2}, ${g2}, ${b2}, 0.30) 0%, rgba(${r1}, ${g1}, ${b1}, 0.10) 48%, rgba(3, 3, 3, 0) 76%)`,
  ].join(", ");
}

export function computeElapsed(
  player: Player | null | undefined,
  queue: PlayerQueue | null | undefined,
  nowSec: number
): number {
  const state = queue?.state || player?.playback_state || "idle";
  const base = queue?.elapsed_time ?? player?.current_media?.elapsed_time ?? player?.elapsed_time ?? 0;
  const updated =
    queue?.elapsed_time_last_updated ??
    player?.current_media?.elapsed_time_last_updated ??
    player?.elapsed_time_last_updated ??
    0;

  if (state === "playing" && updated > 0) {
    const delta = Math.max(0, nowSec - updated);
    const dur = queue?.current_item?.duration ?? player?.current_media?.duration ?? Infinity;
    return Math.min(dur || Infinity, base + delta);
  }
  return Math.max(0, base);
}

function trackIdentityKey(item: MediaItem): string {
  const title = (item.name || "").trim().toLowerCase();
  const primaryArtist = (item.artists?.[0]?.name || item.owner || "").trim().toLowerCase();
  return `${title}::${primaryArtist}`;
}

/**
 * Deduplicate similar/fallback tracks against the seed track (by URI and normalized title+artist)
 * so the clicked track is never queued twice in a row.
 */
export function dedupeSimilarTracks(seed: MediaItem, candidates: MediaItem[], limit = 24): MediaItem[] {
  const seenUris = new Set<string>();
  const seenKeys = new Set<string>();
  if (seed.uri) seenUris.add(seed.uri);
  const seedKey = trackIdentityKey(seed);
  if (seedKey !== "::") seenKeys.add(seedKey);

  const out: MediaItem[] = [];
  for (const item of candidates) {
    if (!item || item.media_type !== "track" || !item.uri) continue;
    if (seenUris.has(item.uri)) continue;
    const key = trackIdentityKey(item);
    if (key !== "::" && seenKeys.has(key)) continue;
    seenUris.add(item.uri);
    if (key !== "::") seenKeys.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}
