import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const rawDir = path.resolve(repoRoot, "raw-images");
const outDir = path.resolve(repoRoot, "public", "images", "menu");
const supportedPattern = /\.(jpe?g|png)$/i;

async function main() {
  let entries;
  try {
    entries = await fs.readdir(rawDir, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      console.log(
        `No raw-images/ directory found at ${rawDir}. Drop .jpg, .jpeg, or .png files named <product-id>.<ext> into raw-images/ and re-run \`pnpm images:menu\`.`,
      );
      return;
    }
    throw error;
  }

  const images = entries.filter(
    (entry) => entry.isFile() && supportedPattern.test(entry.name),
  );

  if (images.length === 0) {
    console.log(
      `No .jpg, .jpeg, or .png files found in ${rawDir}. Nothing to convert.`,
    );
    return;
  }

  await fs.mkdir(outDir, { recursive: true });

  let converted = 0;
  for (const entry of images) {
    const inputPath = path.join(rawDir, entry.name);
    const stem = path.basename(entry.name, path.extname(entry.name));
    const outputName = `${stem}.webp`;
    const outputPath = path.join(outDir, outputName);

    await sharp(inputPath)
      .rotate()
      .resize(400, 400, { fit: "cover", position: "center" })
      .webp({ quality: 80 })
      .toFile(outputPath);

    converted += 1;
    console.log(`Converted ${entry.name} -> public/images/menu/${outputName}`);
  }

  console.log(`Done. Converted ${converted} image(s) to 400x400 .webp.`);
}

main().catch((error) => {
  console.error("Failed to convert menu images:", error);
  process.exitCode = 1;
});
