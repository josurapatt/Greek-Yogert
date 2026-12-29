import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const postersDir = path.resolve(repoRoot, "raw-images", "posters");
const outDir = path.resolve(repoRoot, "public", "images", "menu");

export const POSTER_CROP_SPECS = [
  // Recommended Menu poster (758153.jpg — 1076x1522, 3x3 circular bowls)
  {
    poster: "758153.jpg",
    output: "oreo-greek.webp",
    extract: { left: 114, top: 399, width: 188, height: 188 },
  },
  {
    poster: "758153.jpg",
    output: "biscoff-greek.webp",
    extract: { left: 430, top: 399, width: 188, height: 188 },
  },
  {
    poster: "758153.jpg",
    output: "strawberry-biscoff.webp",
    extract: { left: 746, top: 399, width: 188, height: 188 },
  },
  {
    poster: "758153.jpg",
    output: "apple-ohlala.webp",
    extract: { left: 114, top: 714, width: 188, height: 188 },
  },
  {
    poster: "758153.jpg",
    output: "healthy-banana.webp",
    extract: { left: 430, top: 714, width: 188, height: 188 },
  },
  {
    poster: "758153.jpg",
    output: "berry-shine.webp",
    extract: { left: 746, top: 714, width: 188, height: 188 },
  },
  {
    poster: "758153.jpg",
    output: "banana-cream-pie.webp",
    extract: { left: 114, top: 1038, width: 188, height: 188 },
  },
  {
    poster: "758153.jpg",
    output: "strawberry-cream-pie.webp",
    extract: { left: 430, top: 1038, width: 188, height: 188 },
  },
  {
    poster: "758153.jpg",
    output: "very-berry.webp",
    extract: { left: 746, top: 1038, width: 188, height: 188 },
  },

  // Strawberry Yogurt poster (758156_0.jpg — 940x788, tight around bottles in basket)
  {
    poster: "758156_0.jpg",
    output: "strawberry-yogurt.webp",
    extract: { left: 288, top: 222, width: 356, height: 356 },
  },

  // Plain Greek poster (758155_0.jpg — 1076x1522, 3 staggered circles)
  {
    poster: "758155_0.jpg",
    output: "plain-greek-1-scoop.webp",
    extract: { left: 108, top: 414, width: 204, height: 204 },
  },
  {
    poster: "758155_0.jpg",
    output: "plain-greek-2-scoops.webp",
    extract: { left: 738, top: 714, width: 196, height: 196 },
  },
  {
    poster: "758155_0.jpg",
    output: "plain-greek-250g.webp",
    extract: { left: 132, top: 1040, width: 224, height: 224 },
  },
];

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const results = [];

  for (const spec of POSTER_CROP_SPECS) {
    const inputPath = path.join(postersDir, spec.poster);
    const outputPath = path.join(outDir, spec.output);

    await sharp(inputPath)
      .extract(spec.extract)
      .resize(400, 400, { fit: "cover", position: "center" })
      .webp({ quality: 82 })
      .toFile(outputPath);

    const [meta, stat] = await Promise.all([
      sharp(outputPath).metadata(),
      fs.stat(outputPath),
    ]);
    if (meta.width !== 400 || meta.height !== 400 || stat.size === 0) {
      throw new Error(
        `Invalid cropped output ${spec.output}: ${meta.width}x${meta.height}, ${stat.size} bytes`,
      );
    }
    const kb = (stat.size / 1024).toFixed(1);
    results.push({ output: spec.output, sizeBytes: stat.size, kb, meta });
    console.log(
      `Generated public/images/menu/${spec.output} (${meta.width}x${meta.height}, ${kb} KB)`,
    );
  }

  console.log(`Done. Generated ${results.length} menu images.`);
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  main().catch((error) => {
    console.error("Failed to crop poster menu images:", error);
    process.exitCode = 1;
  });
}
