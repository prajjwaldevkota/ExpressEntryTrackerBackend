import { loadData } from "../utils/dataLoader.js";
import { getLanguage } from "../utils/query.js";

const categoriesBySnapshot = new WeakMap();

export const getCategories = async c => {
  const lang = getLanguage(c);
  const data = await loadData(c.env?.DRAW_DATA);
  if (!categoriesBySnapshot.has(data)) categoriesBySnapshot.set(data, new Map());
  const categoriesByLanguage = categoriesBySnapshot.get(data);
  if (categoriesByLanguage.has(lang)) return c.json({ categories: categoriesByLanguage.get(lang) });
  const counts = new Map();
  for (const { category } of data[lang].draws) {
    if (category) counts.set(category, (counts.get(category) || 0) + 1);
  }
  const categories = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([category]) => category);
  categoriesByLanguage.set(lang, categories);
  return c.json({ categories });
};
