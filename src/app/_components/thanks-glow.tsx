"use client";
import { useState, useSyncExternalStore } from "react";
import { THANKS_GLOW_ASSET, type ThanksGlowAsset } from "@/shared/ui/thanks-glow";

const REDUCED = "(prefers-reduced-motion: reduce)";
function subscribeReduced(listener: () => void) {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

/**
 * The light after an accepted thank-you. Render it with a new `key` for each acceptance; the caller
 * decides when (HTTP 204 only). Decorative and hidden from screen readers; the text notice next to
 * it carries the meaning. With reduced motion nothing animates: the CSS light stays hidden, as
 * before, and a delivered video is not loaded at all.
 */
export function ThanksGlow({ asset = THANKS_GLOW_ASSET }: { asset?: ThanksGlowAsset | null }) {
  const reduced = useSyncExternalStore(subscribeReduced, () => window.matchMedia(REDUCED).matches, () => true);
  const [videoFailed, setVideoFailed] = useState(false);
  const [done, setDone] = useState(false);
  if (asset && !videoFailed) {
    if (reduced || done) return null;
    const size = asset.size ?? 64;
    return (
      <video
        aria-hidden="true"
        autoPlay
        muted
        playsInline
        preload="auto"
        width={size}
        height={size}
        onEnded={() => setDone(true)}
        onError={() => setVideoFailed(true)}
        className="pointer-events-none"
      >
        <source src={asset.src} type={asset.type} onError={() => setVideoFailed(true)} />
      </video>
    );
  }
  return <span aria-hidden="true" className="h-6 w-6 animate-lamp-glow rounded-full bg-amber-300 shadow-[0_0_24px_8px_rgba(252,211,77,0.6)] motion-reduce:hidden" />;
}
