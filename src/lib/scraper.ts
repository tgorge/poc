import * as cheerio from "cheerio";
import { fetchWithProxy } from "./proxy";

export interface DiscoveredImage {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  sourcePage: string;
}

/**
 * Fetch and parse XML sitemap to get all page URLs.
 */
export async function parseSitemap(sitemapUrl: string): Promise<string[]> {
  const response = await fetchWithProxy(sitemapUrl);
  const text = await response.text();
  const urls: string[] = [];

  // Check if it's a sitemap index (contains other sitemaps)
  const sitemapIndexMatches = text.match(/<sitemap>[\s\S]*?<loc>(.*?)<\/loc>[\s\S]*?<\/sitemap>/g);
  if (sitemapIndexMatches) {
    const childSitemapUrls: string[] = [];
    for (const match of sitemapIndexMatches) {
      const locMatch = match.match(/<loc>(.*?)<\/loc>/);
      if (locMatch) {
        childSitemapUrls.push(locMatch[1].trim());
      }
    }
    // Recursively parse child sitemaps
    const results = await Promise.allSettled(
      childSitemapUrls.map((url) => parseSitemap(url))
    );
    for (const result of results) {
      if (result.status === "fulfilled") {
        urls.push(...result.value);
      }
    }
    return urls;
  }

  // Regular sitemap - extract URLs
  const urlMatches = text.match(/<url>[\s\S]*?<loc>(.*?)<\/loc>[\s\S]*?<\/url>/g);
  if (urlMatches) {
    for (const match of urlMatches) {
      const locMatch = match.match(/<loc>(.*?)<\/loc>/);
      if (locMatch) {
        urls.push(locMatch[1].trim());
      }
    }
  }

  return urls;
}

/**
 * Try to discover sitemap URL from robots.txt or common locations.
 */
export async function discoverSitemap(baseUrl: string): Promise<string[]> {
  const origin = new URL(baseUrl).origin;
  const candidates = [
    `${origin}/sitemap.xml`,
    `${origin}/sitemap_index.xml`,
    `${origin}/sitemap/sitemap.xml`,
  ];

  // Check robots.txt first
  try {
    const robotsResponse = await fetchWithProxy(`${origin}/robots.txt`);
    const robotsText = await robotsResponse.text();
    const sitemapMatches = robotsText.match(/Sitemap:\s*(.+)/gi);
    if (sitemapMatches) {
      for (const match of sitemapMatches) {
        const url = match.replace(/Sitemap:\s*/i, "").trim();
        if (!candidates.includes(url)) {
          candidates.unshift(url);
        }
      }
    }
  } catch {
    // robots.txt not available, continue
  }

  for (const candidate of candidates) {
    try {
      const resp = await fetchWithProxy(candidate, { timeout: 10000 });
      if (resp.ok) {
        const text = await resp.text();
        if (text.includes("<urlset") || text.includes("<sitemapindex")) {
          return await parseSitemap(candidate);
        }
      }
    } catch {
      continue;
    }
  }

  return [];
}

/**
 * Extract all image URLs from a single HTML page.
 */
