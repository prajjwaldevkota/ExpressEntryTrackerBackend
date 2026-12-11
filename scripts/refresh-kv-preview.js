import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { refreshSnapshot } from "./extractor.js";
import { feedValidators, irccFeeds, refreshStateKey } from "../src/utils/ircc-feeds.js";

const run = promisify(execFile);
const kv = (operation, key, args) => run("wrangler", [
  "kv", "key", operation, key, "--env", "kv-preview", "--binding", "DRAW_DATA", "--remote", ...args,
], { maxBuffer: 32 * 1024 * 1024, timeout: 90_000 });

const { stdout } = await kv("get", "current", ["--text"]);
const current = JSON.parse(stdout);
const { stdout: state } = await kv("get", refreshStateKey, ["--text"]);
let updatedAt = state.trim() ? JSON.parse(state)?.updatedAt ?? null : null;
const validators = {};
const updated = await refreshSnapshot(current, {
  fetchImpl: async (url, options) => {
    const response = await fetch(url, options);
    if (response.ok) validators[url] = feedValidators(response);
    return response;
  },
});
const feeds = Object.fromEntries(Object.entries(irccFeeds).map(([lang, url]) => [lang, validators[url]]));
const previousBody = JSON.stringify(current);
const nextBody = JSON.stringify(updated);

if (previousBody === nextBody) {
  console.log(`KV snapshot unchanged (${current.en.draws.length} bilingual draws)`);
} else {
  // Preserve the last published snapshot before replacing it.
  const digest = createHash("sha256").update(previousBody).digest("hex");
  const dir = await mkdtemp(join(tmpdir(), "ee-kv-refresh-"));
  try {
    const backup = join(dir, "previous.json");
    const next = join(dir, "current.json");
    await writeFile(backup, previousBody);
    await writeFile(next, nextBody);
    await kv("put", `snapshot:${digest}`, ["--path", backup]);
    await kv("put", "current", ["--path", next]);
    updatedAt = new Date().toISOString();
    console.log(`Published ${updated.en.draws.length} bilingual draws and ${updated.pools.length} pool snapshots`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Only mark these versions checked after both feeds validate and any new snapshot is published.
await kv("put", refreshStateKey, [JSON.stringify({ feeds, updatedAt, checkedAt: new Date().toISOString() })]);
