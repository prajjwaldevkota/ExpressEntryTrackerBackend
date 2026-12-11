import packageInfo from "../../package.json" with { type: "json" };

export const getApiInfo = (c) => {
  return c.json({
    version: packageInfo.version,
    name: "Express Entry Cutoff Tracker",
    description: "API for accessing Canada Express Entry draw history with bilingual support",
    features: {
      bilingual: "Supports English and French data",
      language_parameter: "Use ?lang=fr for French data, ?lang=en or omit for English",
    },
    endpoints: {
      health: {
        path: "/api/health",
        description: "Snapshot availability and IRCC refresh status",
      },
      tracker: {
        path: "/api/tracker",
        description: "Latest cutoff change and ten recent rounds for one category",
        parameters: ["lang", "category"],
        examples: ["/api/tracker?category=CEC", "/tracker?lang=fr"],
      },
      draws: {
        path: "/api/draws",
        description: "Get draws, newest first, with filters and pagination (default 50, maximum 100 per page)",
        parameters: ["year", "category", "lang", "page", "limit"],
        examples: [
          "/api/draws?year=2024",
          "/api/draws?category=PNP&lang=fr",
          "/api/draws?year=2023&category=CEC&lang=en"
        ],
      },
      latest: {
        path: "/api/draws/latest",
        description: "Get the most recent draw on or before today (UTC)",
        parameters: ["lang"],
        examples: [
          "/api/draws/latest",
          "/api/draws/latest?lang=fr"
        ],
      },
      categories: {
        path: "/api/categories",
        description: "Get all categories",
        parameters: ["lang"],
        examples: [
          "/api/categories",
          "/api/categories?lang=fr"
        ],
      },
      pool: {
        path: "/api/pool",
        description: "Get the pool stats",
      },
      poolProgress: {
        path: "/api/pool/progress",
        description: "Get the pool progress",
      },
    },
    language_support: {
      english: {
        default: true,
        description: "English data with English category codes (PNP, CEC, etc.)",
        example: "/api/draws/latest"
      },
      french: {
        parameter: "?lang=fr",
        description: "French data with French category labels",
        example: "/api/draws/latest?lang=fr"
      }
    },
    data_sources: {
      english: "IRCC English Express Entry Rounds",
      french: "IRCC French Express Entry Rounds"
    }
  });
};
