import React, { useEffect, useMemo, useRef, useState } from "react";
import { ListPlus, Loader2, Music, Plus, Trash2, X } from "lucide-react";
import { resolveImageUrl } from "../api/maClient";
import { useStore } from "../store/useStore";
import {
  canEditPlaylistTracks,
  getPlaylistCreateProviders,
  playlistSubtitle,
} from "../utils/playlists";
import { ConfigFlowModal } from "./ConfigFlowModal";

export const PlaylistModals: React.FC = () => {
  const modal = useStore((s) => s.playlistModal);
  const setModal = useStore((s) => s.setPlaylistModal);
  const playlists = useStore((s) => s.playlists);
  const providers = useStore((s) => s.providers);
  const providerConfigs = useStore((s) => s.providerConfigs);
  const createPlaylist = useStore((s) => s.createPlaylist);
  const renamePlaylist = useStore((s) => s.renamePlaylist);
  const deletePlaylist = useStore((s) => s.deletePlaylist);
  const addTrackToPlaylist = useStore((s) => s.addTrackToPlaylist);
  const navigate = useStore((s) => s.navigate);

  const [name, setName] = useState("");
  const [selectedProvider, setSelectedProvider] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const createProviders = useMemo(() => getPlaylistCreateProviders(providers), [providers]);
  const editablePlaylists = useMemo(
    () => playlists.filter((pl) => canEditPlaylistTracks(pl, providers)),
    [playlists, providers]
  );

  useEffect(() => {
    if (!modal) return;
    setBusy(false);
    if (modal.kind === "create") {
      setName("");
      const defaultProv =
        createProviders.find((p) => p.domain === "builtin")?.instance_id ||
        createProviders[0]?.instance_id ||
        "builtin";
      setSelectedProvider(defaultProv);
      setTimeout(() => inputRef.current?.focus(), 20);
    } else if (modal.kind === "rename") {
      setName(modal.playlist.name);
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 20);
    }
  }, [modal, createProviders]);

  useEffect(() => {
    if (!modal || modal.kind === "manageBuiltIn") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        e.preventDefault();
        setModal(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal, busy, setModal]);

  if (!modal) return null;

  if (modal.kind === "manageBuiltIn") {
    const builtInCfg = providerConfigs.find((c) => c.domain === "builtin");
    return (
      <ConfigFlowModal
        mode={{
          kind: "edit",
          instanceId: builtInCfg?.instance_id || "builtin",
          domain: "builtin",
          name: "Built-in Smart Mixes",
        }}
        onClose={() => setModal(null)}
      />
    );
  }

  const close = () => {
    if (!busy) setModal(null);
  };

  if (modal.kind === "create") {
    const onSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!name.trim() || busy) return;
      setBusy(true);
      const created = await createPlaylist(
        name,
        selectedProvider || undefined,
        modal.pendingTrack
      );
      setBusy(false);
      if (created) {
        setModal(null);
        if (!modal.pendingTrack) {
          navigate("detail", {
            mediaType: "playlist",
            itemId: created.item_id,
            provider: created.provider,
            fallbackItem: created,
          });
        }
      }
    };

    return (
      <div
        className="fixed inset-0 z-[75] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        onClick={close}
      >
        <form
          onSubmit={onSubmit}
          onClick={(e) => e.stopPropagation()}
          className="liquid-glass-stage w-full max-w-md overflow-hidden rounded-[26px] p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-white">New playlist</h2>
            <button
              type="button"
              onClick={close}
              className="flex h-8 w-8 items-center justify-center rounded-full text-white/65 transition hover:bg-white/10 hover:text-white"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {modal.pendingTrack && (
            <p className="mt-1.5 truncate text-sm text-white/60">
              Adding &ldquo;{modal.pendingTrack.name}&rdquo;
            </p>
          )}

          <div className="mt-5 space-y-4">
            <div>
              <label htmlFor="tunema-new-playlist-name" className="mb-1.5 block text-sm font-medium text-white/80">
                Playlist name
              </label>
              <input
                id="tunema-new-playlist-name"
                ref={inputRef}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Late Night Mix"
                maxLength={120}
                className="liquid-glass-field w-full rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-white/40 outline-none transition"
              />
            </div>

            {createProviders.length > 1 && (
              <div>
                <label htmlFor="tunema-new-playlist-provider" className="mb-1.5 block text-sm font-medium text-white/80">
                  Save in
                </label>
                <select
                  id="tunema-new-playlist-provider"
                  value={selectedProvider}
                  onChange={(e) => setSelectedProvider(e.target.value)}
                  className="liquid-glass-field w-full rounded-xl px-3.5 py-2.5 text-sm text-white outline-none transition"
                >
                  {createProviders.map((p) => (
                    <option key={p.instance_id} value={p.instance_id} className="bg-[#14141a] text-white">
                      {p.domain === "builtin" ? "Music Assistant (local)" : p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="mt-6 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={close}
              disabled={busy}
              className="liquid-glass-chip rounded-full px-4 py-2 text-sm font-medium text-white/85 transition hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim() || busy}
              className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2 text-sm font-semibold text-black transition hover:bg-neutral-200 disabled:opacity-45"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Create
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (modal.kind === "rename") {
    const onSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!name.trim() || busy) return;
      setBusy(true);
      const ok = await renamePlaylist(modal.playlist, name);
      setBusy(false);
      if (ok) setModal(null);
    };

    return (
      <div
        className="fixed inset-0 z-[75] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        onClick={close}
      >
        <form
          onSubmit={onSubmit}
          onClick={(e) => e.stopPropagation()}
          className="liquid-glass-stage w-full max-w-md overflow-hidden rounded-[26px] p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-white">Rename playlist</h2>
            <button
              type="button"
              onClick={close}
              className="flex h-8 w-8 items-center justify-center rounded-full text-white/65 transition hover:bg-white/10 hover:text-white"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-5">
            <label htmlFor="tunema-rename-playlist" className="mb-1.5 block text-sm font-medium text-white/80">
              New name
            </label>
            <input
              id="tunema-rename-playlist"
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              className="liquid-glass-field w-full rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-white/40 outline-none transition"
            />
          </div>

          <div className="mt-6 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={close}
              disabled={busy}
              className="liquid-glass-chip rounded-full px-4 py-2 text-sm font-medium text-white/85 transition hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim() || name.trim() === modal.playlist.name || busy}
              className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2 text-sm font-semibold text-black transition hover:bg-neutral-200 disabled:opacity-45"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Save
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (modal.kind === "delete") {
    const onConfirm = async () => {
      if (busy) return;
      setBusy(true);
      const ok = await deletePlaylist(modal.playlist);
      setBusy(false);
      if (ok) setModal(null);
    };

    return (
      <div
        className="fixed inset-0 z-[75] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        onClick={close}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="liquid-glass-stage w-full max-w-md overflow-hidden rounded-[26px] p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-white">Delete playlist?</h2>
            <button
              type="button"
              onClick={close}
              className="flex h-8 w-8 items-center justify-center rounded-full text-white/65 transition hover:bg-white/10 hover:text-white"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-white/70">
            This permanently deletes <strong className="text-white">{modal.playlist.name}</strong>{" "}
            from Music Assistant. If you only want it out of your sidebar, use{" "}
            <strong className="text-white">Hide from sidebar</strong> instead.
          </p>

          <div className="mt-6 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={close}
              disabled={busy}
              className="liquid-glass-chip rounded-full px-4 py-2 text-sm font-medium text-white/85 transition hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void onConfirm()}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-full bg-red-500 px-5 py-2 text-sm font-semibold text-white transition hover:bg-red-400 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Delete
            </button>
          </div>
        </div>
      </div>
    );
  }

  // modal.kind === "addTrack"
  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={close}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="liquid-glass-stage flex max-h-[82vh] w-full max-w-md flex-col overflow-hidden rounded-[26px] p-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-white">Add to playlist</h2>
            <p className="mt-0.5 truncate text-sm text-white/55">{modal.track.name}</p>
          </div>
          <button
            type="button"
            onClick={close}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/65 transition hover:bg-white/10 hover:text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {createProviders.length > 0 && (
          <button
            type="button"
            onClick={() => setModal({ kind: "create", pendingTrack: modal.track })}
            className="liquid-glass-card-interactive mt-4 flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-sm font-medium text-white transition"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.12] text-white">
              <Plus className="h-4 w-4" />
            </span>
            <span>New playlist</span>
          </button>
        )}

        <div className="mt-3 min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
          {editablePlaylists.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-6 text-center text-sm text-white/60">
              <ListPlus className="mx-auto mb-2 h-6 w-6 text-white/40" />
              No editable playlists yet. Create a new playlist above to save songs across providers.
            </div>
          ) : (
            editablePlaylists.map((pl) => {
              const art = resolveImageUrl(pl, 80);
              return (
                <button
                  key={pl.uri}
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    const ok = await addTrackToPlaylist(pl, modal.track);
                    setBusy(false);
                    if (ok) setModal(null);
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition hover:bg-white/[0.09] disabled:opacity-50"
                >
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-white/[0.08]">
                    {art ? (
                      <img src={art} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-white/45">
                        <Music className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-white">{pl.name}</div>
                    <div className="truncate text-[13px] text-white/50">{playlistSubtitle(pl)}</div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
