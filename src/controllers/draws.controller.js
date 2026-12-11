import { cache, generateCacheKey } from "../utils/cache.js";
import { getDrawsWithPagination, getLatestDrawOptimized, loadData } from "../utils/dataLoader.js";
import { getDrawQuery, getLanguage } from "../utils/query.js";

const cached = async (c, key, loader, ttl) => {
  let result = cache.get(key);
  c.header("X-Cache-Hit", String(result !== null));
  if (result === null) {
    result = await loader();
    cache.set(key, result, ttl);
  }
  return c.json(result);
};

export const getDraws = async c => {
  const query = getDrawQuery(c);
  const data = await loadData(c.env?.DRAW_DATA);
  return cached(c, generateCacheKey("draws", { ...query, revision: data.revision }),
    () => getDrawsWithPagination(query.page, query.limit, query, data));
};

export const getLatestDraw = async c => {
  const lang = getLanguage(c);
  // Include the UTC day so future-dated records become visible at midnight.
  const day = new Date().toISOString().slice(0, 10);
  const data = await loadData(c.env?.DRAW_DATA);
  return cached(c, generateCacheKey("latest_draw", { lang, day, revision: data.revision }),
    async () => ({ draw: await getLatestDrawOptimized(lang, data) }), 2 * 60 * 1000);
};
