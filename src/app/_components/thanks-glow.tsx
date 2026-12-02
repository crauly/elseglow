"use client";
import { useState, useSyncExternalStore } from "react";
import { ThanksDropLight } from "./light-effects";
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
 * it carries the meaning. With reduced motion nothing animates: the drawn light stays hidden, as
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
  return <ThanksDropLight />;
}
