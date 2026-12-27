import { open, readFile, rename, unlink } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createServer } from "vite";

export async function publish(plan, path, pkg, options = {}, log = console.log) {
  const before = await readFile(path, "utf8");
  const result = plan(pkg, JSON.parse(before));
  for (const change of result.changes) log([change.title, ...change.details].join("\n  "));
  for (const warning of result.warnings) log("Warning · " + warning);
  if (result.errors.length) throw Error(result.errors.join("\n"));
  const replacing = pkg.drafts.some(d => d.update);
  if (!options.apply) {
    log("Preview only. To publish locally, repeat with --apply" + (replacing ? " --replace" : ""));
    return;
  }
  if (replacing && !options.replace) throw Error("Review the replacements and pass --apply --replace to confirm.");
  // One exclusive sibling file serializes publishers and keeps rename on the same volume.
  const temporary = path + ".pending";
  const file = await open(temporary, "wx");
  try {
    await file.writeFile(JSON.stringify(result.next, null, 2) + "\n");
    await file.sync();
    await file.close();
    if (await readFile(path, "utf8") !== before) throw Error("Campaign changed. Preview again.");
    await rename(temporary, path);
  } catch (error) {
    await file.close();
    await unlink(temporary);
    throw error;
  }
  log("Published locally. Reload the game and Studio.");
}

async function main() {
  const [input, ...flags] = process.argv.slice(2);
  if (!input || flags.some(f => !["--apply", "--replace"].includes(f)))
    throw Error("Usage: npm run publish:level -- <package.json> [--apply] [--replace]");
  const pkg = JSON.parse(await readFile(input, "utf8"));
  const vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
  try {
    const { plan } = await vite.ssrLoadModule("/tools/level-studio/publication.ts");
    await publish(plan, fileURLToPath(new URL("../src/content/published.json", import.meta.url)), pkg,
      { apply: flags.includes("--apply"), replace: flags.includes("--replace") });
  } finally { await vite.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(e => { console.error(e.message); process.exitCode = 1; });
