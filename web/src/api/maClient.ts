import type {
  AuthProviderInfo,
  BootstrapConfig,
  MassEvent,
  MediaItem,
  MediaItemImage,
  ServerInfo,
} from "./types";

const TOKEN_STORAGE_KEY = "tunema:ma_token_v1";

type EventHandler = (ev: MassEvent) => void;
type ConnectionHandler = (state: ConnectionState) => void;

export type ConnectionState =
  | "disconnected"
  | "connecting"
  | "authenticating"
  | "needs_auth"
  | "ready"
  | "error";

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Resolve any MA proxy path relative to the current page base so the app works
 * identically under /api/tunema/app/, HA Ingress, Vite dev server, or custom subpaths.
 */
export function maPath(subpath: string): string {
  const clean = subpath.replace(/^\/+/, "");
  return new URL(`./ma/${clean}`, window.location.href).toString();
}

export function maWsUrl(endpoint: "ws" | "sendspin"): string {
  const httpUrl = new URL(`./ma/${endpoint}`, window.location.href);
  httpUrl.protocol = httpUrl.protocol === "https:" ? "wss:" : "ws:";
  return httpUrl.toString();
}

const VALID_IMAGE_SIZES = [80, 160, 256, 512, 1024] as const;

export function snapImageSize(requested: number): number {
  if (!Number.isFinite(requested) || requested <= 0) return 0;
  for (const bucket of VALID_IMAGE_SIZES) {
    if (requested <= bucket) return bucket;
  }
  return 1024;
}

/**
 * Normalize any MA image reference (MediaItemImage or current_media.image_url)
 * to a same-origin `./ma/imageproxy/...` URL so HTTPS pages never hit Mixed Content
 * and internal LAN/Jellyfin credentials never leak to the browser.
 */
