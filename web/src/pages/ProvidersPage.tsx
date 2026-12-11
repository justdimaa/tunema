import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Disc3,
  KeyRound,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Speaker,
  Sparkles,
  Trash2,
} from "lucide-react";
import { maClient } from "../api/maClient";
import type { ProviderManifest, ProviderType } from "../api/types";
import { useStore } from "../store/useStore";
import { ConfigFlowModal, type FlowMode } from "../components/ConfigFlowModal";

type CategoryTab = "music" | "player" | "metadata" | "plugin";

function providerHint(domain: string, stage: string | undefined, available: boolean): string | null {
  if (domain === "ytmusic") {
    return available
      ? "Synced with YouTube Music. If playback ever stops with 401/cookie expiry, click Reconnect to paste a fresh session cookie."
      : "YouTube Music looks disconnected — click Reconnect to refresh your browser session cookie or verify your PO Token server.";
  }
  if (domain === "alexa") {
    return "TuneMA automatically uses commit-on-release volume control and hides unsupported Alexa transport controls so Echo speakers never lag or drop commands.";
  }
  if (domain === "jellyfin" && stage === "unmaintained") {
    return "Upstream Music Assistant marks the Jellyfin provider unmaintained (Artists, Albums & Search work; flat Songs stay empty). For full flat-track sync, you can also add Filesystem/SMB or OpenSubsonic below.";
  }
  return null;
}

