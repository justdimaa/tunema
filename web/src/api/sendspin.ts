import {
  SendspinPlayer,
  detectIsIOS,
  loadSendspinClientIdentity,
  type CorrectionMode,
} from "@sendspin/sendspin-js";
import { getSavedToken, maClient, maWsUrl } from "./maClient";

export interface LocalSendspinStatus {
  enabled: boolean;
  connecting: boolean;
  connected: boolean;
  isPlaying: boolean;
  clientId: string | null;
  codec: string | null;
  volume: number;
  muted: boolean;
  isIOS: boolean;
  error: string | null;
}

type StatusListener = (status: LocalSendspinStatus) => void;

function buildClientName(): string {
  const ua = navigator.userAgent;
  const browser = ua.includes("Edg/")
    ? "Edge"
    : ua.includes("Firefox/")
      ? "Firefox"
      : ua.includes("Safari/") && !ua.includes("Chrome/")
        ? "Safari"
        : "Chrome";
  const os = ua.includes("Windows")
    ? "Windows"
    : ua.includes("Mac OS")
      ? "macOS"
      : ua.includes("iPhone")
        ? "iPhone"
        : ua.includes("iPad")
          ? "iPad"
          : ua.includes("Android")
            ? "Android"
            : "Linux";
  return `TuneMA (${browser} on ${os})`;
}

function getSafeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function openAuthenticatedSendspinSocket(
  wsUrl: string,
  token: string,
  clientId: string
): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    ws.binaryType = "arraybuffer";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        ws.close();
      } catch {
        // Ignore close error
      }
      reject(new Error("Timed out connecting to browser audio stream"));
    }, 10000);

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "auth", token, client_id: clientId }));
    };

    ws.onmessage = (ev) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        const parsed = JSON.parse(String(ev.data)) as { type?: string };
        if (parsed?.type === "auth_ok") {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onerror = null;
          ws.onclose = null;
          resolve(ws);
          return;
        }
      } catch {
        // Non-JSON rejection
      }
      ws.close();
      reject(new Error("Music Assistant rejected browser audio authentication"));
    };

    ws.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error("Could not connect to Music Assistant audio stream"));
    };

    ws.onclose = (ev) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(ev.reason || `Audio stream closed (${ev.code})`));
    };
  });
}

class LocalSendspinManager {
  private player: SendspinPlayer | null = null;
  private usesAdoptedSocket = false;
  private listeners = new Set<StatusListener>();
  private status: LocalSendspinStatus = {
    enabled: false,
    connecting: false,
    connected: false,
    isPlaying: false,
    clientId: null,
    codec: null,
    volume: 80,
    muted: false,
    isIOS: detectIsIOS(),
    error: null,
  };

  subscribe(listener: StatusListener): () => void {
    this.listeners.add(listener);
    listener(this.status);
    return () => this.listeners.delete(listener);
  }

  getStatus(): LocalSendspinStatus {
    return this.status;
  }

  private update(patch: Partial<LocalSendspinStatus>): void {
    this.status = { ...this.status, ...patch };
    for (const l of this.listeners) l(this.status);
  }

