/**
 * The one written form of the shiori content files (approved and candidate entries), so a data PR shows
 * one changed line per changed segment. Two-space indents, one key per line, except that a ruby
 * segment ({ text, reading? }) is written on one line. A test checks that the files are in this
 * form; `node scripts/shiori-content.mjs` rewrites them.
 */
const isSegment = (value: unknown): value is { text: string; reading?: string } =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).every((key) => key === "text" || key === "reading") &&
  typeof (value as { text?: unknown }).text === "string";

function write(value: unknown, indent: string): string {
  if (isSegment(value)) return JSON.stringify(value);
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    return `[\n${value.map((item) => inner + write(item, inner)).join(",\n")}\n${indent}]`;
  }
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value);
    if (entries.length === 0) return "{}";
    return `{\n${entries.map(([key, item]) => `${inner}${JSON.stringify(key)}: ${write(item, inner)}`).join(",\n")}\n${indent}}`;
  }
  return JSON.stringify(value);
}

export const formatShioriContent = (value: unknown): string => `${write(value, "")}\n`;
