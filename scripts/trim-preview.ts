// Shrinks a preview build so it can be hosted as a handful of files:
// keeps one bundle per translation, drops per-chapter files, the service worker and the CSP meta
// (the preview host sets its own policy).
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const out = "dist-preview";
for (const t of readdirSync(join(out, "bible"))) {
  const dir = join(out, "bible", t);
  if (!statSync(dir).isDirectory()) continue;
  for (const entry of readdirSync(dir)) {
    if (entry !== "all.json") rmSync(join(dir, entry), { recursive: true, force: true });
  }
}
for (const f of readdirSync(out)) if (f === "sw.js" || f.startsWith("workbox-")) rmSync(join(out, f));
const html = join(out, "index.html");
writeFileSync(html, readFileSync(html, "utf8").replace(/\s*<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?>/, ""));
console.log("Preview build ready in", out);
