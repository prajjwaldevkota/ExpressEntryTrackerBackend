import enData from "../../data/ee-draws.json" with { type: "json" };
import frData from "../../data/ee-draws-fr.json" with { type: "json" };
import distributions from "../../data/distribution.json" with { type: "json" };
import { drawId, newestFirst } from "./draws.js";

let nextRevision = 0;

function indexSnapshot({ en, fr, pools }) {
  return {
    revision: nextRevision++,
    en: { draws: [...en.draws].sort(newestFirst) },
    fr: { draws: [...fr.draws].sort(newestFirst) },
    pools: [...pools].sort(newestFirst),
    englishCategories: new Map(en.draws.map(draw => [drawId(draw), draw.category])),
  };
}

const bundled = indexSnapshot({ en: enData, fr: frData, pools: distributions });
const snapshotsByNamespace = new WeakMap();
const refreshInterval = 60_000;

export async function loadData(namespace) {
  if (!namespace) return bundled;
  const previous = snapshotsByNamespace.get(namespace);
  const now = Date.now();
  if (previous && now < previous.refreshAt) return previous.snapshot;

  let body, snapshot;
  try {
    body = await namespace.get("current");
    if (!body) throw new Error("Missing KV snapshot");
    snapshot = previous?.body === body ? previous.snapshot : indexSnapshot(JSON.parse(body));
    const latest = previous?.snapshot ?? bundled;
    if (!snapshot.en.draws.length || !snapshot.fr.draws.length ||
        newestFirst(snapshot.en.draws[0], latest.en.draws[0]) > 0) {
      throw new Error("Empty or outdated KV snapshot");
    }
  } catch (error) {
    console.warn("Draw refresh failed, serving fallback:", error.message);
    body = previous?.body;
    snapshot = previous?.snapshot ?? bundled;
  }
  const cached = snapshotsByNamespace.get(namespace);
  if (cached && cached.startedAt >= now) return cached.snapshot;
  snapshotsByNamespace.set(namespace, { body, snapshot, startedAt: now, refreshAt: now + refreshInterval });
  return snapshot;
}

export const getDrawsWithPagination = async (page = 1, limit = 50, filters = {}, datasets = bundled) => {
  const draws = datasets[filters.lang || "en"].draws.filter(draw => {
    if (filters.year && draw.year !== filters.year) return false;
    if (!filters.category) return true;
    const category = filters.category.toLowerCase();
    return draw.category?.toLowerCase() === category ||
      datasets.englishCategories.get(drawId(draw))?.toLowerCase() === category;
  });
  const totalPages = Math.ceil(draws.length / limit);
  return {
    draws: draws.slice((page - 1) * limit, page * limit),
    pagination: {
      page, limit, totalDraws: draws.length, totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1 && totalPages > 0,
    },
  };
};

export const findLatestDraw = (draws, now = new Date()) => {
  const today = now.toISOString().slice(0, 10);
  return draws.reduce((latest, draw) => {
    if (draw.date > today) return latest;
    if (!latest || draw.date > latest.date ||
        (draw.date === latest.date && newestFirst(draw, latest) < 0)) return draw;
    return latest;
  }, null) || {};
};

export const getLatestDrawOptimized = async (lang = "en", datasets = bundled) =>
  findLatestDraw(datasets[lang].draws);

// Serialized sizes describe the data, not the runtime's heap allocation.
const serializedSizes = new WeakMap();
export function getMemoryStats(datasets = bundled) {
  if (!serializedSizes.has(datasets)) {
    const encoder = new TextEncoder();
    serializedSizes.set(datasets, Object.freeze({
      compressed: false,
      englishDataBytes: encoder.encode(JSON.stringify(datasets.en)).byteLength,
      frenchDataBytes: encoder.encode(JSON.stringify(datasets.fr)).byteLength,
    }));
  }
  return serializedSizes.get(datasets);
}
