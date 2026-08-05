const FEEDS = [
  { source: "24Victoria", url: "https://24victoria.dk/ai-nyheder/feed/", danish: true, weight: 8 },
  { source: "Computerworld", url: "https://www.computerworld.dk/rss/all", danish: true, weight: 10 },
  { source: "Version2", url: "https://www.version2.dk/rss", danish: true, weight: 10 },
  { source: "Mobilsiden", url: "https://mobilsiden.dk/feed/", danish: true, weight: 6 },
  { source: "DR", url: "https://www.dr.dk/nyheder/service/feeds/viden", danish: true, weight: 10 },
  { source: "Ingeniøren", url: "https://ing.dk/rss", danish: true, weight: 9 },
  { source: "TechCrunch", url: "https://techcrunch.com/category/artificial-intelligence/feed/", danish: false, weight: 8 },
  { source: "The Verge", url: "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml", danish: false, weight: 8 },
  { source: "BBC", url: "https://feeds.bbci.co.uk/news/technology/rss.xml", danish: false, weight: 10 },
  { source: "The Guardian", url: "https://www.theguardian.com/technology/artificialintelligenceai/rss", danish: false, weight: 9 }
];

// Højst to historier pr. kilde, men ellers så mange relevante historier som muligt.
const MAX_RESULTS = FEEDS.length * 2;
const CACHE_VERSION = "v3";

const AI_TERMS = /\b(ai|agi|chatgpt|openai|anthropic|claude|gemini|copilot|deepseek|grok|llm|kunstig intelligens|sprogmodel|maskinlæring|machine learning|artificial intelligence|neural|nvidia)\b/i;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/api/news") {
      if (request.method !== "GET") {
        return json({ error: "Metoden understøttes ikke" }, 405);
      }

      const cache = caches.default;
      const cacheKey = new Request(`${url.origin}/api/news?cache=${CACHE_VERSION}`, request);
      const cached = await cache.match(cacheKey);
      if (cached) return cached;

      try {
        const items = await collectNews();
        const response = json({
          updatedAt: new Date().toISOString(),
          count: items.length,
          items
        });
        response.headers.set("Cache-Control", "public, max-age=300, s-maxage=3600");
        ctx.waitUntil(cache.put(cacheKey, response.clone()));
        return response;
      } catch (error) {
        return json({
          error: "Nyhederne kunne ikke hentes lige nu.",
          detail: String(error?.message || error)
        }, 502);
      }
    }

    return env.ASSETS.fetch(request);
  }
};

async function collectNews() {
  const settled = await Promise.allSettled(FEEDS.map(fetchFeed));
  const all = settled
    .filter((result) => result.status === "fulfilled")
    .flatMap((result) => result.value)
    .filter((item) => item.title && item.url && item.publishedAt)
    .filter((item) => AI_TERMS.test(`${item.title} ${item.summary}`));

  const unique = deduplicate(all);
  const now = Date.now();
  let recent = unique.filter((item) => now - Date.parse(item.publishedAt) <= 24 * 60 * 60 * 1000);
  if (recent.length < 3) {
    const fallback = unique.filter((item) => {
      const age = now - Date.parse(item.publishedAt);
      return age > 24 * 60 * 60 * 1000 && age <= 48 * 60 * 60 * 1000;
    });
    recent.push(...fallback.slice(0, 3 - recent.length));
  }

  recent.forEach((item) => {
    const ageHours = Math.max(0, (now - Date.parse(item.publishedAt)) / 36e5);
    item.score = item.weight + (item.danish ? 12 : 0) + Math.max(0, 12 - ageHours / 2) + significance(item);
  });
  recent.sort((a, b) => b.score - a.score);

  const selected = [];
  const perSource = new Map();
  const danish = recent.filter((item) => item.danish);

  // Sørg for dansk dækning uden at skubbe en større international historie ud.
  for (const item of danish.slice(0, 2)) addIfUseful(selected, perSource, item, MAX_RESULTS);
  for (const item of recent) {
    if (selected.some((chosen) => chosen.url === item.url)) continue;
    addIfUseful(selected, perSource, item, MAX_RESULTS);
  }

  return selected.slice(0, MAX_RESULTS).map(({ score, weight, ...item }) => ({
    ...item,
    summary: buildSummary(item)
  }));
}

async function fetchFeed(feed) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await fetch(feed.url, {
      headers: { "User-Agent": "AI-Nyhedsoverblik/1.0 (+public news reader)" },
      signal: controller.signal,
      cf: { cacheTtl: 900, cacheEverything: true }
    });
    if (!response.ok) throw new Error(`${feed.source}: ${response.status}`);
    const xml = await response.text();
    return parseFeed(xml, feed);
  } finally {
    clearTimeout(timeout);
  }
}

