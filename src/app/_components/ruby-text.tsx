import type { RubySegment } from "@/shared/shiori/ruby";

/** Text with readings as HTML <ruby>/<rt>; segments without a reading are plain text. */
export function RubyText({ segments }: { segments: readonly RubySegment[] }) {
  return segments.map((segment, index) =>
    segment.reading ? (
      <ruby key={index}>
        {segment.text}
        <rt>{segment.reading}</rt>
      </ruby>
    ) : (
      segment.text
    ),
  );
}
