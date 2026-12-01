// WEB-16: baut die vereinte Browser-App (Materialplaner + Productionplaner in einem Fenster) nach <out>.
// node scripts/planer-build.cjs [--material ../Materialplaner] [--production ../Productionplaner] [--out web/planer] [--minify]
// Der Server liefert sie unter /planer/ aus (Ordner <WEB_APPS_DIR>/planer, Docker: /app/web/planer).
"use strict";
const path = require("path");
const { baueVereint } = require("./app-build.cjs");

const arg = (n, std) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : std; };
const core = path.join(__dirname, "..");
baueVereint({
  material: arg("--material", process.env.MATERIALPLANER_DIR || path.join(core, "..", "Materialplaner")),
  production: arg("--production", process.env.PRODUCTIONPLANER_DIR || path.join(core, "..", "Productionplaner")),
  out: arg("--out", path.join(core, "web", "planer")),
  minify: process.argv.includes("--minify"),
}).catch((e) => { console.error("Build fehlgeschlagen:", e.message); process.exit(1); });
