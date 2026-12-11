import React, { useState } from "react";
import { KeyRound, Loader2, LogIn, Play } from "lucide-react";
import { maClient } from "../api/maClient";

export const AuthScreen: React.FC = () => {
  const [mode, setMode] = useState<"credentials" | "token">("credentials");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "credentials") {
        await maClient.loginWithCredentials(username.trim(), password);
      } else {
        await maClient.loginWithToken(token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#030303] px-4">
      <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#121212] p-7 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#ff0033] shadow-lg shadow-[#ff0033]/25">
            <Play className="h-5 w-5 translate-x-[1px] fill-white text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">TuneMA</h1>
            <p className="text-xs text-neutral-400">
              Sign in to Music Assistant
              {maClient.serverInfo?.server_version
                ? ` v${maClient.serverInfo.server_version}`
                : ""}
            </p>
          </div>
        </div>

        <div className="mb-5 grid grid-cols-2 rounded-xl bg-white/[0.06] p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setMode("credentials");
              setError(null);
            }}
            className={`rounded-lg py-1.5 transition ${
              mode === "credentials" ? "bg-white text-black" : "text-neutral-300"
            }`}
          >
            Account
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("token");
              setError(null);
            }}
            className={`rounded-lg py-1.5 transition ${
              mode === "token" ? "bg-white text-black" : "text-neutral-300"
            }`}
          >
            Access Token
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "credentials" ? (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-neutral-300">
                  Username
                </label>
                <input
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                  className="w-full rounded-xl border border-white/12 bg-black/60 px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none focus:border-white/40"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-neutral-300">
                  Password
                </label>
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-white/12 bg-black/60 px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none focus:border-white/40"
                />
              </div>
            </>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-neutral-300">
                Long-lived Music Assistant Token
              </label>
              <input
                type="password"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste access token…"
                className="w-full rounded-xl border border-white/12 bg-black/60 px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none focus:border-white/40"
              />
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-white py-2.5 text-sm font-semibold text-black transition hover:bg-neutral-200 disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : mode === "credentials" ? (
              <LogIn className="h-4 w-4" />
            ) : (
              <KeyRound className="h-4 w-4" />
            )}
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="mt-5 text-center text-[11px] leading-relaxed text-neutral-500">
          Your browser receives its own Music Assistant session token. You can also configure an
          optional shared token in Home Assistant → Devices &amp; Services → TuneMA.
        </p>
      </div>
    </div>
  );
};
