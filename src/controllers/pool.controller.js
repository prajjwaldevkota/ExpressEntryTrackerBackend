import { loadData } from "../utils/dataLoader.js";

const notFound = c => c.json({
  error: { code: "NOT_FOUND", message: "No pool data found" },
}, 404);

export const getPoolStats = async c => {
  const { pools } = await loadData(c.env?.DRAW_DATA);
  return pools.length ? c.json({ pool: pools[0] }) : notFound(c);
};

export const getPoolProgress = async c => {
  const { pools } = await loadData(c.env?.DRAW_DATA);
  return pools.length
    ? c.json({ pool: { current: pools[0], previous: pools[1] || null } })
    : notFound(c);
};
