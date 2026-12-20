// Builds the static UI preview. See README.md.
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { build } from "vite";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "../.."), out = join(here, "dist");
const stub = name => join(here, "stubs", name);
const server = stub("server-only.ts");

/** Public files are served next to the page, not from the site root. */
const relativeAssets = { name: "relative-assets", enforce: "pre", transform(code, id) {
  if (id.includes("node_modules") || !/\.(tsx?|json)$/.test(id)) return null;
  return code.replace(/(["'`])\/(payments|room-samples|haven-logo)/g, "$1./$2").replaceAll("gcash.avif", "gcash.webp");
} };

await build({
  root: here, base: "./", configFile: false, publicDir: false, logLevel: "warn", plugins: [relativeAssets],
  define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
  resolve: { alias: [
    { find: "next/link", replacement: stub("link.tsx") }, { find: "next/image", replacement: stub("image.tsx") }, { find: "next/navigation", replacement: stub("navigation.ts") },
    { find: "next-auth/react", replacement: stub("next-auth-react.ts") }, { find: /^next-auth$/, replacement: server }, { find: /^(node:)?crypto$/, replacement: server },
    { find: "@/components/ai/ai-drawer-entry", replacement: stub("ai-drawer-entry.ts") },
    { find: "@/lib/supabase", replacement: stub("supabase.ts") }, { find: /^@\//, replacement: `${root.replaceAll("\\", "/")}/` },
  ] },
  build: { outDir: out, emptyOutDir: true, chunkSizeWarningLimit: 5000, rollupOptions: { input: ["index", "booking", "rules", "manager", "forecasts"].map(page => join(here, `${page}.html`)) } },
});

mkdirSync(join(out, "payments"), { recursive: true });
cpSync(join(root, "public/room-samples"), join(out, "room-samples"), { recursive: true, filter: file => !file.endsWith(".md") });
cpSync(join(root, "public/website-samples/gallery/exterior.webp"), join(out, "website-samples/gallery/exterior.webp"));
cpSync(join(root, "public/payments/maya.svg"), join(out, "payments/maya.svg"));
writeFileSync(join(out, "payments/gcash.webp"), await sharp(join(root, "public/payments/gcash.avif")).webp({ quality: 92 }).toBuffer());
for (const logo of ["haven-logo.png", "haven-logo-small.png"]) cpSync(join(root, "public", logo), join(out, logo));
// Styles sit in assets/, one level below the copied public files.
for (const file of readdirSync(join(out, "assets")).filter(name => name.endsWith(".css"))) {
  const path = join(out, "assets", file);
  writeFileSync(path, readFileSync(path, "utf8").replace(/url\((["']?)\/(?!\/)/g, "url($1../"));
}
