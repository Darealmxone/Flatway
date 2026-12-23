import { copyFileSync } from "node:fs";
for (const f of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"])
  copyFileSync("node_modules/maplibre-gl/dist/" + f, "dist/" + f);
import { readdirSync, writeFileSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
writeFileSync(
  "dist/terrain-source.txt",
  [
    "Prefeitura Municipal de São Paulo (PMSP) LiDAR Point Cloud was accessed on 2026-12-23 from https://registry.opendata.aws/pmsp-lidar/",
    "2017 survey. Independent derived terrain grid under GPLv3. See /terrain-license.txt.",
    "Install Python 3.12, curl, scipy, numpy, pyproj, laspy and lazrs. Save the scripts separately, create public/, then run python lidar.py tiles and python raster.py tiles.",
    ...["lidar.py", "raster.py"].map(
      (name) => "### " + name + "\n" + readFileSync(name, "utf8"),
    ),
  ].join("\n\n"),
);
let commit =
  process.env.WORKERS_CI_COMMIT_SHA ||
  process.env.CF_PAGES_COMMIT_SHA ||
  process.env.GITHUB_SHA;
if (!commit) {
  try {
    commit = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    commit = "local";
  }
}
writeFileSync(
  "dist/version.json",
  JSON.stringify({ app: "Flatway", release: "0.8.2", commit }),
);
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((x) => x.isFile() && x.name !== "sw.js")
  .map((x) => (x.parentPath + "/" + x.name).slice(4));
const worker = readFileSync("worker.js", "utf8");
const hash = createHash("sha256").update(worker);
files.forEach((f) => hash.update(f).update(readFileSync("dist" + f)));
// Workers Builds can inject .assetsignore and wrangler.json into dist.
// These are deployment metadata and may never be accessible to the browser.
const assets = files.filter(
  (f) =>
    f.startsWith("/assets/") ||
    [
      "/icon.png",
      "/app.webmanifest",
      "/maplibre-gl-worker.mjs",
      "/sp.gz",
      "/terrain.gz",
    ].includes(f),
);
writeFileSync(
  "dist/sw.js",
  "const version=" +
    JSON.stringify("flatway-v2-" + hash.digest("hex").slice(0, 14)) +
    ";\nconst assets=" +
    JSON.stringify(assets) +
    ";\nconst documentHTML=" +
    JSON.stringify(readFileSync("dist/index.html", "utf8")) +
    ";\n" +
    worker,
);
