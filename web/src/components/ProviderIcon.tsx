import React from "react";
import { Disc3, HardDrive, Sparkles } from "lucide-react";
import type { MediaItem } from "../api/types";
import { useStore } from "../store/useStore";
import { providerBadgeLabel } from "../utils/format";

export function getMediaProviderDomain(
  item: Pick<MediaItem, "provider" | "provider_mappings"> | null | undefined
): string | null {
  if (!item) return null;
  const fromMapping = item.provider_mappings?.find((m) => m.provider_domain)?.provider_domain;
  if (fromMapping) return fromMapping;
  if (item.provider && item.provider !== "library") {
    return item.provider.split("--")[0];
  }
  return null;
}

interface ProviderIconProps {
  domain: string | null | undefined;
  className?: string;
}

export const ProviderIcon: React.FC<ProviderIconProps> = ({
  domain,
  className = "h-3.5 w-3.5",
}) => {
  const providerIcons = useStore((s) => s.providerIcons);
  const manifests = useStore((s) => s.manifests);

  if (!domain) return null;
  const label =
    domain === "builtin"
      ? "Music Assistant"
      : manifests[domain]?.name || providerBadgeLabel(domain);
  const dataUri = providerIcons[domain];

  if (dataUri) {
    return (
      <img
        src={dataUri}
        alt=""
        title={label}
        aria-label={label}
        className={`${className} shrink-0 rounded-[3px] object-contain opacity-90`}
      />
    );
  }

  if (domain === "builtin") {
    return (
      <span title={label} aria-label={label} className="inline-flex shrink-0 text-sky-400/85">
        <Sparkles className={className} />
      </span>
    );
  }
  if (domain.startsWith("filesystem")) {
    return (
      <span title={label} aria-label={label} className="inline-flex shrink-0 text-white/55">
        <HardDrive className={className} />
      </span>
    );
  }
  return (
    <span title={label} aria-label={label} className="inline-flex shrink-0 text-white/55">
      <Disc3 className={className} />
    </span>
  );
};
