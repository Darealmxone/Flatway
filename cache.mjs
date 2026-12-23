import { copyFileSync } from "node:fs";
for (const f of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"])
  copyFileSync("node_modules/maplibre-gl/dist/" + f, "dist/" + f);
import { readdirSync, writeFileSync, readFileSync } from "node:fs";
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
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((x) => x.isFile() && x.name !== "sw.js")
  .map((x) => (x.parentPath + "/" + x.name).slice(4));
const worker = readFileSync("worker.js", "utf8");
const hash = createHash("sha256").update(worker);
files.forEach((f) => hash.update(f).update(readFileSync("dist" + f)));
const assets = files.filter((f) => f !== "/index.html");
writeFileSync(
  "dist/sw.js",
  "const version=" +
    JSON.stringify("flatway-v2-" + hash.digest("hex").slice(0, 14)) +
    ";\nconst assets=" +
    JSON.stringify(assets) +
    ";\n" +
    worker,
);
