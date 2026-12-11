import { feedValidators, irccFeeds, lastCheckedKey, refreshStateKey } from "../../src/utils/ircc-feeds.js";

const torontoTime = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const fallbackBuildKey = "fallback-build-at";
const fallbackBuildInterval = 15 * 60_000;

async function checkFeed(url, previous, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15_000) });
  await response.body?.cancel();
  if (response.status === 304) return false;
  if (!response.ok) throw new Error(`IRCC feed check failed with HTTP ${response.status}`);

  // Some upstream caches reply with 200 even when the validators match.
  const current = feedValidators(response);
  if (previous?.etag && current.etag) return previous.etag !== current.etag;
  return !previous?.lastModified || previous.lastModified !== current.lastModified;
}

async function feedChanged(url, previous) {
  // IRCC's feeds returned 304 in conditional requests using this User-Agent.
  const headers = { "User-Agent": "curl/8.7.1" };
  if (previous?.etag) headers["If-None-Match"] = previous.etag;
  if (previous?.lastModified) headers["If-Modified-Since"] = previous.lastModified;
  try {
    return await checkFeed(url, previous, { headers, cache: "no-store" });
  } catch (error) {
    console.warn("IRCC conditional GET failed. Retrying HEAD", url, error.message);
    return checkFeed(url, previous, { headers: { ...headers, "Cache-Control": "no-cache" }, method: "HEAD" });
  }
}

export default {
  async scheduled(event, env) {
    const localTime = torontoTime.format(event.scheduledTime);
    if (localTime < "10:00" || localTime > "17:00") return;
    if (!env.REFRESH_BUILD_HOOK) {
      throw new Error("REFRESH_BUILD_HOOK is missing from the scheduler Worker");
    }
    const state = await env.DRAW_DATA.get(refreshStateKey, "json");
    const probes = await Promise.allSettled(Object.entries(irccFeeds).map(([lang, url]) =>
      feedChanged(url, state?.feeds?.[lang])));
    const failed = probes.filter(probe => probe.status === "rejected");
    const changed = probes.some(probe => probe.status === "fulfilled" && probe.value);
    if (!changed && !failed.length) {
      await env.DRAW_DATA.put(lastCheckedKey, new Date().toISOString());
      console.log("IRCC feeds unchanged");
      return;
    }
    if (failed.length) console.warn("IRCC feed checks failed", failed.map(probe => probe.reason.message).join(", "));
    if (!changed) {
      const previousFallback = Number(await env.DRAW_DATA.get(fallbackBuildKey));
      if (event.scheduledTime - previousFallback < fallbackBuildInterval) {
        console.log("IRCC fallback build already requested within 15 minutes");
        return;
      }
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
    if (!changed) await env.DRAW_DATA.put(fallbackBuildKey, String(event.scheduledTime));
  },
};
