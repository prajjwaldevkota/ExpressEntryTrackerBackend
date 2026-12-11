import { findLatestDraw, loadData } from "../utils/dataLoader.js";
import { drawId } from "../utils/draws.js";
import { inPollingWindow, lastCheckedKey, probeKey, refreshStateKey } from "../utils/ircc-feeds.js";

export async function getHealth(c) {
  const kv = c.env?.DRAW_DATA;
  try {
    const [snapshot, unchanged, published, probe] = await Promise.all([
      loadData(kv),
      kv?.get(lastCheckedKey),
      kv?.get(refreshStateKey, "json"),
      kv?.get(probeKey, "json"),
    ]);
    const lastChecked = [unchanged, published?.checkedAt]
      .filter(value => Number.isFinite(Date.parse(value))).sort().at(-1) ?? null;
    const now = Date.now();
    const grace = 5 * 60_000;
    const stale = inPollingWindow(now) && inPollingWindow(now - grace)
      && (!lastChecked || now - Date.parse(lastChecked) > grace);
    const issue = probe?.attemptedAt > (Date.parse(lastChecked) || 0) ? probe.issue : null;
    const latest = findLatestDraw(snapshot.en.draws);
    const status = !kv ? "bundled" : stale ? "stale" : issue === "pending" ? "refreshing"
      : issue ? "degraded" : lastChecked ? "healthy" : "unknown";
    return c.json({
      status,
      storage: kv ? "kv" : "bundled",
      lastChecked,
      lastUpdated: published?.updatedAt ?? null,
      latestDraw: latest.drawNumber ? drawId(latest) : null,
      totalDraws: snapshot.en.draws.length,
      consecutiveFailures: issue ? probe.consecutiveFailures : 0,
      issue,
    }, status === "stale" ? 503 : 200);
  } catch {
    return c.json({ status: "unavailable" }, 503);
  }
}
