import React, { useMemo, useState } from "react";
import {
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
  X,
} from "lucide-react";
import { maClient } from "../api/maClient";
import type { ProviderManifest, ProviderType } from "../api/types";
import { useStore } from "../store/useStore";
import { ConfigFlowModal, type FlowMode } from "../components/ConfigFlowModal";

type CategoryTab = "music" | "player" | "metadata" | "plugin";

const CATEGORY_META: Record<
  CategoryTab,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  music: { label: "Music Sources", icon: Disc3 },
  player: { label: "Speakers & Players", icon: Speaker },
  metadata: { label: "Metadata & Lyrics", icon: Sparkles },
  plugin: { label: "Plugins", icon: Layers },
};

function providerHint(domain: string, stage: string | undefined, available: boolean): string | null {
  if (domain === "ytmusic" && !available) {
    return "YouTube Music looks disconnected. Click Reconnect to refresh your session cookie or check your PO Token server.";
  }
  if (domain === "jellyfin" && stage === "unmaintained") {
    return "Music Assistant's Jellyfin connector is unmaintained upstream (Artists, Albums & Search work; flat Songs stay empty). For full track sync, add Filesystem/SMB or OpenSubsonic below.";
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

  const ActiveCategoryIcon = CATEGORY_META[category].icon;

  return (
    <div className="px-page-safe pt-top-bar pb-mobile-dock min-h-full">
      <div className="w-full max-w-[1920px] space-y-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">Providers</h1>
          <p className="mt-1.5 text-sm text-white/55">
            Connect streaming services, local libraries, speakers, and lyrics providers.
          </p>
        </div>

        {/* Category pills */}
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-0.5">
          {(["music", "player", "metadata", "plugin"] as const).map((id) => {
            const { label, icon: Icon } = CATEGORY_META[id];
            const active = category === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setCategory(id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-white text-black shadow-md"
                    : "liquid-glass-chip text-white/80 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            );
          })}
        </div>

        {/* Configured instances */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold tracking-tight text-white">Configured</h2>

          {configuredInCategory.length === 0 ? (
            <div className="liquid-glass-card rounded-[22px] border-dashed p-7 text-center text-sm text-white/60">
              No {category} providers configured yet. Pick one below to add it.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {configuredInCategory.map((item) => {
                const hint = providerHint(item.domain, item.manifest?.stage, item.available);
                const busy = busyId === item.instanceId;
                const healthy = item.available && !item.lastError;
                return (
                  <div
                    key={item.instanceId}
                    className="liquid-glass-card relative flex flex-col justify-between overflow-hidden rounded-[22px] p-5"
                  >
                    {/* Subtle status ambient wash */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        backgroundImage: healthy
                          ? "radial-gradient(ellipse 85% 70% at 12% 0%, rgba(16, 185, 129, 0.14) 0%, transparent 68%)"
                          : "radial-gradient(ellipse 85% 70% at 12% 0%, rgba(245, 158, 11, 0.16) 0%, transparent 68%)",
                      }}
                    />

                    <div className="relative z-10">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3.5">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border border-white/12 bg-white/[0.08] text-white/85 shadow-sm">
                            <ActiveCategoryIcon className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="truncate text-base font-semibold leading-snug text-white">
                              {item.name}
                            </h3>
                            <div
                              className={`mt-0.5 inline-flex items-center gap-1.5 text-[13px] font-medium ${
                                healthy ? "text-emerald-400" : "text-amber-300"
                              }`}
                            >
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  healthy
                                    ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]"
                                    : "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.65)]"
                                }`}
                              />
                              {healthy ? "Connected" : "Needs attention"}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRemove(item.instanceId, item.name)}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.05] text-white/50 transition hover:bg-red-500/20 hover:text-red-300"
                          title="Remove provider"
                          aria-label={`Remove ${item.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-white/60">
                        {item.manifest?.description || item.domain}
                      </p>

                      {item.lastError && (
                        <div className="mt-3.5 rounded-2xl border border-red-400/25 bg-red-500/12 px-3.5 py-2.5 text-sm leading-relaxed text-red-200">
                          {item.lastError}
                        </div>
                      )}

                      {hint && (
                        <div className="mt-3.5 rounded-2xl border border-white/[0.09] bg-white/[0.045] px-3.5 py-2.5 text-[13px] leading-relaxed text-white/75">
                          {hint}
                        </div>
                      )}
                    </div>

                    <div className="relative z-10 mt-4">
                      <div className="mb-3.5 h-px bg-gradient-to-r from-transparent via-white/[0.12] to-transparent" />
                      <div className="flex flex-wrap items-center gap-1.5">
                        {category === "music" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSync(item.instanceId, item.name)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.09] px-3 text-[13px] font-medium text-white transition hover:border-white/25 hover:bg-white/[0.18] disabled:opacity-40"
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
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.09] px-3 text-[13px] font-medium text-white transition hover:border-white/25 hover:bg-white/[0.18]"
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
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.09] px-3 text-[13px] font-medium text-white transition hover:border-white/25 hover:bg-white/[0.18]"
                        >
                          <KeyRound className="h-3.5 w-3.5" /> Reconnect
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReload(item.instanceId, item.name)}
                          className="inline-flex h-8 items-center rounded-full border border-white/[0.09] bg-white/[0.04] px-3 text-[13px] font-medium text-white/65 transition hover:border-white/20 hover:bg-white/[0.12] hover:text-white"
                        >
                          Reload
                        </button>
                      </div>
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
            <h2 className="text-xl font-bold tracking-tight text-white">Add provider</h2>
            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-white/55" />
              <input
                type="text"
                value={galleryQuery}
                onChange={(e) => setGalleryQuery(e.target.value)}
                placeholder="Search Spotify, YT Music, Sonos, SMB"
                className="liquid-glass-input w-full rounded-full py-2 pl-10 pr-9 text-sm text-white placeholder-white/45 outline-none transition"
              />
              {galleryQuery && (
                <button
                  type="button"
                  onClick={() => setGalleryQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/55 hover:text-white"
                  aria-label="Clear filter"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {availableManifests.map((m) => (
              <button
                key={m.domain}
                type="button"
                onClick={() => setFlowMode({ kind: "setup", domain: m.domain, name: m.name })}
                className="liquid-glass-card-interactive group flex flex-col justify-between rounded-[20px] p-4 text-left"
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-[15px] font-semibold text-white">{m.name}</span>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/[0.09] text-white transition group-hover:border-white group-hover:bg-white group-hover:text-black">
                      <Plus className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-white/55">
                    {m.description || m.domain}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>

        <ConfigFlowModal mode={flowMode} onClose={() => setFlowMode(null)} />
      </div>
    </div>
  );
};
