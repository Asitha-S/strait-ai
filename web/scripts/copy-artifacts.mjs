// Copies the pipeline's precomputed JSON artifacts into web/public/data so the
// static Next.js app can fetch them at runtime. Source artifacts live at the
// repo root (../artifacts) and are gitignored; this script regenerates
// public/data locally and in CI before dev/build.
import { cp, mkdir, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(__dirname, "..", "..", "artifacts");
const destDir = path.resolve(__dirname, "..", "public", "data");

async function main() {
  if (!existsSync(srcDir)) {
    console.error(`[copy-artifacts] source directory not found: ${srcDir}`);
    process.exit(1);
  }

  await mkdir(destDir, { recursive: true });

  const entries = await readdir(srcDir, { withFileTypes: true });
  const jsonFiles = entries.filter(
    (entry) => entry.isFile() && entry.name.endsWith(".json")
  );

  if (jsonFiles.length === 0) {
    console.warn(`[copy-artifacts] no .json files found in ${srcDir}`);
    return;
  }

  await Promise.all(
    jsonFiles.map((entry) =>
      cp(path.join(srcDir, entry.name), path.join(destDir, entry.name))
    )
  );

  console.log(
    `[copy-artifacts] copied ${jsonFiles.length} file(s) to ${destDir}`
  );
}

main();
