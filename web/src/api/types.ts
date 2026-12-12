export type MediaType =
  | "artist"
  | "album"
  | "track"
  | "playlist"
  | "radio"
  | "audiobook"
  | "podcast"
  | "podcast_episode"
  | "folder"
  | "genre"
  | "unknown";

export type PlaybackState = "idle" | "paused" | "playing" | "unknown";
export type RepeatMode = "off" | "one" | "all" | "unknown";
export type QueueOption = "play" | "replace" | "next" | "replace_next" | "add";
export type ProviderType =
  | "music"
  | "player"
  | "metadata"
  | "plugin"
  | "core"
  | "audio_analysis"
  | "unknown";
export type ProviderStage =
  | "alpha"
  | "beta"
  | "stable"
  | "experimental"
  | "unmaintained"
  | "deprecated";

export interface MediaItemImage {
  type: string;
  path: string;
  provider: string;
  remotely_accessible?: boolean;
  proxy_id?: string | null;
}

export interface MediaItemPalette {
  background_dark?: [number, number, number];
  background_light?: [number, number, number];
  primary?: [number, number, number];
  accent?: [number, number, number];
  on_dark?: [number, number, number];
  on_light?: [number, number, number];
}

export interface ProviderMapping {
  item_id: string;
  provider_domain: string;
  provider_instance: string;
  available: boolean;
  in_library?: boolean | null;
  url?: string | null;
  audio_format?: {
    content_type?: string;
    sample_rate?: number;
    bit_depth?: number;
    channels?: number;
    bit_rate?: number;
  };
}

export interface MediaItemMetadata {
  description?: string | null;
  images?: MediaItemImage[] | null;
  genres?: string[] | null;
  lyrics?: string | null;
  lrc_lyrics?: string | null;
  explicit?: boolean | null;
  popularity?: number | null;
}

export interface ItemMapping {
  item_id: string;
  provider: string;
  name: string;
  version?: string;
  uri: string;
  media_type: MediaType;
  available?: boolean;
  image?: MediaItemImage | null;
}

export interface MediaItem {
  item_id: string;
  provider: string;
  name: string;
  version?: string;
  sort_name?: string | null;
  uri: string;
  media_type: MediaType;
  is_playable?: boolean;
  favorite?: boolean;
  available?: boolean;
  duration?: number;
  year?: number | null;
  track_number?: number;
  disc_number?: number;
  artists?: ItemMapping[];
  album?: ItemMapping | null;
  owner?: string | null;
  is_editable?: boolean;
  is_dynamic?: boolean;
  position?: number;
  image?: MediaItemImage | null;
  metadata?: MediaItemMetadata;
  provider_mappings?: ProviderMapping[];
  path?: string;
  items?: MediaItem[];
}

export interface RecommendationFolder {
  item_id: string;
  provider: string;
  name: string;
  uri?: string | null;
  icon?: string | null;
  subtitle?: string | null;
  supports_provider_filter?: boolean;
  items: MediaItem[];
}

export interface SearchResults {
  artists: MediaItem[];
  albums: MediaItem[];
  tracks: MediaItem[];
  playlists: MediaItem[];
  radio: MediaItem[];
  podcasts?: MediaItem[];
  audiobooks?: MediaItem[];
}

export interface PlayerMedia {
  uri: string;
  media_type?: MediaType;
  title?: string | null;
  artist?: string | null;
  album?: string | null;
  image_url?: string | null;
  palette?: MediaItemPalette | null;
  duration?: number | null;
  elapsed_time?: number | null;
  elapsed_time_last_updated?: number | null;
  queue_item_id?: string | null;
}

export interface PlayerSource {
  id: string;
  name: string;
  passive?: boolean;
  can_play_pause?: boolean;
  can_seek?: boolean;
  can_next_previous?: boolean;
  can_shuffle?: boolean;
  can_repeat?: boolean;
}

export interface Player {
  player_id: string;
  provider: string;
  type: string;
  name: string;
  display_name?: string;
  available: boolean;
  enabled: boolean;
  powered: boolean | null;
  playback_state: PlaybackState;
  state?: PlaybackState;
  supported_features: string[];
  volume_level: number | null;
  volume_muted: boolean | null;
  volume_control?: string;
  mute_control?: string;
  elapsed_time: number | null;
  elapsed_time_last_updated: number | null;
  group_members: string[];
  can_group_with: string[];
  synced_to: string | null;
  active_group: string | null;
  active_source: string | null;
  source_list?: PlayerSource[];
  current_media: PlayerMedia | null;
  hide_in_ui?: boolean;
  hide_player_in_ui?: string[];
  private?: boolean;
  icon?: string;
  device_info?: {
    model?: string;
    manufacturer?: string;
  };
}

