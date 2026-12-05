import { createPageCache, fetchPage, type PageCache } from "./fetchPage.ts";
import { logger } from "./logger.ts";
import type { ClaimSection } from "../schemas/index.ts";

export interface LiveWebSource {
  url: string;
  title: string;
  snippet: string;
  excerpt: string;
}

interface SearchHit {
  url: string;
  title: string;
  snippet: string;
  msnFallbackUrl?: string;
}

const COUNTRY_CCG_ALIASES: Record<string, string> = {
  uae: "united-arab-emirates",
  "united arab emirates": "united-arab-emirates",
  uk: "united-kingdom",
  "united kingdom": "united-kingdom",
  "great britain": "united-kingdom",
  usa: "united-states",
  us: "united-states",
  "united states": "united-states",
  "united states of america": "united-states",
  netherlands: "netherlands",
  "the netherlands": "netherlands",
  holland: "netherlands",
  ksa: "saudi-arabia",
  "saudi arabia": "saudi-arabia",
  "south korea": "south-korea",
  korea: "south-korea",
  "republic of korea": "south-korea",
  "south africa": "south-africa",
  "new zealand": "new-zealand",
  "costa rica": "costa-rica",
  "sri lanka": "sri-lanka",
  "hong kong": "hong-kong",
  "czech republic": "czech-republic",
  czechia: "czech-republic",
  "ivory coast": "cote-divoire",
  somali: "somalia",
};

const ccgChapterCache = new Map<string, Promise<string[]>>();

function toCountrySlug(country: string): string {
  const clean = country.trim().toLowerCase();
  if (COUNTRY_CCG_ALIASES[clean]) {
    return COUNTRY_CCG_ALIASES[clean];
  }
  return clean
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isUsefulPublicUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host.includes("bing.com") ||
      host.includes("microsoft.com") ||
      host.includes("google.com") ||
      host.includes("facebook.com") ||
      host.includes("instagram.com") ||
      host.includes("tiktok.com") ||
      host.includes("pinterest.") ||
      host.includes("youtube.com") ||
      host.includes("youtu.be")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function discoverTradeGovChapters(countryName: string): Promise<string[]> {
  const slug = toCountrySlug(countryName);
  if (!slug) return [];

  const cached = ccgChapterCache.get(slug);
  if (cached) return cached;

  const loader = (async () => {
    const seedUrls = [
      `https://www.trade.gov/country-commercial-guides/${slug}-import-requirements-and-documentation`,
      `https://www.trade.gov/country-commercial-guides/${slug}-market-opportunities`,
      `https://www.trade.gov/country-commercial-guides/${slug}-customs-regulations`,
    ];

    const discovered = new Set<string>();
    for (const seed of seedUrls) {
      try {
        const res = await fetch(seed, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; MarketLens/1.0)" },
          signal: AbortSignal.timeout(5500),
        });
        if (!res.ok) continue;
        discovered.add(seed);
        const html = await res.text();
        const escapedSlug = slug.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
        const linkRegex = new RegExp(
          `href="(/country-commercial-guides/${escapedSlug}-[a-z0-9-]+)"`,
          "gi"
        );
        let match: RegExpExecArray | null;
        while ((match = linkRegex.exec(html)) !== null) {
          discovered.add(`https://www.trade.gov${match[1]}`);
        }
        if (discovered.size >= 4) break;
      } catch {
        // try next seed
      }
    }
    return [...discovered];
  })();

  ccgChapterCache.set(slug, loader);
  return loader;
}

