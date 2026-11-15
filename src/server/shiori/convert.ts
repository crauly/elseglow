import "server-only";
import { createHash } from "node:crypto";
import sharp from "sharp";
import {
  SHIORI_INPUT_MAX_PIXELS,
  SHIORI_OUTPUT_MAX_BYTES,
  SHIORI_OUTPUT_MAX_SIDE,
  SHIORI_WEBP_QUALITY,
  type ShioriImageProblem,
} from "@/shared/shiori/upload";
import { err, ok, type Result } from "@/shared/result";

export type ConvertedImage = { webp: Buffer; width: number; height: number; sha256: string };
type InputFormat = "png" | "jpeg" | "webp";

/** The format from the first bytes. The file name and the browser's Content-Type are not trusted. */
export function sniffFormat(input: Uint8Array): InputFormat | null {
  const starts = (bytes: number[], offset = 0) => bytes.every((byte, index) => input[offset + index] === byte);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (starts([0xff, 0xd8, 0xff])) return "jpeg";
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return "webp";
  return null;
}

/** APNG: an `acTL` chunk before the first `IDAT`. libvips would silently keep only the first frame. */
function isAnimatedPng(input: Uint8Array): boolean {
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  let offset = 8;
  while (offset + 8 <= input.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...input.subarray(offset + 4, offset + 8));
    if (type === "acTL") return true;
    if (type === "IDAT" || type === "IEND") return false;
    offset += 12 + length;
  }
  return false;
}

/**
 * Re-encodes an uploaded image (ADR-004 5.3): applies the EXIF orientation, converts to sRGB,
 * shrinks to at most 1920 px on the long side (never enlarges) and writes WebP q85 without any
 * metadata. Re-encoding drops whatever else the file carried. `maxOutputBytes` exists for tests.
 */
export async function convertBackground(
  input: Uint8Array,
  maxOutputBytes: number = SHIORI_OUTPUT_MAX_BYTES,
): Promise<Result<ConvertedImage, ShioriImageProblem>> {
  const format = sniffFormat(input);
  if (!format) return err("image_format");
  if (format === "png" && isAnimatedPng(input)) return err("image_animated");
  const options = { limitInputPixels: SHIORI_INPUT_MAX_PIXELS, failOn: "error" } as const;
  try {
    // The header only, nothing is decoded; the pixel limit is checked right below with its own answer.
    const metadata = await sharp(input, { ...options, limitInputPixels: false }).metadata();
    if (metadata.format !== format) return err("image_format");
    if ((metadata.pages ?? 1) > 1) return err("image_animated");
    if (!metadata.width || !metadata.height) return err("image_unreadable");
    if (metadata.width * metadata.height > SHIORI_INPUT_MAX_PIXELS) return err("image_too_many_pixels");
    const { data, info } = await sharp(input, options)
      .rotate()
      .toColourspace("srgb")
      .resize({ width: SHIORI_OUTPUT_MAX_SIDE, height: SHIORI_OUTPUT_MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: SHIORI_WEBP_QUALITY })
      .toBuffer({ resolveWithObject: true });
    if (data.length > maxOutputBytes) return err("image_output_too_large");
    return ok({ webp: data, width: info.width, height: info.height, sha256: createHash("sha256").update(data).digest("hex") });
  } catch {
    // A file libvips cannot decode, or one over the pixel limit that metadata did not reveal.
    return err("image_unreadable");
  }
}