export function resolveImageUrl(
  source: MediaItemImage | MediaItem | string | null | undefined,
  size = 256
): string | null {
  if (!source) return null;
  const safeSize = snapImageSize(size);

  if (typeof source === "string") {
    const trimmed = source.trim();
    if (!trimmed) return null;
    // Rewrite absolute MA imageproxy URLs (e.g. http://<lan-ip>:8095/imageproxy/...) to same-origin
    const idx = trimmed.indexOf("/imageproxy");
    if (idx !== -1) {
      const suffix = trimmed.slice(idx + 1); // "imageproxy/..."
      const u = new URL(maPath(suffix));
      const existing = Number(u.searchParams.get("size"));
      u.searchParams.set("size", String(existing > 0 ? snapImageSize(existing) : safeSize));
      return u.toString();
    }
    if (trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return trimmed;
    if (trimmed.startsWith("https://")) return trimmed;
    return null;
  }

  // MediaItem wrapper
  if ("media_type" in source) {
    const direct = source.image || source.metadata?.images?.[0] || null;
    return resolveImageUrl(direct, safeSize);
  }

  // MediaItemImage
  if (source.proxy_id) {
    return maPath(`imageproxy/${encodeURIComponent(source.proxy_id)}?size=${safeSize}&fmt=jpg`);
  }
  if (source.path) {
    if (source.remotely_accessible && source.path.startsWith("https://")) {
      return source.path;
    }
    return maPath(
      `imageproxy?path=${encodeURIComponent(source.path)}&provider=${encodeURIComponent(
        source.provider || "builtin"
      )}&size=${safeSize}`
    );
  }
  return null;
}

export function getSavedToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export class MAClient {
  private ws: WebSocket | null = null;
  private msgCounter = 1;
  private pending = new Map<string, PendingRequest>();
  private eventHandlers = new Set<EventHandler>();
  private stateHandlers = new Set<ConnectionHandler>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private disposed = false;

  public state: ConnectionState = "disconnected";
  public serverInfo: ServerInfo | null = null;
  public bootstrap: BootstrapConfig | null = null;
  public authProviders: AuthProviderInfo[] = [];
  public lastError: string | null = null;

  private setState(next: ConnectionState, err: string | null = null): void {
    this.state = next;
    this.lastError = err;
    for (const h of this.stateHandlers) h(next);
  }

  onEvent(handler: EventHandler): () => void {
    this.eventHandlers.add(handler);
    return () => this.eventHandlers.delete(handler);
  }

  onStateChange(handler: ConnectionHandler): () => void {
    this.stateHandlers.add(handler);
    return () => this.stateHandlers.delete(handler);
  }

  async fetchBootstrap(): Promise<BootstrapConfig> {
    if (this.bootstrap) return this.bootstrap;
    try {
      const url = new URL("../bootstrap-config", window.location.href).toString();
      const res = await fetch(url, { credentials: "same-origin" });
      if (res.ok) {
        const data = (await res.json()) as BootstrapConfig;
        this.bootstrap = data;
        return data;
      }
    } catch {
      // Standalone / Vite dev mode has no HA bootstrap endpoint
    }
    this.bootstrap = {
      version: "0.1.0",
      sidebarTitle: "Music",
      hasServerToken: false,
      serverTokenSentinel: null,
    };
    return this.bootstrap;
  }

  async connect(): Promise<void> {
    if (this.disposed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    await this.fetchBootstrap();
    this.setState("connecting");

    const wsUrl = maWsUrl("ws");
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        this.handleMessage(msg);
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onerror = () => {
      // Close event handles reconnect
    };

    ws.onclose = () => {
      this.ws = null;
      this.rejectAllPending(new Error("WebSocket disconnected"));
      if (this.disposed) return;
      if (this.state !== "needs_auth") {
        this.setState("disconnected");
      }
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer) return;
    const delay = Math.min(8000, 600 * Math.pow(1.6, this.reconnectAttempt));
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delay);
  }

  private handleMessage(msg: Record<string, unknown>): void {
    // 1. Initial ServerInfoMessage sent immediately upon WS connect
    if ("server_version" in msg && "schema_version" in msg && !("message_id" in msg)) {
      this.serverInfo = msg as unknown as ServerInfo;
      this.reconnectAttempt = 0;
      void this.authenticateSession();
      return;
    }

    // 2. Command response
    if (typeof msg.message_id === "string") {
      const pending = this.pending.get(msg.message_id);
      if (pending) {
        clearTimeout(pending.timer);
        this.pending.delete(msg.message_id);
        if (msg.error_code !== undefined || msg.details !== undefined) {
          const detail = String(msg.details || msg.error_code || "Command failed");
          pending.reject(new Error(detail));
        } else {
          pending.resolve(msg.result);
        }
      }
      return;
    }

    // 3. Server-pushed event
    if (typeof msg.event === "string") {
      const massEv: MassEvent = {
        event: msg.event,
        object_id: (msg.object_id as string | null) ?? null,
        data: msg.data,
      };
      for (const h of this.eventHandlers) h(massEv);
    }
  }

  private async authenticateSession(): Promise<void> {
    this.setState("authenticating");
    const saved = getSavedToken();
    const serverSentinel = this.bootstrap?.hasServerToken
      ? this.bootstrap.serverTokenSentinel
      : null;

    const candidates = [saved, serverSentinel].filter((t): t is string => Boolean(t));

    for (const token of candidates) {
      try {
        await this.rawSend("auth", { token });
        this.setState("ready");
        return;
      } catch {
        if (token === saved) {
          saveToken(null);
        }
      }
    }

    // Check if server allows unauthenticated commands (older/open servers)
    try {
      await this.rawSend("players/all", {});
      this.setState("ready");
      return;
    } catch {
      // Auth required — fetch login providers for UI
    }

    try {
      const providers = (await this.rawSend("auth/providers", {})) as AuthProviderInfo[];
      if (Array.isArray(providers)) {
        this.authProviders = providers;
      }
    } catch {
      this.authProviders = [{ provider_id: "builtin", provider_type: "builtin", requires_redirect: false }];
    }
    this.setState("needs_auth");
  }

  async loginWithCredentials(username: string, password: string): Promise<void> {
    const deviceName = `TuneMA (${navigator.platform || "Web"})`;
    const res = (await this.rawSend("auth/login", {
      username,
      password,
      provider_id: "builtin",
      device_name: deviceName,
    })) as { access_token?: string; token?: string; success?: boolean; error?: string };

    if (res?.error) {
      throw new Error(res.error);
    }
    const token = res?.access_token || res?.token;
    if (!token) {
      throw new Error("Login succeeded without returning an access token");
    }
    saveToken(token);
    await this.rawSend("auth", { token });
    this.setState("ready");
  }

  async loginWithToken(token: string): Promise<void> {
    const trimmed = token.trim();
    if (!trimmed) throw new Error("Token is required");
    await this.rawSend("auth", { token: trimmed });
    saveToken(trimmed);
    this.setState("ready");
  }

  logout(): void {
    saveToken(null);
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.setState("needs_auth");
    void this.connect();
  }

  private rawSend<T = unknown>(command: string, args: Record<string, unknown> = {}, timeoutMs = 25000): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error("Not connected to Music Assistant"));
        return;
      }
      const message_id = String(this.msgCounter++);
      const timer = setTimeout(() => {
        this.pending.delete(message_id);
        reject(new Error(`Command timed out: ${command}`));
      }, timeoutMs);
      this.pending.set(message_id, {
        resolve: resolve as (v: unknown) => void,
        reject,
        timer,
      });
      this.ws.send(JSON.stringify({ message_id, command, args }));
    });
  }

  async send<T = unknown>(command: string, args: Record<string, unknown> = {}, timeoutMs = 25000): Promise<T> {
    return this.rawSend<T>(command, args, timeoutMs);
  }

  private rejectAllPending(err: Error): void {
    for (const req of this.pending.values()) {
      clearTimeout(req.timer);
      req.reject(err);
    }
    this.pending.clear();
  }

  dispose(): void {
    this.disposed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.rejectAllPending(new Error("Client disposed"));
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

export const maClient = new MAClient();
