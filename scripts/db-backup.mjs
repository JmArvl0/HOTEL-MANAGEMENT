// Manual database backup (Task 36) for the Supabase Free plan, which has no
// automatic backups. Writes schema, roles and data dumps with the Supabase CLI to
// backups/<timestamp>/ (git-ignored). The dumps contain guest data: keep them on
// an encrypted drive or private storage, never in the repository or a chat.
//
//   node scripts/db-backup.mjs            uses DIRECT_URL from .env.local
//   node scripts/db-backup.mjs --dry-run  prints the steps without connecting
//
// On the Pro plan, Supabase keeps 7 days of daily backups automatically; this
// script is then an extra off-site copy, not the primary backup.
// Needs Docker Desktop running: the Supabase CLI runs pg_dump in a container.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dryRun = process.argv.includes("--dry-run");
const env = existsSync(".env.local")
  ? Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter(line => /^[A-Z_]+=/.test(line))
    .map(line => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).replace(/^"|"$/g, "")]))
  : {};
const dbUrl = process.env.DIRECT_URL ?? env.DIRECT_URL;
if (!dbUrl && !dryRun) {
  console.error("DIRECT_URL is not set (environment or .env.local). Nothing was backed up.");
  process.exit(1);
}
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const dir = join("backups", stamp);
const steps = [
  ["roles.sql", ["--role-only"]],
  ["schema.sql", []],
  ["data.sql", ["--data-only", "--use-copy"]],
];
if (!dryRun) mkdirSync(dir, { recursive: true });
for (const [file, flags] of steps) {
  const args = ["supabase", "db", "dump", "--db-url", dbUrl ?? "<DIRECT_URL>", "-f", join(dir, file), ...flags];
  console.log(`${dryRun ? "[dry run] " : ""}npx supabase db dump ${flags.join(" ")} -f ${join(dir, file)}`);
  if (dryRun) continue;
  // Windows runs npx through cmd, so each argument is quoted to keep URL characters intact.
  const win = process.platform === "win32";
  execFileSync("npx", win ? args.map(arg => `"${arg.replaceAll('"', '\\"')}"`) : args, { stdio: ["ignore", "inherit", "inherit"], shell: win });
}
console.log(dryRun ? "Dry run only." : `Backup written to ${dir}. Move it to encrypted storage.`);
