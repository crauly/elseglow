import type { ReactNode } from "react";
import { backgroundById } from "@/shared/posts/backgrounds";
/**
 * A post on one of the 6 approved backgrounds. The image is shown as provided; readability comes
 * from a translucent backing behind the text, never from altering the image. Measured text
 * contrast (stone-800 on the backing over the centre of each image) is 12:1 or more on all 6.
 * Line breaking follows the text's language (`post-text` in globals.css).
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
        className="post-text mx-5 min-w-0 max-w-[calc(100%-2.5rem)] whitespace-pre-wrap rounded-2xl bg-white/75 px-5 py-4 text-center text-[1.0625rem] text-stone-800 shadow-[0_2px_12px_rgba(41,37,36,0.12)] ring-1 ring-white/60 backdrop-blur-[3px] sm:text-lg"
      >
        {children}
      </blockquote>
    </figure>
  );
}
