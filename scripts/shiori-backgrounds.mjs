// Delivery copies of the 言の葉のしおり backgrounds (ADR-004 5.4): each original PNG in
// design/assets/shiori-backgrounds/ is converted, at the same size, to WebP quality 85 in
// public/shiori/<id>.webp. Nothing is cropped, recoloured or redrawn. Rerun after an original
// changes; the unit test checks sizes and the pixel difference.
//
// Usage: node scripts/shiori-backgrounds.mjs
import { mkdir, readFile } from "node:fs/promises";
import sharp from "sharp";

const SOURCE = "design/assets/shiori-backgrounds";
const TARGET = "public/shiori";
const BACKGROUNDS = JSON.parse(await readFile("src/shared/shiori/backgrounds.json", "utf8"));

await mkdir(TARGET, { recursive: true });
for (const { id, original: file } of BACKGROUNDS) {
  const info = await sharp(`${SOURCE}/${file}`).webp({ quality: 85 }).toFile(`${TARGET}/${id}.webp`);
  process.stdout.write(`${id}.webp ${info.width}x${info.height} ${Math.round(info.size / 1024)} KB\n`);
}
