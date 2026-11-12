import type { ReactNode } from "react";
import { backgroundById } from "@/shared/posts/backgrounds";

/**
 * A post on one of the 6 approved backgrounds. The image is shown as provided; readability comes
 * from a translucent backing behind the text, never from altering the image.
 */
export function PostCard({ backgroundId, lang, children }: { backgroundId: string; lang: string; children: ReactNode }) {
  const background = backgroundById(backgroundId);
  return (
    <figure
      className="relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-3xl bg-stone-200 bg-cover shadow-sm"
      style={background ? { backgroundImage: `url(${background.src})`, backgroundPosition: background.position } : undefined}
    >
      <blockquote
        lang={lang}
        className="mx-6 min-w-0 max-w-[calc(100%-3rem)] whitespace-pre-wrap rounded-2xl bg-white/80 px-5 py-4 text-center text-lg leading-relaxed text-stone-800 [overflow-wrap:anywhere] backdrop-blur-[2px]"
      >
        {children}
      </blockquote>
    </figure>
  );
}
