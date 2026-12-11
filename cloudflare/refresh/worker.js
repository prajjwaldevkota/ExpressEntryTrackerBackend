import { feedValidators, irccFeeds, lastCheckedKey, refreshStateKey } from "../../src/utils/ircc-feeds.js";

const torontoTime = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

async function feedChanged(url, previous) {
  const headers = {};
  if (previous?.etag) headers["If-None-Match"] = previous.etag;
  if (previous?.lastModified) headers["If-Modified-Since"] = previous.lastModified;
  const response = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  await response.body?.cancel();
  if (response.status === 304) return false;
  if (!response.ok) throw new Error(`IRCC feed check failed with HTTP ${response.status}`);

  // Some upstream caches reply with 200 even when the validators match.
  const current = feedValidators(response);
  if (previous?.etag && current.etag) return previous.etag !== current.etag;
  return !previous?.lastModified || previous.lastModified !== current.lastModified;
}

export default {
  async scheduled(event, env) {
    const localTime = torontoTime.format(event.scheduledTime);
    if (localTime < "10:00" || localTime > "17:00") return;
    if (!env.REFRESH_BUILD_HOOK) {
      throw new Error("REFRESH_BUILD_HOOK is missing from the scheduler Worker");
    }
    const state = await env.DRAW_DATA.get(refreshStateKey, "json");
    const changes = await Promise.all(Object.entries(irccFeeds).map(([lang, url]) =>
      feedChanged(url, state?.feeds?.[lang])));
    if (!changes.some(Boolean)) {
      await env.DRAW_DATA.put(lastCheckedKey, new Date().toISOString());
      console.log("IRCC feeds unchanged");
      return;
    }
    const response = await fetch(env.REFRESH_BUILD_HOOK, {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
    });
    const payload = await response.json();
    if (!response.ok || !payload.success || !payload.result?.build_uuid) {
      throw new Error(`Refresh build hook failed with HTTP ${response.status}`);
    }
    console.log("Queued KV refresh build", payload.result.build_uuid);
  },
};
