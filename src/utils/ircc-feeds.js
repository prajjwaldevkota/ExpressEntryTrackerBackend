export const irccFeeds = {
  en: "https://www.canada.ca/content/dam/ircc/documents/json/ee_rounds_123_en.json",
  fr: "https://www.canada.ca/content/dam/ircc/documents/json/ee_rounds_123_fr.json",
};

export const refreshStateKey = "refresh-state";
export const lastCheckedKey = "last-checked";

export const feedValidators = response => ({
  etag: response.headers.get("etag"),
  lastModified: response.headers.get("last-modified"),
});