export interface QueueItem {
  queue_id: string;
  queue_item_id: string;
  name: string;
  duration: number | null;
  sort_index: number;
  media_item?: MediaItem | null;
  image?: MediaItemImage | null;
  available?: boolean;
}

export interface PlayerQueue {
  queue_id: string;
  active: boolean;
  display_name: string;
  available: boolean;
  items: number;
  shuffle_enabled: boolean;
  repeat_mode: RepeatMode;
  crossfade_enabled?: boolean;
  autoplay_enabled?: boolean;
  dont_stop_the_music_enabled?: boolean;
  current_index: number | null;
  elapsed_time: number;
  elapsed_time_last_updated: number;
  state: PlaybackState;
  current_item: QueueItem | null;
  next_item: QueueItem | null;
}

export interface ProviderInstance {
  instance_id: string;
  domain: string;
  type: ProviderType;
  name: string;
  available: boolean;
  is_streaming_provider?: boolean;
  supported_features?: string[];
}

export interface ProviderManifest {
  type: ProviderType;
  domain: string;
  name: string;
  description: string;
  stage?: ProviderStage;
  documentation?: string | null;
  multi_instance?: boolean;
  builtin?: boolean;
  allow_disable?: boolean;
  depends_on?: string | null;
  has_setup_flow?: boolean;
  icon?: string | null;
  icon_images?: string[];
}

export interface ProviderConfig {
  instance_id: string;
  domain: string;
  type: ProviderType;
  enabled: boolean;
  name?: string | null;
  default_name?: string | null;
  last_error?: { message?: string } | string | null;
  values: Record<string, ConfigEntry>;
}

export type ConfigEntryType =
  | "boolean"
  | "string"
  | "secure_string"
  | "integer"
  | "float"
  | "label"
  | "splitted_string"
  | "divider"
  | "action"
  | "icon"
  | "alert"
  | "image"
  | "url"
  | "pairing_code"
  | "unknown";

export interface ConfigValueOption {
  title: string;
  value: string | number | boolean;
}

export interface ConfigEntry {
  key: string;
  type: ConfigEntryType;
  label?: string | null;
  description?: string | null;
  help_link?: string | null;
  default_value?: unknown;
  value?: unknown;
  required?: boolean;
  options?: ConfigValueOption[];
  range?: [number, number] | null;
  multi_value?: boolean;
  depends_on?: string | null;
  depends_on_value?: unknown;
  depends_on_value_not?: unknown;
  hidden?: boolean;
  read_only?: boolean;
  category?: string;
  category_label?: string | null;
  action?: string | null;
  action_label?: string | null;
  advanced?: boolean;
}

export type FlowStepType =
  | "form"
  | "external"
  | "progress"
  | "finish"
  | "abort"
  | "unknown";

export interface SetupFlowStep {
  flow_id: string;
  step_id: string;
  type: FlowStepType;
  title?: string | null;
  description?: string | null;
  entries?: ConfigEntry[];
  errors?: Record<string, string>;
  last_step?: boolean | null;
  url?: string | null;
  progress_text?: string | null;
  progress?: number | null;
  image?: string | null;
  expires_at?: number | null;
  result?: Record<string, string> | null;
  reason?: string | null;
}

export interface ServerInfo {
  server_id: string;
  server_version: string;
  schema_version: number;
  min_supported_schema_version?: number;
  base_url?: string;
  onboard_done?: boolean;
  name?: string;
}

export interface AuthProviderInfo {
  provider_id: string;
  provider_type: string;
  requires_redirect: boolean;
}

export interface MassEvent {
  event: string;
  object_id?: string | null;
  data?: unknown;
}

export interface BootstrapConfig {
  version: string;
  sidebarTitle: string;
  hasServerToken: boolean;
  serverTokenSentinel: string | null;
}

export type SidebarSortMode = "recent" | "added" | "name";

export interface PinnedRef {
  key: string;
  mediaType: "playlist" | "album" | "artist" | "radio";
  uri: string;
}

export interface SidebarPreferences {
  pinned: PinnedRef[];
  hidden: string[];
  sort: SidebarSortMode;
  showBuiltInMixes: boolean;
  favoritesOnly: boolean;
}
