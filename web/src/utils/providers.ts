import type { MediaItem, Player, PlayerQueue } from "../api/types";

const IGNORED_DOMAINS = new Set(["", "library", "recommendations", "unknown"]);

/**
 * Strip instance suffix (e.g. `ytmusic--abc123` -> `ytmusic`) and reject
 * meta-namespaces like `library` or `recommendations`.
 */
export function normalizeProviderDomain(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withoutScheme = trimmed.includes("://") ? trimmed.split("://")[0] : trimmed;
  const base = withoutScheme.split("--")[0].trim().toLowerCase();
  if (!base || IGNORED_DOMAINS.has(base)) return null;
  return base;
}

export function extractDomainFromUri(uri: string | null | undefined): string | null {
  if (!uri || typeof uri !== "string" || !uri.includes("://")) return null;
  return normalizeProviderDomain(uri.split("://")[0]);
}

export interface ProviderResolveOptions {
  fallbackProvider?: string | null;
  knownPlaylists?: MediaItem[];
}

/**
 * Return deduplicated provider domains for a media item (e.g. `["ytmusic"]` or
 * `["ytmusic", "jellyfin"]`), checking `provider_mappings`, `provider`, `uri`,
 * library playlist lookup, and optional folder fallback in order.
 */
export function getMediaProviderDomains(
  item: Pick<MediaItem, "provider" | "provider_mappings" | "uri" | "item_id" | "media_type"> | null | undefined,
  options?: ProviderResolveOptions
): string[] {
  if (!item) return [];

  const domains: string[] = [];
  const push = (raw: string | null | undefined) => {
    const norm = normalizeProviderDomain(raw);
    if (norm && !domains.includes(norm)) domains.push(norm);
  };

  if (Array.isArray(item.provider_mappings) && item.provider_mappings.length > 0) {
    // Prefer available provider mappings first
    const ordered = [...item.provider_mappings].sort(
      (a, b) => Number(b.available !== false) - Number(a.available !== false)
    );
    for (const pm of ordered) {
      push(pm.provider_domain || pm.provider_instance);
    }
  }

  if (domains.length === 0) {
    push(item.provider);
  }

  if (domains.length === 0) {
    push(extractDomainFromUri(item.uri));
  }

  // Lightweight recommendation/recently-played playlist stubs often come back as
  // `provider: "library"` with empty `provider_mappings`; resolve from loaded playlists.
  if (
    domains.length === 0 &&
    item.media_type === "playlist" &&
    options?.knownPlaylists &&
    options.knownPlaylists.length > 0
  ) {
    const match = options.knownPlaylists.find(
      (pl) =>
        (item.uri && pl.uri === item.uri) ||
        (item.item_id && pl.item_id === item.item_id && pl.provider === item.provider)
    );
    if (match) {
      for (const pm of match.provider_mappings || []) {
        push(pm.provider_domain || pm.provider_instance);
      }
      if (domains.length === 0) push(match.provider);
    }
  }

  if (domains.length === 0 && options?.fallbackProvider) {
    push(options.fallbackProvider);
  }

  return domains;
}

export function getMediaProviderDomain(
  item: Pick<MediaItem, "provider" | "provider_mappings" | "uri" | "item_id" | "media_type"> | null | undefined,
  options?: ProviderResolveOptions
): string | null {
  return getMediaProviderDomains(item, options)[0] ?? null;
}

export function getActivePlaybackProviderDomains(
  player: Player | null | undefined,
  queue: PlayerQueue | null | undefined,
  knownPlaylists?: MediaItem[]
): string[] {
  const fromQueueItem = getMediaProviderDomains(queue?.current_item?.media_item, {
    knownPlaylists,
  });
  if (fromQueueItem.length > 0) return fromQueueItem;

  const fromCurrentMediaUri = extractDomainFromUri(player?.current_media?.uri);
  if (fromCurrentMediaUri) return [fromCurrentMediaUri];

  return [];
}