function selectTradeGovChaptersForSection(
  chapters: string[],
  countryName: string,
  section?: ClaimSection
): SearchHit[] {
  const preferredSuffixesBySection: Record<ClaimSection, string[]> = {
    demand: [
      "market-opportunities",
      "market-challenges",
      "agribusiness",
      "agricultural",
      "food",
      "market-overview",
    ],
    competitors: [
      "market-challenges",
      "market-entry-strategy",
      "selling-factors-and-techniques",
      "market-opportunities",
    ],
    requirements: [
      "import-requirements-and-documentation",
      "customs-regulations",
      "import-tariffs",
      "trade-standards",
      "prohibited-restricted-imports",
      "labeling",
    ],
    buyers: [
      "distribution-and-sales-channels",
      "market-entry-strategy",
      "selling-factors-and-techniques",
      "establishing-an-office",
      "market-opportunities",
    ],
  };

  const priorities = section
    ? preferredSuffixesBySection[section]
    : preferredSuffixesBySection.requirements;

  const ranked = [...chapters].sort((a, b) => {
    const aIdx = priorities.findIndex((s) => a.includes(s));
    const bIdx = priorities.findIndex((s) => b.includes(s));
    const aScore = aIdx === -1 ? 99 : aIdx;
    const bScore = bIdx === -1 ? 99 : bIdx;
    return aScore - bScore;
  });

  return ranked.slice(0, 3).map((url) => {
    const chapterSlug = url.split("/").pop() ?? "";
    const niceChapter = chapterSlug
      .replace(`${toCountrySlug(countryName)}-`, "")
      .replace(/-/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
    return {
      url,
      title: `International Trade Administration (trade.gov) — ${countryName}: ${niceChapter}`,
      snippet: `Official U.S. Commercial Service trade guide for ${countryName} (${niceChapter}).`,
    };
  });
}

async function resolveMsnArticleHit(
  msnUrl: string,
  fallbackTitle: string,
  fallbackSnippet: string
): Promise<SearchHit | null> {
  const match = msnUrl.match(/msn\.com\/([a-z]{2}-[a-z]{2})\/[^/]+\/[^/]+\/ar-([A-Za-z0-9]+)/i);
  if (!match) return null;
  const [, locale, articleId] = match;
  const detailUrl = `https://assets.msn.com/content/view/v2/Detail/${locale}/${articleId}`;
  try {
    const res = await fetch(detailUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; MarketLens/1.0)" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      title?: string;
      abstract?: string;
      sourceHref?: string;
      provider?: { name?: string };
    };
    const title = data.title?.trim() || fallbackTitle;
    const provider = data.provider?.name?.trim();
    const displayTitle = provider ? `${title} — ${provider}` : title;
    const snippet = data.abstract?.trim() || fallbackSnippet;
    if (data.sourceHref && isUsefulPublicUrl(data.sourceHref)) {
      return {
        url: data.sourceHref,
        title: displayTitle,
        snippet,
        msnFallbackUrl: detailUrl,
      };
    }
    return {
      url: detailUrl,
      title: displayTitle,
      snippet,
    };
  } catch {
    return null;
  }
}

