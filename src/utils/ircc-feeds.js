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

export const irccHeaders = { "User-Agent": "curl/8.7.1" };
export const probeKey = "refresh-probe";

const torontoTime = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function inPollingWindow(time) {
  const day = new Date(time).getUTCDay();
  const local = torontoTime.format(time);
  return day > 0 && day < 6 && local >= "10:00" && local <= "17:00";
}
