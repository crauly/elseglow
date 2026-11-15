"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ShioriBackground } from "@/shared/shiori/backgrounds";
import { SHIORI_IMAGE_WAIT_MS, fadesBeforeLeaving, leaveAfterFade } from "@/shared/shiori/fade";

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const browserTimers = { set: (run: () => void, ms: number) => window.setTimeout(run, ms), clear: (id: number) => window.clearTimeout(id) };

/**
 * The fading part of 言の葉のしおり. The words fade in on display; the background fades in once
 * its image has loaded. "Another" fades both out, then loads the next page, which fades in again.
 * The link works without JavaScript, and the background then shows at once (noscript rule); with
 * reduced motion there is no animation and no delay.
 */
export function ShioriStage({
  background,
  nextHref,
  anotherLabel,
  children,
}: {
  background: ShioriBackground | null;
  nextHref: string;
  anotherLabel: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const link = useRef<HTMLAnchorElement>(null);
  const pending = useRef<{ cancel: () => void } | null>(null);

  useEffect(() => {
    if (!background) return;
    let done = false;
    const show = () => {
      if (!done) setImageReady(true);
      done = true;
    };
    const image = new Image();
    image.onload = show;
    image.onerror = show;
    image.src = background.src;
    if (image.complete) show();
    const timer = window.setTimeout(show, SHIORI_IMAGE_WAIT_MS);
    return () => {
      done = true;
      window.clearTimeout(timer);
    };
  }, [background]);

  // While fading out, another link or Back wins: the pending navigation is dropped.
  useEffect(() => {
    if (!leaving) return;
    const stop = () => {
      pending.current?.cancel();
      pending.current = null;
      setLeaving(false);
    };
    const onClick = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest("a") : null;
      if (anchor && anchor !== link.current) stop();
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", stop);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", stop);
    };
  }, [leaving]);

  // A new pick remounts this component; whatever is still pending belongs to the old one.
  useEffect(() => () => pending.current?.cancel(), []);

  return (
    <>
      {background ? (
        <noscript>
          <style>{"[data-shiori-background]{opacity:1!important}"}</style>
        </noscript>
      ) : null}
      <div
        className={`flex w-full flex-col items-center ${leaving ? "shiori-fade-out" : "shiori-fade-in"}`}
        data-testid="shiori-stage"
        data-leaving={leaving}
        aria-busy={leaving}
      >
        {background ? (
          <div
            aria-hidden="true"
            data-testid="shiori-background"
            data-shiori-background=""
            data-background-id={background.id}
            className={`absolute inset-0 bg-[#f3e9dc] bg-cover bg-center transition-opacity duration-700 ease-out motion-reduce:transition-none ${imageReady ? "opacity-100" : "opacity-0"}`}
            style={{ backgroundImage: `url(${background.src})` }}
          />
        ) : null}
        {children}
      </div>
      <div className="relative mt-8 flex justify-center">
        <Link
          ref={link}
          href={nextHref}
          aria-disabled={leaving}
          onClick={(event) => {
            if (leaving) {
              event.preventDefault();
              return;
            }
            if (!fadesBeforeLeaving(event) || reducedMotion()) return;
            event.preventDefault();
            setLeaving(true);
            pending.current = leaveAfterFade(
              () => router.push(nextHref),
              () => {
                pending.current = null;
                setLeaving(false);
              },
              browserTimers,
            );
          }}
          className="rounded-full bg-emerald-700 px-6 py-3 text-sm font-medium text-white shadow-sm"
        >
          {anotherLabel}
        </Link>
      </div>
    </>
  );
}