export const ProvidersPage: React.FC = () => {
  const providers = useStore((s) => s.providers);
  const providerConfigs = useStore((s) => s.providerConfigs);
  const manifests = useStore((s) => s.manifests);
  const refreshProviders = useStore((s) => s.refreshProviders);
  const refreshCoreState = useStore((s) => s.refreshCoreState);
  const toast = useStore((s) => s.toast);

  const [category, setCategory] = useState<CategoryTab>("music");
  const [galleryQuery, setGalleryQuery] = useState("");
  const [flowMode, setFlowMode] = useState<FlowMode | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const availabilityByInstance = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const p of providers) map.set(p.instance_id, p.available);
    return map;
  }, [providers]);

  const configuredInCategory = useMemo(() => {
    const list: Array<{
      instanceId: string;
      domain: string;
      name: string;
      type: ProviderType;
      enabled: boolean;
      available: boolean;
      lastError: string | null;
      manifest?: ProviderManifest;
    }> = [];

    if (providerConfigs.length > 0) {
      for (const cfg of providerConfigs) {
        if (cfg.type !== category) continue;
        const manifest = manifests[cfg.domain];
        if (manifest?.builtin) continue;
        const err =
          typeof cfg.last_error === "string"
            ? cfg.last_error
            : cfg.last_error?.message || null;
        list.push({
          instanceId: cfg.instance_id,
          domain: cfg.domain,
          name: cfg.name || cfg.default_name || manifest?.name || cfg.domain,
          type: cfg.type,
          enabled: cfg.enabled,
          available: availabilityByInstance.get(cfg.instance_id) ?? false,
          lastError: err,
          manifest,
        });
      }
    } else {
      for (const p of providers) {
        if (p.type !== category) continue;
        const manifest = manifests[p.domain];
        if (manifest?.builtin) continue;
        list.push({
          instanceId: p.instance_id,
          domain: p.domain,
          name: p.name || manifest?.name || p.domain,
          type: p.type,
          enabled: true,
          available: p.available,
          lastError: null,
          manifest,
        });
      }
    }
    return list;
  }, [providerConfigs, providers, manifests, category, availabilityByInstance]);

  const configuredDomains = useMemo(
    () => new Set(configuredInCategory.map((c) => c.domain)),
    [configuredInCategory]
  );

  const availableManifests = useMemo(() => {
    const q = galleryQuery.trim().toLowerCase();
    return Object.values(manifests)
      .filter((m) => m.type === category && !m.builtin)
      .filter((m) => m.multi_instance || !configuredDomains.has(m.domain))
      .filter(
        (m) =>
          !q ||
          m.name.toLowerCase().includes(q) ||
          m.domain.toLowerCase().includes(q) ||
          (m.description || "").toLowerCase().includes(q)
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [manifests, category, configuredDomains, galleryQuery]);

  const handleSync = async (instanceId: string, name: string) => {
    setBusyId(instanceId);
    try {
      await maClient.send("music/sync", { providers: [instanceId] });
      toast(`Syncing ${name}…`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Sync failed", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleReload = async (instanceId: string, name: string) => {
    setBusyId(instanceId);
    try {
      await maClient.send("config/providers/reload", { instance_id: instanceId });
      await refreshProviders();
      await refreshCoreState();
      toast(`Reloaded ${name}`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Reload failed", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (instanceId: string, name: string) => {
    if (!window.confirm(`Remove "${name}" from Music Assistant?`)) return;
    setBusyId(instanceId);
    try {
      await maClient.send("config/providers/remove", { instance_id: instanceId });
      await refreshProviders();
      await refreshCoreState();
      toast(`Removed ${name}`, "info");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not remove provider", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1280px] space-y-8 px-4 pb-12 pt-5 sm:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Providers &amp; Sources
        </h1>
        <p className="mt-1 text-sm text-neutral-400">
          Connect streaming services, local libraries, smart speakers, and lyrics directly through
          Music Assistant&apos;s native setup flows.
        </p>
      </div>

      {/* Category tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/[0.08] pb-3">
        {(
          [
            { id: "music", label: "Music Sources", icon: Disc3 },
            { id: "player", label: "Speakers & Players", icon: Speaker },
            { id: "metadata", label: "Metadata & Lyrics", icon: Sparkles },
            { id: "plugin", label: "Plugins", icon: Layers },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setCategory(id)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              category === id
                ? "bg-white text-black"
                : "bg-white/[0.06] text-neutral-300 hover:bg-white/12 hover:text-white"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Configured instances */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-400">
          Active in your setup ({configuredInCategory.length})
        </h2>

        {configuredInCategory.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/12 bg-white/[0.02] p-6 text-center text-sm text-neutral-400">
            No {category} providers configured yet. Pick one below to add it.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {configuredInCategory.map((item) => {
              const hint = providerHint(item.domain, item.manifest?.stage, item.available);
              const busy = busyId === item.instanceId;
              return (
                <div
                  key={item.instanceId}
                  className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#121212] p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-base font-semibold text-white">
                            {item.name}
                          </h3>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              item.available
                                ? "bg-emerald-500/15 text-emerald-300"
                                : "bg-amber-500/15 text-amber-300"
                            }`}
                          >
                            {item.available ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : (
                              <AlertTriangle className="h-3 w-3" />
                            )}
                            {item.available ? "Connected" : "Needs attention"}
                          </span>
                          {item.manifest?.stage && item.manifest.stage !== "stable" && (
                            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] uppercase text-neutral-400">
                              {item.manifest.stage}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-neutral-400">
                          {item.manifest?.description || item.domain}
                        </p>
                      </div>
                    </div>

                    {item.lastError && (
                      <div className="mt-3 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                        {item.lastError}
                      </div>
                    )}

                    {hint && (
                      <div className="mt-3 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[11px] leading-relaxed text-neutral-300">
                        {hint}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-3">
                    {category === "music" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSync(item.instanceId, item.name)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20 disabled:opacity-40"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
                        Sync
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setFlowMode({
                          kind: "edit",
                          instanceId: item.instanceId,
                          domain: item.domain,
                          name: item.name,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                    >
                      <Settings className="h-3.5 w-3.5" /> Configure
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setFlowMode({
                          kind: "reconfigure",
                          instanceId: item.instanceId,
                          domain: item.domain,
                          name: item.name,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                    >
                      <KeyRound className="h-3.5 w-3.5" /> Reconnect
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReload(item.instanceId, item.name)}
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-neutral-400 hover:bg-white/10 hover:text-white"
                    >
                      Reload
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRemove(item.instanceId, item.name)}
                      className="ml-auto flex h-8 w-8 items-center justify-center rounded-full text-neutral-500 hover:bg-red-500/15 hover:text-red-400"
                      title="Remove provider"
                      aria-label={`Remove ${item.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Add new provider gallery */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-400">
            Add provider ({availableManifests.length})
          </h2>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={galleryQuery}
              onChange={(e) => setGalleryQuery(e.target.value)}
              placeholder="Search Spotify, YT Music, Sonos, SMB…"
              className="w-full rounded-full border border-white/12 bg-white/[0.06] py-1.5 pl-9 pr-3 text-xs text-white placeholder-neutral-400 outline-none focus:border-white/35"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {availableManifests.map((m) => (
            <button
              key={m.domain}
              type="button"
              onClick={() => setFlowMode({ kind: "setup", domain: m.domain, name: m.name })}
              className="group flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-left transition hover:border-white/25 hover:bg-white/[0.07]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-white">{m.name}</span>
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition group-hover:bg-white group-hover:text-black">
                    <Plus className="h-4 w-4" />
                  </span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-neutral-400">
                  {m.description || m.domain}
                </p>
              </div>
              {m.stage && m.stage !== "stable" && (
                <div className="mt-3">
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] uppercase text-neutral-400">
                    {m.stage}
                  </span>
                </div>
              )}
            </button>
          ))}
        </div>
      </section>

      <ConfigFlowModal mode={flowMode} onClose={() => setFlowMode(null)} />
    </div>
  );
};
