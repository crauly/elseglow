import type { CSSProperties } from "react";

/*
 * Decorative lights, drawn with SVG and CSS only. Each one is aria-hidden: the text next to it
 * (a notice, a status, the brand line) carries the meaning. With prefers-reduced-motion the one-shot
 * lights are not shown and the ambient light stays still.
 */

// SVG shapes scale around their own centre.
const fromCentre: CSSProperties = { transformBox: "fill-box", transformOrigin: "center" };
const delayed = (ms: number): CSSProperties => ({ ...fromCentre, animationDelay: `${ms}ms` });

/** Thanks reached the writer: a warm drop falls and soft rings spread, once. */
export function ThanksDropLight() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 72 72" width="72" height="72" className="pointer-events-none motion-reduce:hidden">
      <defs>
        <radialGradient id="thanks-drop-fill">
          <stop offset="0%" stopColor="#fffbeb" />
          <stop offset="55%" stopColor="#fcd34d" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
      </defs>
      {[0, 240, 480].map((delay) => (
        <circle key={delay} cx="36" cy="36" r="30" fill="none" stroke="#f59e0b" strokeOpacity="0.55" strokeWidth="1.5" className="animate-thanks-ripple" style={delayed(delay)} />
      ))}
      <circle cx="36" cy="36" r="7" fill="url(#thanks-drop-fill)" className="animate-thanks-drop" style={fromCentre} />
    </svg>
  );
}

/** A post was accepted: a small light is born, its warmth spreads and settles in place, once. */
export function PostSentLight() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 96 96" width="96" height="96" className="pointer-events-none motion-reduce:hidden">
      <defs>
        <radialGradient id="post-warmth-fill">
          <stop offset="0%" stopColor="#fde68a" stopOpacity="0.9" />
          <stop offset="60%" stopColor="#fcd34d" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#fcd34d" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="post-core-fill">
          <stop offset="0%" stopColor="#fffbeb" />
          <stop offset="60%" stopColor="#fcd34d" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="48" cy="48" r="44" fill="url(#post-warmth-fill)" className="animate-post-warmth" style={fromCentre} />
      <circle cx="48" cy="48" r="9" fill="url(#post-core-fill)" className="animate-post-core" style={fromCentre} />
    </svg>
  );
}

/** A small light that is always on, breathing slowly; still with reduced motion. */
export function AmbientLight({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none inline-block h-2 w-2 rounded-full bg-amber-300 opacity-75 shadow-[0_0_8px_3px_rgba(252,211,77,0.45)] animate-ambient-breath motion-reduce:animate-none ${className}`}
    />
  );
}