export async function extractImagesFromPage(
  pageUrl: string
): Promise<DiscoveredImage[]> {
  const response = await fetchWithProxy(pageUrl);
  const html = await response.text();
  const $ = cheerio.load(html);
  const images: DiscoveredImage[] = [];
  const seen = new Set<string>();
  const origin = new URL(pageUrl).origin;

  function resolveUrl(src: string): string | null {
    if (!src || src.startsWith("data:")) return null;
    try {
      if (src.startsWith("//")) return `https:${src}`;
      if (src.startsWith("/")) return `${origin}${src}`;
      if (src.startsWith("http")) return src;
      return new URL(src, pageUrl).href;
    } catch {
      return null;
    }
  }

  // Get highest resolution source from srcset
  function getBestSrcFromSrcset(srcset: string): string | null {
    if (!srcset) return null;
    const candidates = srcset.split(",").map((s) => s.trim());
    let best: { url: string; size: number } | null = null;

    for (const candidate of candidates) {
      const parts = candidate.split(/\s+/);
      const url = parts[0];
      const descriptor = parts[1] || "1x";
      let size = 1;

      if (descriptor.endsWith("w")) {
        size = parseInt(descriptor);
      } else if (descriptor.endsWith("x")) {
        size = parseFloat(descriptor) * 1000;
      }

      if (!best || size > best.size) {
        best = { url, size };
      }
    }

    return best ? resolveUrl(best.url) : null;
  }

  // Process <img> tags
  $("img").each((_, el) => {
    const $el = $(el);
    const srcset = $el.attr("srcset") || "";
    const dataSrcset = $el.attr("data-srcset") || "";
    const src = $el.attr("src") || "";
    const dataSrc = $el.attr("data-src") || "";
    const alt = $el.attr("alt") || "";
    const width = parseInt($el.attr("width") || "0");
    const height = parseInt($el.attr("height") || "0");

    // Prefer highest resolution: srcset > data-srcset > data-src > src
    const bestUrl =
      getBestSrcFromSrcset(srcset) ||
      getBestSrcFromSrcset(dataSrcset) ||
      resolveUrl(dataSrc) ||
      resolveUrl(src);

    if (bestUrl && !seen.has(bestUrl)) {
      seen.add(bestUrl);
      images.push({
        src: bestUrl,
        alt,
        width: width || undefined,
        height: height || undefined,
        sourcePage: pageUrl,
      });
    }
  });

  // Process <picture> <source> tags
  $("picture source").each((_, el) => {
    const $el = $(el);
    const srcset = $el.attr("srcset") || "";
    const bestUrl = getBestSrcFromSrcset(srcset);
    if (bestUrl && !seen.has(bestUrl)) {
      seen.add(bestUrl);
      images.push({
        src: bestUrl,
        alt: "",
        sourcePage: pageUrl,
      });
    }
  });

  // Process CSS background images
  $("[style]").each((_, el) => {
    const style = $(el).attr("style") || "";
    const bgMatches = style.match(/url\(['"]?(.*?)['"]?\)/g);
    if (bgMatches) {
      for (const match of bgMatches) {
        const url = match.replace(/url\(['"]?/, "").replace(/['"]?\)/, "");
        const resolved = resolveUrl(url);
        if (resolved && !seen.has(resolved)) {
          seen.add(resolved);
          images.push({
            src: resolved,
            alt: "",
            sourcePage: pageUrl,
          });
        }
      }
    }
  });

  // Process Open Graph / meta images
  $('meta[property="og:image"], meta[name="twitter:image"]').each((_, el) => {
    const content = $(el).attr("content") || "";
    const resolved = resolveUrl(content);
    if (resolved && !seen.has(resolved)) {
      seen.add(resolved);
      images.push({
        src: resolved,
        alt: "Meta image",
        sourcePage: pageUrl,
      });
    }
  });

  return images;
}

/**
 * Filter images by minimum dimensions or file size.
 * Skip tiny icons, tracking pixels, etc.
 */
export function filterImages(
  images: DiscoveredImage[],
  minWidth = 100,
  minHeight = 100
): DiscoveredImage[] {
  return images.filter((img) => {
    // Skip known tracking/tiny images
    const src = img.src.toLowerCase();
    if (
      src.includes("pixel") ||
      src.includes("tracking") ||
      src.includes("beacon") ||
      src.includes("spacer") ||
      src.includes(".gif") && (img.width === 1 || img.height === 1) ||
      src.includes("data:image")
    ) {
      return false;
    }

    // If we know dimensions, filter small images
    if (img.width && img.height) {
      return img.width >= minWidth && img.height >= minHeight;
    }

    // Keep if we don't know dimensions (will check after download)
    return true;
  });
}

/**
 * Crawl pages by following links from the base URL.
 * Used as fallback when no sitemap is available.
 */
export async function crawlForPages(
  baseUrl: string,
  maxPages = 50
): Promise<string[]> {
  const origin = new URL(baseUrl).origin;
  const visited = new Set<string>();
  const queue: string[] = [baseUrl];
  const pages: string[] = [];

  while (queue.length > 0 && pages.length < maxPages) {
    const url = queue.shift()!;
    if (visited.has(url)) continue;
    visited.add(url);
    pages.push(url);

    try {
      const response = await fetchWithProxy(url, { timeout: 15000 });
      const html = await response.text();
      const $ = cheerio.load(html);

      $("a[href]").each((_, el) => {
        const href = $(el).attr("href") || "";
        let resolved: string;
        try {
          if (href.startsWith("/")) {
            resolved = `${origin}${href}`;
          } else if (href.startsWith("http")) {
            resolved = href;
          } else {
            return;
          }
        } catch {
          return;
        }

        // Only follow same-origin links
        if (
          resolved.startsWith(origin) &&
          !visited.has(resolved) &&
          !resolved.includes("#") &&
          !resolved.match(/\.(pdf|zip|tar|gz|mp4|mp3|avi|mov)$/i)
        ) {
          queue.push(resolved);
        }
      });
    } catch {
      // Page failed to load, continue
    }
  }

  return pages;
}