  /**
   * Must be called synchronously from a user click/tap handler so audio unlock
   * satisfies browser autoplay policies before any await.
   */
  enableFromUserGesture(): Promise<string | null> {
    const storage = getSafeStorage();
    const identity = loadSendspinClientIdentity(storage);
    const useServerProxyAuth = Boolean(maClient.bootstrap?.hasServerToken);

    const commonConfig = {
      clientName: buildClientName(),
      productName: "Web Player",
      manufacturer: "TuneMA",
      softwareVersion: maClient.bootstrap?.version || "0.1.2",
      codecs: ["opus", "flac"] as Array<"opus" | "flac" | "pcm">,
      requiredLeadTimeMs: 250,
      minBufferMs: 500,
      correctionMode: "quality-local" as CorrectionMode,
      storage,
      unpairedAccess: true,
      onStateChange: (st: { isPlaying: boolean; volume: number; muted: boolean }) => {
        this.update({
          connected: this.player?.isConnected ?? false,
          isPlaying: st.isPlaying,
          volume: st.volume,
          muted: st.muted,
          codec: this.player?.currentFormat?.codec ?? this.status.codec,
          clientId: this.player?.clientId ?? this.status.clientId,
        });
      },
    };

    if (useServerProxyAuth) {
      if (this.player && this.usesAdoptedSocket) {
        this.player.destroy("user_request");
        this.player = null;
      }
      if (!this.player) {
        const wsUrl = new URL(maWsUrl("sendspin"));
        wsUrl.searchParams.set("client_id", identity.clientId);
        this.player = new SendspinPlayer({
          ...commonConfig,
          url: wsUrl.toString(),
          reconnect: {
            baseDelayMs: 1000,
            maxDelayMs: 30000,
          },
        });
        this.usesAdoptedSocket = false;
      }

      const p = this.player;
      // Call unlock() synchronously before awaiting anything.
      const unlockPromise = p.unlock();

      return (async () => {
        try {
          this.update({
            enabled: true,
            connecting: true,
            error: null,
            clientId: p.clientId,
          });
          await unlockPromise;
          await p.connect();
          if (p.pairingToken) {
            void maClient
              .send("sendspin/pair_web_player", { pairing_token: p.pairingToken })
              .catch(() => {});
          }
          this.update({
            connecting: false,
            connected: p.isConnected,
            clientId: p.clientId,
            codec: p.currentFormat?.codec ?? null,
            volume: p.volume,
            muted: p.muted,
          });
          return p.clientId;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          this.update({
            enabled: false,
            connecting: false,
            connected: false,
            error: message,
          });
          return null;
        }
      })();
    }

    // Per-browser auth mode (no HA server token configured, or standalone dev mode):
    // Prime AudioContext synchronously during user gesture, then authenticate /sendspin WS.
    let primeCtx: AudioContext | null = null;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        primeCtx = new Ctx();
        void primeCtx.resume();
      }
    } catch {
      // Best-effort gesture priming
    }

    return (async () => {
      try {
        this.update({
          enabled: true,
          connecting: true,
          error: null,
          clientId: identity.clientId,
        });
        const token = getSavedToken() || "";
        const ws = await openAuthenticatedSendspinSocket(
          maWsUrl("sendspin"),
          token,
          identity.clientId
        );
        if (this.player) {
          this.player.destroy("user_request");
        }
        const p = new SendspinPlayer({
          ...commonConfig,
          webSocket: ws,
        });
        this.player = p;
        this.usesAdoptedSocket = true;
        await p.unlock();
        await p.connect();
        if (p.pairingToken) {
          void maClient
            .send("sendspin/pair_web_player", { pairing_token: p.pairingToken })
            .catch(() => {});
        }
        this.update({
          connecting: false,
          connected: p.isConnected,
          clientId: p.clientId,
          codec: p.currentFormat?.codec ?? null,
          volume: p.volume,
          muted: p.muted,
        });
        return p.clientId;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.update({
          enabled: false,
          connecting: false,
          connected: false,
          error: message,
        });
        return null;
      } finally {
        if (primeCtx) {
          void primeCtx.close().catch(() => {});
        }
      }
    })();
  }

  setCorrectionMode(mode: CorrectionMode): void {
    this.player?.setCorrectionMode(mode);
  }

  setVolume(volume: number): void {
    if (!this.player) return;
    this.player.setVolume(Math.max(0, Math.min(100, Math.round(volume))));
    this.update({ volume: this.player.volume });
  }

  setMuted(muted: boolean): void {
    if (!this.player) return;
    this.player.setMuted(muted);
    this.update({ muted: this.player.muted });
  }

  disable(): void {
    if (this.player) {
      if (this.usesAdoptedSocket) {
        this.player.destroy("user_request");
        this.player = null;
        this.usesAdoptedSocket = false;
      } else {
        this.player.disconnect("user_request");
      }
    }
    this.update({
      enabled: false,
      connecting: false,
      connected: false,
      isPlaying: false,
      error: null,
    });
  }
}

export const localSendspin = new LocalSendspinManager();
