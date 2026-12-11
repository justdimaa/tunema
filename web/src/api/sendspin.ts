import { SendspinPlayer, detectIsIOS } from "@sendspin/sendspin-js";
import { maClient, maWsUrl } from "./maClient";

export interface LocalSendspinStatus {
  enabled: boolean;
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

class LocalSendspinManager {
  private player: SendspinPlayer | null = null;
  private listeners = new Set<StatusListener>();
  private status: LocalSendspinStatus = {
    enabled: false,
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
   * Must be called synchronously from a user click/tap handler so `unlock()`
   * satisfies browser autoplay policies before any await.
   */
  enableFromUserGesture(): Promise<string | null> {
    if (!this.player) {
      this.player = new SendspinPlayer({
        url: maWsUrl("sendspin"),
        clientName: buildClientName(),
        productName: "TuneMA Web Player",
        manufacturer: "TuneMA",
        softwareVersion: "0.1.0",
        unpairedAccess: true,
        onStateChange: (st) => {
          this.update({
            connected: this.player?.isConnected ?? false,
            isPlaying: st.isPlaying,
            volume: st.volume,
            muted: st.muted,
            codec: this.player?.currentFormat?.codec ?? this.status.codec,
            clientId: this.player?.clientId ?? this.status.clientId,
          });
        },
      });
    }

    const p = this.player;
    // Call unlock() synchronously before awaiting anything.
    const unlockPromise = p.unlock();

    return (async () => {
      try {
        this.update({ enabled: true, error: null, clientId: p.clientId });
        await unlockPromise;
        await p.connect();
        this.update({
          connected: p.isConnected,
          clientId: p.clientId,
          codec: p.currentFormat?.codec ?? null,
          volume: p.volume,
          muted: p.muted,
        });

        // Pair automatically with Music Assistant if supported by server
        if (p.pairingToken) {
          try {
            p.openPairingWindow();
            await maClient.send("sendspin/pair_web_player", {
              pairing_token: p.pairingToken,
            });
          } catch {
            // Unpaired playback still works via unpairedAccess: true
          }
        }
        return p.clientId;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.update({ enabled: false, connected: false, error: message });
        return null;
      }
    })();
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
      this.player.disconnect("user_request");
    }
    this.update({ enabled: false, connected: false, isPlaying: false });
  }
}

export const localSendspin = new LocalSendspinManager();