async function queryBingNewsRss(query: string): Promise<SearchHit[]> {
  const endpoint = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`;
  try {
    const res = await fetch(endpoint, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; MarketLens/1.0)",
        Accept: "application/rss+xml, application/xml, text/xml",
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const rawHits: Array<{ url: string; title: string; snippet: string }> = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
    let match: RegExpExecArray | null;
    while ((match = itemRegex.exec(xml)) !== null) {
      const block = match[1];
      const title = decodeXmlEntities(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "");
      const rawLink = decodeXmlEntities(block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? "");
      const snippet = decodeXmlEntities(block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? "");
      let targetUrl = rawLink;
      try {
        const parsed = new URL(rawLink);
        const unwrapped = parsed.searchParams.get("url");
        if (unwrapped) targetUrl = unwrapped;
      } catch {
        // keep rawLink
      }
      if (targetUrl && isUsefulPublicUrl(targetUrl)) {
        rawHits.push({ url: targetUrl, title: title || targetUrl, snippet });
      }
    }

    const resolved = await Promise.all(
      rawHits.slice(0, 5).map(async (hit): Promise<SearchHit | null> => {
        if (hit.url.includes("msn.com/")) {
          const msnHit = await resolveMsnArticleHit(hit.url, hit.title, hit.snippet);
          if (msnHit) return msnHit;
          return null;
        }
        return hit;
      })
    );

    return resolved.filter((h): h is SearchHit => h !== null);
  } catch {
    return [];
  }
}

async function queryWikipediaSearch(query: string): Promise<SearchHit[]> {
  const endpoint = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=3&format=json`;
  try {
    const res = await fetch(endpoint, {
      headers: {
        "User-Agent": "MarketLensResearchBot/1.0 (export-intelligence; contact@marketlens.local)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      query?: { search?: Array<{ title?: string; snippet?: string }> };
    };
    const items = json.query?.search ?? [];
    return items
      .filter((item) => Boolean(item.title))
      .map((item) => {
        const title = item.title!;
        const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(
          title.replace(/\s+/g, "_")
        )}`;
        return {
          url,
          title: `${title} — Wikipedia`,
          snippet: decodeXmlEntities(item.snippet ?? ""),
        };
      });
  } catch {
    return [];
  }
}

function selectRelevantExcerpt(
  fullText: string,
  keywords: string[],
  maxChars = 4400
): string {
  if (fullText.length <= maxChars) return fullText;

  const paragraphs = fullText
    .split(/\n{1,2}/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 45);

  if (paragraphs.length === 0) {
    return fullText.slice(0, maxChars);
  }

  const normalizedKeywords = keywords
    .flatMap((k) => k.toLowerCase().split(/\s+/))
    .filter((w) => w.length >= 3);

  const scored = paragraphs.map((p, index) => {
    const lower = p.toLowerCase();
    let score = index < 4 ? 1.5 : 0;
    for (const kw of normalizedKeywords) {
      if (lower.includes(kw)) score += 2;
    }
    if (
      /\d+%|\$\d|\d{4}|export|import|trade|tariff|customs|certification|certificate|labeling|distributor|retail|buyer|market|demand|duty|halal|food/i.test(
        p
      )
    ) {
      score += 1.8;
    }
    return { index, text: p, score };
  });

  scored.sort((a, b) => b.score - a.score || a.index - b.index);

  const chosen: Array<{ index: number; text: string }> = [];
  let used = 0;
  for (const item of scored) {
    if (used + item.text.length + 2 > maxChars) {
      if (chosen.length === 0) {
        chosen.push({ index: item.index, text: item.text.slice(0, maxChars) });
      }
      continue;
    }
    chosen.push({ index: item.index, text: item.text });
    used += item.text.length + 2;
    if (used >= maxChars * 0.92) break;
  }

  chosen.sort((a, b) => a.index - b.index);
  return chosen.map((c) => c.text).join("\n\n");
}

export async function searchAndFetchLiveSources(
  queries: string[],
  options: {
    maxPages?: number;
    cache?: PageCache;
    keywords?: string[];
    targetMarket?: string;
    originCountry?: string;
    product?: string;
    section?: ClaimSection;
  } = {}
): Promise<LiveWebSource[]> {
  const maxPages = options.maxPages ?? 4;
  const cache = options.cache ?? createPageCache();
  const seenUrls = new Set<string>();
  const candidates: SearchHit[] = [];

  const pushHit = (hit: SearchHit) => {
    if (!seenUrls.has(hit.url)) {
      seenUrls.add(hit.url);
      candidates.push(hit);
    }
  };

  // Run official trade.gov guide lookup + Bing News RSS + Wikipedia concurrently
  const [targetChapters, newsArrays, wikiHits] = await Promise.all([
    options.targetMarket
      ? discoverTradeGovChapters(options.targetMarket)
      : Promise.resolve([]),
    Promise.all(queries.slice(0, 2).map((q) => queryBingNewsRss(q))),
    options.product
      ? queryWikipediaSearch(`${options.product} trade ${options.targetMarket ?? ""}`)
      : Promise.resolve([]),
  ]);

  if (targetChapters.length > 0 && options.targetMarket) {
    for (const hit of selectTradeGovChaptersForSection(
      targetChapters,
      options.targetMarket,
      options.section
    )) {
      pushHit(hit);
    }
  }

  for (const hits of newsArrays) {
    for (const hit of hits) {
      pushHit(hit);
    }
  }

  for (const hit of wikiHits.slice(0, 2)) {
    pushHit(hit);
  }

  const excerptKeywords = options.keywords ?? queries;
  const pool = candidates.slice(0, Math.min(candidates.length, maxPages * 2 + 2));

  const fetched = await Promise.all(
    pool.map(async (hit): Promise<LiveWebSource | null> => {
      let page = await fetchPage(hit.url, cache);
      let resolvedUrl = page.ok ? page.finalUrl || hit.url : hit.url;

      if ((!page.ok || page.text.length < 220) && hit.msnFallbackUrl) {
        const msnPage = await fetchPage(hit.msnFallbackUrl, cache);
        if (msnPage.ok && msnPage.text.length >= 220) {
          page = msnPage;
          resolvedUrl = msnPage.finalUrl || hit.msnFallbackUrl;
        }
      }

      if (!page.ok || !page.text || page.text.length < 220) {
        return null;
      }

      const excerpt = selectRelevantExcerpt(page.text, excerptKeywords, 4400);
      return {
        url: resolvedUrl,
        title: hit.title,
        snippet: hit.snippet,
        excerpt,
      };
    })
  );

  const valid = fetched
    .filter((x): x is LiveWebSource => x !== null)
    .slice(0, maxPages);

  logger.info("webSearch", "Live server web search fallback fetched pages", {
    section: options.section,
    queryCount: queries.length,
    candidateCount: candidates.length,
    fetchedCount: valid.length,
  });
  return valid;
}
