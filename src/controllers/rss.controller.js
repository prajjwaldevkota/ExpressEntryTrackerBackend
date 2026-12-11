import { html } from "hono/html";
import { loadData } from "../utils/dataLoader.js";
import { drawId } from "../utils/draws.js";
import { getLanguage } from "../utils/query.js";

const feedDetails = {
  en: {
    title: "Express Entry cutoff tracker",
    description: "Latest Express Entry draws, CRS cutoffs, and invitations from IRCC.",
    official: "https://www.canada.ca/en/immigration-refugees-citizenship/corporate/mandate/policies-operational-instructions-agreements/ministerial-instructions/express-entry-rounds/invitations.html",
    round: "Round",
    cutoff: "CRS cutoff",
    invitations: "Invitations",
  },
  fr: {
    title: "Suivi des seuils d’Entrée express",
    description: "Dernières rondes d’Entrée express, seuils du SCG et invitations d’IRCC.",
    official: "https://www.canada.ca/fr/immigration-refugies-citoyennete/organisation/mandat/politiques-directives-operationnelles-ententes-accords/instructions-ministerielles/entree-express-rondes/invitations.html",
    round: "Ronde",
    cutoff: "Seuil du SCG",
    invitations: "Invitations",
  },
};

export async function getRss(c) {
  const lang = getLanguage(c);
  const details = feedDetails[lang];
  const languageQuery = lang === "fr" ? "?lang=fr" : "";
  const feedUrl = new URL(`/rss.xml${languageQuery}`, c.req.url).href;
  const trackerUrl = new URL(`/tracker${languageQuery}`, c.req.url).href;
  const data = await loadData(c.env?.DRAW_DATA);
  const today = new Date().toISOString().slice(0, 10);
  const draws = data[lang].draws.filter(draw => draw.date <= today).slice(0, 20);
  const items = draws.map(draw => {
    const id = drawId(draw);
    const title = [`${details.round} #${id}`, draw.category, `${details.cutoff} ${draw.minimumCRS}`]
      .filter(Boolean).join(" · ");
    return html`<item>
  <title>${title}</title>
  <link>${details.official}?q=${id}</link>
  <guid isPermaLink="false">urn:express-entry-tracker:draw:${id}:${lang}</guid>
  <description>${draw.date} · ${details.invitations} ${draw.invitationsIssued}</description>
</item>`;
  });
  const feed = html`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${details.title}</title>
    <link>${trackerUrl}</link>
    <description>${details.description}</description>
    <language>${lang}-CA</language>
    <atom:link href="${feedUrl}" rel="self" type="application/rss+xml" />
    ${items}
  </channel>
</rss>`;
  return c.body(String(feed), 200, {
    "Content-Type": "application/rss+xml; charset=UTF-8",
    "Content-Language": lang,
  });
}