function decodeBase64Utf8(b64: string): string | null {
  try {
    const clean = b64.replace(/\s+/g, "");
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder("utf-8").decode(bytes);
  } catch {
    return null;
  }
}

function encodeBase64Utf8(text: string): string | null {
  try {
    const bytes = new TextEncoder().encode(text);
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  } catch {
    return null;
  }
}

function hexLuminance(hex: string): number | null {
  const clean = hex.replace(/^#/, "").trim();
  let r: number;
  let g: number;
  let b: number;
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16);
    g = parseInt(clean[1] + clean[1], 16);
    b = parseInt(clean[2] + clean[2], 16);
  } else if (clean.length === 6 || clean.length === 8) {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
  } else {
    return null;
  }
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function isDarkInkColor(raw: string): boolean {
  const c = raw.trim().toLowerCase();
  if (c === "currentcolor" || c === "black") return true;
  if (c.startsWith("#")) {
    const lum = hexLuminance(c);
    return lum !== null && lum < 0.16;
  }
  const rgbMatch = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    const lum =
      (0.2126 * Number(rgbMatch[1]) +
        0.7152 * Number(rgbMatch[2]) +
        0.0722 * Number(rgbMatch[3])) /
      255;
    return lum < 0.16;
  }
  return false;
}

const NON_COLOR_VALUES = new Set([
  "none",
  "transparent",
  "inherit",
  "initial",
  "unset",
  "evenodd",
  "nonzero",
  "round",
  "butt",
  "miter",
  "square",
]);

/**
 * Lighten strictly black / `currentColor` / implicit-unfilled SVGs (such as
 * Wikipedia, AirPlay Receiver, or ORF Radiothek) so they stay crisp on TuneMA's
 * dark Liquid Glass cards, while leaving brand-colored, gradient, or raster-embedded
 * SVGs completely untouched.
 */
export function normalizeSvgDataUriForDark(dataUri: string): string {
  const prefix = "data:image/svg+xml;base64,";
  if (!dataUri.startsWith(prefix)) return dataUri;

  const svg = decodeBase64Utf8(dataUri.slice(prefix.length));
  if (!svg || !svg.toLowerCase().includes("<svg")) return dataUri;

  const lower = svg.toLowerCase();
  if (
    lower.includes("<image") ||
    lower.includes("lineargradient") ||
    lower.includes("radialgradient")
  ) {
    return dataUri;
  }

  // Gather explicit fill / stroke / color declarations from attributes & inline styles
  const colors: string[] = [];
  const attrRe = /(?:^|[\s;{"'])(?:fill|stroke|color)\s*[:=]\s*["']?([^"';}\s)]+(?:\([^)]*\))?)/gi;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(svg)) !== null) {
    const val = m[1].trim();
    const valLower = val.toLowerCase();
    if (!val || NON_COLOR_VALUES.has(valLower) || valLower.startsWith("url(")) continue;
    colors.push(val);
  }

  // If any explicit color is already bright or chromatic, keep the brand SVG untouched
  if (colors.some((c) => !isDarkInkColor(c))) {
    return dataUri;
  }

  const LIGHT_INK = "#f5f5f7";
  let updated = svg;

  if (colors.length === 0) {
    // Implicit SVG default black fill (e.g. Wikipedia): apply light ink on the root <svg>
    updated = updated.replace(/<svg\b/i, `<svg fill="${LIGHT_INK}"`);
  } else {
    // Replace dark ink / currentColor fills and strokes with crisp light ink
    updated = updated.replace(
      /(\b(?:fill|stroke|color)\s*[:=]\s*["']?)(currentColor|black|#000000|#000\b|#[0-2][0-9a-f][0-2][0-9a-f][0-2][0-9a-f]\b|#[0-2]{3}\b|rgb\(\s*0\s*,\s*0\s*,\s*0\s*\))/gi,
      `$1${LIGHT_INK}`
    );
  }

  const reencoded = encodeBase64Utf8(updated);
  return reencoded ? `${prefix}${reencoded}` : dataUri;
}
