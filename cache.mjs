import { copyFileSync } from "node:fs";
for (const f of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"])
  copyFileSync("node_modules/maplibre-gl/dist/" + f, "dist/" + f);
import { readdirSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((x) => x.isFile() && x.name !== "sw.js")
  .map((x) => (x.parentPath + "/" + x.name).slice(4));
const hash = createHash("sha256");
files.forEach((f) => hash.update(readFileSync("dist" + f)));
writeFileSync(
  "dist/sw.js",
  `
const version='flatway-${hash.digest("hex").slice(0, 14)}'
self.oninstall=e=>e.waitUntil(caches.open(version).then(c=>c.addAll(${JSON.stringify(files)})))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('flatway-')&&k!==version).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))
self.onfetch=e=>{
 if(e.request.method==='GET'&&new URL(e.request.url).origin===location.origin)e.respondWith(caches.open(version).then(async c=>await c.match(e.request.mode==='navigate'?'/index.html':e.request,{ignoreSearch:true})||fetch(e.request)))
}
`,
);
