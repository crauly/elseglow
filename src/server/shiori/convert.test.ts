import { crc32 } from "node:zlib";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { convertBackground, sniffFormat } from "./convert";

// Fixtures are generated here; no binary test files are committed.
const solid = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#d8a070" } });
const png = (width = 40, height = 20) => solid(width, height).png().toBuffer();

/** A PNG with an `acTL` chunk after IHDR: an APNG header, which libvips would read as one frame. */
async function apng(): Promise<Buffer> {
  const source = await png();
  const ihdrEnd = 8 + 12 + source.readUInt32BE(8);
  const data = Buffer.alloc(8);
  data.writeUInt32BE(2, 0);
  const type = Buffer.from("acTL", "latin1");
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  type.copy(chunk, 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(Buffer.concat([type, data])), 8 + data.length);
  return Buffer.concat([source.subarray(0, ihdrEnd), chunk, source.subarray(ihdrEnd)]);
}

/** Two different frames, 40x20 each (identical frames would be merged into one). */
const animatedWebp = () =>
  sharp(Buffer.alloc(40 * 40 * 3, 120).fill(220, 0, 40 * 20 * 3), { raw: { width: 40, height: 40, channels: 3, pageHeight: 20 } }).webp({ loop: 0, delay: [100, 100] }).toBuffer();

describe("format sniffing (SB-07)", () => {
  it("recognises PNG, JPEG and WebP by their first bytes", async () => {
    expect(sniffFormat(await png())).toBe("png");
    expect(sniffFormat(await solid(10, 10).jpeg().toBuffer())).toBe("jpeg");
    expect(sniffFormat(await solid(10, 10).webp().toBuffer())).toBe("webp");
  });
  it("rejects everything else, whatever the file is called", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>');
    const gif = await solid(10, 10).gif().toBuffer();
    const tiff = await solid(10, 10).tiff().toBuffer();
    for (const file of [svg, gif, tiff, Buffer.from("not an image"), Buffer.alloc(0)]) {
      expect(sniffFormat(file)).toBeNull();
      await expect(convertBackground(file)).resolves.toEqual({ ok: false, error: "image_format" });
    }
  });
  it("rejects a file that starts like a PNG but is not one", async () => {
    const fake = Buffer.concat([(await png()).subarray(0, 8), Buffer.from("<svg/> but not really a png")]);
    await expect(convertBackground(fake)).resolves.toMatchObject({ ok: false });
  });
});

describe("conversion limits (SB-07)", () => {
  it("rejects animated images: APNG and animated WebP", async () => {
    await expect(convertBackground(await apng())).resolves.toEqual({ ok: false, error: "image_animated" });
    await expect(convertBackground(await animatedWebp())).resolves.toEqual({ ok: false, error: "image_animated" });
  });
  it("rejects images over 25 megapixels before decoding them", async () => {
    const huge = await solid(6000, 5000).png({ compressionLevel: 9 }).toBuffer();
    expect(huge.length).toBeLessThan(3 * 1024 * 1024);
    await expect(convertBackground(huge)).resolves.toEqual({ ok: false, error: "image_too_many_pixels" });
  });
  it("rejects an output over the limit (the limit is lowered here; production uses 1 MB)", async () => {
    await expect(convertBackground(await png(400, 400), 10)).resolves.toEqual({ ok: false, error: "image_output_too_large" });
  });
  it("writes WebP, at most 1920 px on the long side, never enlarged, with a stable hash", async () => {
    const large = await convertBackground(await solid(3000, 1500).jpeg().toBuffer());
    expect(large).toMatchObject({ ok: true, value: { width: 1920, height: 960 } });
    const small = await convertBackground(await png(300, 600));
    if (!small.ok) throw new Error(small.error);
    expect([small.value.width, small.value.height]).toEqual([300, 600]);
    expect((await sharp(small.value.webp).metadata()).format).toBe("webp");
    expect(small.value.sha256).toMatch(/^[0-9a-f]{64}$/);
    const again = await convertBackground(await png(300, 600));
    expect(again.ok && again.value.sha256).toBe(small.value.sha256);
  });
});

describe("metadata (SB-08)", () => {
  it("drops EXIF including the location, and applies the orientation", async () => {
    // 40x20 stored, orientation 6 (rotate 90° clockwise to display): shown as 20x40.
    const withGps = await solid(40, 20)
      .jpeg()
      .withMetadata({ orientation: 6 })
      .withExifMerge({ IFD3: { GPSLatitudeRef: "N", GPSLatitude: "35/1 40/1 0/1", GPSLongitudeRef: "E", GPSLongitude: "139/1 45/1 0/1" } })
      .toBuffer();
    const withoutGps = await solid(40, 20).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const input = await sharp(withGps).metadata();
    expect(input.orientation).toBe(6);
    expect(input.exif?.length ?? 0).toBeGreaterThan((await sharp(withoutGps).metadata()).exif?.length ?? 0);
    const result = await convertBackground(withGps);
    if (!result.ok) throw new Error(result.error);
    const output = await sharp(result.value.webp).metadata();
    expect(output.exif).toBeUndefined();
    expect(output.xmp).toBeUndefined();
    expect(output.orientation).toBeUndefined();
    expect([output.width, output.height]).toEqual([20, 40]);
  });
});
