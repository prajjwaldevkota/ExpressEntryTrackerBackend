import {
  feedValidators, inPollingWindow, irccFeeds, irccHeaders, lastCheckedKey, probeKey, refreshStateKey,
} from "../../src/utils/ircc-feeds.js";

async function checkFeed(url, previous, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15_000) });
  await response.body?.cancel();
  if (response.status === 304) return false;
  if (!response.ok) throw new Error(`IRCC feed check failed with HTTP ${response.status}`);

  // Some upstream caches reply with 200 even when the validators match.
  const current = feedValidators(response);
  const changed = previous?.etag && current.etag
    ? previous.etag !== current.etag
    : !previous?.lastModified || previous.lastModified !== current.lastModified;
  return changed ? current : false;
}

async function feedChanged(url, previous) {
  // IRCC's feeds returned 304 in conditional requests using this User-Agent.
  const headers = { ...irccHeaders };
  if (previous?.etag) headers["If-None-Match"] = previous.etag;
  if (previous?.lastModified) headers["If-Modified-Since"] = previous.lastModified;
  try {
    return await checkFeed(url, previous, { headers, cache: "no-store" });
  } catch (error) {
    console.warn("IRCC conditional GET failed. Retrying HEAD", url, error.message);
    return checkFeed(url, previous, { headers: { ...headers, "Cache-Control": "no-cache" }, method: "HEAD" });
  }
}

async function queueBuild(hook) {
  if (!hook) throw new Error("REFRESH_BUILD_HOOK is missing from the scheduler Worker");
  const response = await fetch(hook, {
    method: "POST",
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json();
  if (!response.ok || !payload.success || !payload.result?.build_uuid) {
    throw new Error(`Refresh build hook failed with HTTP ${response.status}`);
  }
  console.log("Queued KV refresh build", payload.result.build_uuid);
}

export default {
  async scheduled({ scheduledTime }, env) {
    if (!inPollingWindow(scheduledTime)) return;
    const kv = env.DRAW_DATA;
    const [state, previous] = await Promise.all([
      kv.get(refreshStateKey, "json"),
      kv.get(probeKey, "json"),
    ]);
    const probes = await Promise.allSettled(Object.entries(irccFeeds).map(([lang, url]) =>
      feedChanged(url, state?.feeds?.[lang])));
    const failed = probes.filter(probe => probe.status === "rejected");
    const changes = probes.map(probe => probe.value || null);
    const changed = changes.some(Boolean);
    if (!changed && !failed.length) {
      await kv.put(lastCheckedKey, new Date().toISOString());
      if (previous?.issue) await kv.put(probeKey, JSON.stringify({ issue: null }));
      console.log("IRCC feeds unchanged");
      return;
    }

    if (failed.length) console.warn("IRCC feed checks failed", failed.map(probe => probe.reason.message));
    const signature = changed ? JSON.stringify(changes) : "fallback";
    const probe = {
      attemptedAt: scheduledTime,
      issue: failed.length ? "feed" : "pending",
      consecutiveFailures: failed.length ? (previous?.consecutiveFailures ?? 0) + 1 : 0,
      queuedAt: previous?.queuedAt,
      signature: previous?.signature,
    };
    // KV is eventually consistent. Suppress repeated requests while a build runs,
    // but allow a new version immediately and retry stalled builds after the cooldown.
    const cooldown = (changed ? 5 : 15) * 60_000;
    if (previous?.signature !== signature || scheduledTime - previous.queuedAt >= cooldown) {
      try {
        await queueBuild(env.REFRESH_BUILD_HOOK);
        probe.queuedAt = scheduledTime;
        probe.signature = signature;
      } catch (error) {
        probe.issue = "hook";
        probe.consecutiveFailures = (previous?.consecutiveFailures ?? 0) + 1;
        throw error;
      } finally {
        await kv.put(probeKey, JSON.stringify(probe));
      }
    } else {
      await kv.put(probeKey, JSON.stringify(probe));
      console.log("Refresh build already requested");
    }
  },
};