function parseFeed(xml, feed) {
  const blocks = [
    ...(xml.match(/<item\b[\s\S]*?<\/item>/gi) || []),
    ...(xml.match(/<entry\b[\s\S]*?<\/entry>/gi) || [])
  ];

  return blocks.slice(0, 20).map((block) => {
    const title = clean(readTag(block, "title"));
    const summary = clean(
      readTag(block, "description") ||
      readTag(block, "summary") ||
      readTag(block, "content:encoded") ||
      readTag(block, "content")
    );
    const rawDate = readTag(block, "pubDate") || readTag(block, "published") || readTag(block, "updated") || readTag(block, "dc:date");
    const published = new Date(clean(rawDate));
    const url = extractLink(block);

    return {
      title,
      summary: truncate(summary, 430),
      url: validArticleUrl(url),
      source: feed.source,
      danish: feed.danish,
      weight: feed.weight,
      publishedAt: Number.isNaN(published.getTime()) ? null : published.toISOString()
    };
  });
}

function readTag(block, name) {
  const escaped = name.replace(":", "\\:");
  const match = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i"));
  return match?.[1] || "";
}

function extractLink(block) {
  const textLink = clean(readTag(block, "link"));
  if (/^https?:\/\//i.test(textLink)) return textLink;
  const alternate = block.match(/<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*>/i);
  if (alternate) return decodeEntities(alternate[1]);
  const anyHref = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/i);
  return anyHref ? decodeEntities(anyHref[1]) : "";
}

function clean(value) {
  return decodeEntities(String(value || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim());
}

function decodeEntities(value) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return String(value || "").replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] === "#") {
      const hex = entity[1]?.toLowerCase() === "x";
      const code = parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return named[entity.toLowerCase()] ?? match;
  });
}

function validArticleUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function deduplicate(items) {
  const seenUrls = new Set();
  const seenTitles = new Set();
  return items.filter((item) => {
    const urlKey = item.url.replace(/[?#].*$/, "").replace(/\/$/, "").toLowerCase();
    const titleKey = item.title.toLowerCase().replace(/[^a-z0-9æøå]+/g, " ").trim();
    if (!urlKey || !titleKey || seenUrls.has(urlKey) || seenTitles.has(titleKey)) return false;
    seenUrls.add(urlKey);
    seenTitles.add(titleKey);
    return true;
  });
}

function significance(item) {
  const text = `${item.title} ${item.summary}`;
  let score = 0;
  if (/lancer|launch|release|annoncer|introduc|aftale|regul|lov|forbud|sikkerhed|security|milliard|billion|opkøb|acqui/i.test(text)) score += 7;
  if (/openai|anthropic|google|microsoft|meta|apple|nvidia|eu|regering/i.test(text)) score += 5;
  if (/analyse|guide|tips|rabat|sponsor|podcast/i.test(text)) score -= 4;
  return score;
}

function addIfUseful(selected, perSource, item, limit) {
  if (selected.length >= limit) return;
  const count = perSource.get(item.source) || 0;
  if (count >= 2) return;
  selected.push(item);
  perSource.set(item.source, count + 1);
}

function buildSummary(item) {
  const base = item.summary || `${item.source} beskriver en ny udvikling inden for kunstig intelligens.`;
  const text = `${item.title} ${base}`;
  let why = "Nyheden er vigtig, fordi den viser, hvordan AI påvirker teknologi, virksomheder og samfund.";
  if (/sikkerhed|security|cyber|misbrug|risiko|risk/i.test(text)) {
    why = "Nyheden er vigtig, fordi den handler om sikkerhed, kontrol og de konkrete risici ved AI.";
  } else if (/lov|regul|eu|regering|myndighed|court|domstol/i.test(text)) {
    why = "Nyheden er vigtig, fordi nye regler og myndighedskrav kan ændre, hvordan AI må udvikles og bruges.";
  } else if (/lancer|launch|release|model|chatgpt|claude|gemini/i.test(text)) {
    why = "Nyheden er vigtig, fordi nye AI-produkter og modeller hurtigt kan ændre mulighederne for brugere og virksomheder.";
  } else if (/milliard|billion|invest|opkøb|acqui|aftale/i.test(text)) {
    why = "Nyheden er vigtig, fordi store investeringer og aftaler påvirker konkurrencen og retningen for AI-branchen.";
  }
  return truncate(`${base} ${why}`, 600);
}

function truncate(value, max) {
  if (!value || value.length <= max) return value || "";
  return `${value.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
