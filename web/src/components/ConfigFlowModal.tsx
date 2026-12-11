import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { maClient } from "../api/maClient";
import type { ConfigEntry, SetupFlowStep } from "../api/types";
import { useStore } from "../store/useStore";
import { ConfigEntryField, isEntryVisible } from "./ConfigEntryField";

export type FlowMode =
  | { kind: "setup"; domain: string; name: string }
  | { kind: "reconfigure"; instanceId: string; domain: string; name: string }
  | { kind: "edit"; instanceId: string; domain: string; name: string };

interface ConfigFlowModalProps {
  mode: FlowMode | null;
  onClose: () => void;
}

function initValuesFromEntries(entries: ConfigEntry[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const e of entries) {
    if (e.type === "divider" || e.type === "alert" || e.type === "label" || e.type === "action") {
      continue;
    }
    out[e.key] = e.value !== undefined && e.value !== null ? e.value : e.default_value ?? "";
  }
  return out;
}

export const ConfigFlowModal: React.FC<ConfigFlowModalProps> = ({ mode, onClose }) => {
  const refreshProviders = useStore((s) => s.refreshProviders);
  const refreshCoreState = useStore((s) => s.refreshCoreState);
  const toast = useStore((s) => s.toast);

  const [step, setStep] = useState<SetupFlowStep | null>(null);
  const [editEntries, setEditEntries] = useState<ConfigEntry[]>([]);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!mode) return;
    let cancelled = false;
    setStep(null);
    setEditEntries([]);
    setValues({});
    setShowAdvanced(false);
    setError(null);
    setLoading(true);

    (async () => {
      try {
        if (mode.kind === "edit") {
          const entries = await maClient.send<ConfigEntry[]>("config/providers/get_entries", {
            instance_id: mode.instanceId,
          });
          if (!cancelled) {
            setEditEntries(entries || []);
            setValues(initValuesFromEntries(entries || []));
          }
        } else {
          const cmd =
            mode.kind === "setup" ? "config/providers/setup" : "config/providers/reconfigure";
          const args =
            mode.kind === "setup"
              ? { provider_domain: mode.domain }
              : { instance_id: mode.instanceId };
          const res = await maClient.send<SetupFlowStep>(cmd, args);
          if (!cancelled) {
            setStep(res);
            setValues(initValuesFromEntries(res.entries || []));
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not open provider settings");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mode]);

  // Poll flow step when waiting on an external OAuth/2FA tab or server progress step
  useEffect(() => {
    if (!step || (step.type !== "external" && step.type !== "progress")) return;
    const id = setInterval(async () => {
      try {
        const next = await maClient.send<SetupFlowStep>("config/flows/get", {
          flow_id: step.flow_id,
        });
        if (next.step_id !== step.step_id || next.type !== step.type || next.progress !== step.progress) {
          setStep(next);
          if (next.entries) setValues(initValuesFromEntries(next.entries));
          if (next.type === "finish") {
            void refreshProviders();
            void refreshCoreState();
          }
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 1500);
    return () => clearInterval(id);
  }, [step, refreshProviders, refreshCoreState]);

  if (!mode) return null;

  const handleAbortAndClose = () => {
    if (step && step.type !== "finish" && step.type !== "abort") {
      void maClient.send("config/flows/abort", { flow_id: step.flow_id }).catch(() => {});
    }
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (mode.kind === "edit") {
        await maClient.send("config/providers/save", {
          provider_domain: mode.domain,
          instance_id: mode.instanceId,
          values,
        });
        await refreshProviders();
        await refreshCoreState();
        toast(`Saved ${mode.name}`, "success");
        onClose();
      } else if (step) {
        const next = await maClient.send<SetupFlowStep>("config/flows/submit", {
          flow_id: step.flow_id,
          values,
        });
        setStep(next);
        if (next.entries) {
          setValues((prev) => ({ ...initValuesFromEntries(next.entries!), ...prev }));
        }
        if (next.type === "finish") {
          await refreshProviders();
          await refreshCoreState();
          toast(`${mode.name} configured`, "success");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save configuration");
    } finally {
      setSubmitting(false);
    }
  };

  const handleInvokeAction = async (action: string) => {
    if (mode.kind !== "edit") return;
    setSubmitting(true);
    setError(null);
    try {
      await maClient.send("config/providers/invoke_action", {
        instance_id: mode.instanceId,
        action,
        values,
      });
      const updated = await maClient.send<ConfigEntry[]>("config/providers/get_entries", {
        instance_id: mode.instanceId,
      });
      setEditEntries(updated || []);
      setValues(initValuesFromEntries(updated || []));
      toast("Action completed", "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setSubmitting(false);
    }
  };

  const entries = mode.kind === "edit" ? editEntries : step?.entries || [];
  const hasAdvanced = entries.some((e) => e.advanced && !e.hidden);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={handleAbortAndClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/12 bg-[#141414] shadow-2xl sm:max-w-lg sm:rounded-3xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-white">
              {step?.title ||
                (mode.kind === "setup"
                  ? `Set up ${mode.name}`
                  : mode.kind === "reconfigure"
                    ? `Reconnect ${mode.name}`
                    : `Configure ${mode.name}`)}
            </h2>
            <p className="text-xs text-neutral-400">Music Assistant provider configuration</p>
          </div>
          <button
            type="button"
            onClick={handleAbortAndClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-neutral-400">
              <Loader2 className="h-6 w-6 animate-spin text-white" />
              <span className="text-xs">Loading configuration…</span>
            </div>
          ) : step?.type === "finish" ? (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <CheckCircle2 className="h-12 w-12 text-emerald-400" />
              <h3 className="text-lg font-semibold text-white">All set!</h3>
              <p className="max-w-sm text-xs text-neutral-400">
                {step.description || `${mode.name} is now connected to Music Assistant.`}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 rounded-full bg-white px-6 py-2 text-xs font-semibold text-black hover:bg-neutral-200"
              >
                Done
              </button>
            </div>
          ) : step?.type === "abort" ? (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <AlertCircle className="h-12 w-12 text-red-400" />
              <h3 className="text-base font-semibold text-white">Setup stopped</h3>
              <p className="max-w-sm text-xs text-neutral-400">
                {step.reason || step.description || "This provider setup was aborted."}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 rounded-full bg-white/15 px-5 py-2 text-xs font-semibold text-white hover:bg-white/25"
              >
                Close
              </button>
            </div>
          ) : step?.type === "external" ? (
            <div className="flex flex-col items-center gap-4 py-6 text-center">
              <p className="max-w-sm text-sm text-neutral-200">
                {step.description ||
                  "Complete authentication in the new browser tab. This window will continue automatically."}
              </p>
              {step.url && (
                <a
                  href={step.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black hover:bg-neutral-200"
                >
                  Open Sign-In Page <ExternalLink className="h-4 w-4" />
                </a>
              )}
              <div className="flex items-center gap-2 text-xs text-neutral-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Waiting for provider confirmation…
              </div>
            </div>
          ) : step?.type === "progress" ? (
            <div className="flex flex-col items-center gap-4 py-10 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-white" />
              <p className="text-sm text-neutral-200">
                {step.progress_text || step.description || "Setting up provider…"}
              </p>
              {typeof step.progress === "number" && (
                <div className="h-1.5 w-48 overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full bg-white transition-all"
                    style={{ width: `${Math.round(step.progress * 100)}%` }}
                  />
                </div>
              )}
            </div>
          ) : (
            <form id="tunema-flow-form" onSubmit={handleSubmit} className="space-y-4">
              {step?.description && (
                <p className="text-xs leading-relaxed text-neutral-300">{step.description}</p>
              )}

              {entries
                .filter((entry) => isEntryVisible(entry, values, showAdvanced))
                .map((entry) => (
                  <ConfigEntryField
                    key={entry.key}
                    entry={entry}
                    value={values[entry.key]}
                    error={step?.errors?.[entry.key]}
                    onChange={(k, v) => setValues((prev) => ({ ...prev, [k]: v }))}
                    onInvokeAction={handleInvokeAction}
                  />
                ))}

              {hasAdvanced && (
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-400 hover:text-white"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  {showAdvanced ? "Hide advanced options" : "Show advanced options"}
                </button>
              )}

              {(error || step?.errors?.base) && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                  {error || step?.errors?.base}
                </div>
              )}
            </form>
          )}
        </div>

        {/* Footer for form / edit modes */}
        {!loading && (!step || step.type === "form") && (
          <div className="flex items-center justify-end gap-2 border-t border-white/[0.08] px-5 py-3.5 pb-safe">
            <button
              type="button"
              onClick={handleAbortAndClose}
              className="rounded-full px-4 py-2 text-xs font-medium text-neutral-300 hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="tunema-flow-form"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {mode.kind === "edit"
                ? "Save changes"
                : step?.last_step === false
                  ? "Continue"
                  : "Finish setup"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
