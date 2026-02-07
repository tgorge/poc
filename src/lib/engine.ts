import { v4 as uuidv4 } from "uuid";
import {
  discoverSitemap,
  crawlForPages,
  extractImagesFromPage,
  filterImages,
  type DiscoveredImage,
} from "./scraper";
import { processImageBatch } from "./downloader";
import { createJob, updateJob } from "./store";

export interface ScrapeOptions {
  url: string;
  maxPages?: number;
  minWidth?: number;
  minHeight?: number;
  useSitemap?: boolean;
  concurrency?: number;
}

/**
 * Run a full scraping job: discover pages -> extract images -> download & store.
 * This runs asynchronously and updates the job store with progress.
 */
export async function runScrapeJob(options: ScrapeOptions): Promise<string> {
  const jobId = uuidv4();
  const maxPages = options.maxPages || 50;
  const minWidth = options.minWidth || 100;
  const minHeight = options.minHeight || 100;
  const useSitemap = options.useSitemap !== false;
  const concurrency = options.concurrency || 5;

  createJob({
    id: jobId,
    url: options.url,
    status: "pending",
    pagesFound: 0,
    pagesScanned: 0,
    imagesFound: 0,
    imagesDownloaded: 0,
    imagesFailed: 0,
    createdAt: new Date().toISOString(),
    settings: { maxPages, minWidth, minHeight, useSitemap },
  });

  // Run async - don't await
  runJobAsync(jobId, options.url, maxPages, minWidth, minHeight, useSitemap, concurrency);

  return jobId;
}

async function runJobAsync(
  jobId: string,
  url: string,
  maxPages: number,
  minWidth: number,
  minHeight: number,
  useSitemap: boolean,
  concurrency: number
): Promise<void> {
  try {
    updateJob(jobId, { status: "discovering" });

    // Step 1: Discover pages
    let pages: string[] = [];

    if (useSitemap) {
      pages = await discoverSitemap(url);
    }

    if (pages.length === 0) {
      // Fallback to crawling
      pages = await crawlForPages(url, maxPages);
    }

    // Limit pages
    pages = pages.slice(0, maxPages);

    // Ensure the base URL is included
    if (!pages.includes(url)) {
      pages.unshift(url);
    }

    updateJob(jobId, {
      pagesFound: pages.length,
    });

    // Step 2: Extract images from all pages
    updateJob(jobId, { status: "downloading" });
    const allImages: DiscoveredImage[] = [];
    const seenUrls = new Set<string>();

    for (let i = 0; i < pages.length; i++) {
      try {
        const pageImages = await extractImagesFromPage(pages[i]);
        const filtered = filterImages(pageImages, minWidth, minHeight);

        for (const img of filtered) {
          if (!seenUrls.has(img.src)) {
            seenUrls.add(img.src);
            allImages.push(img);
          }
        }

        updateJob(jobId, {
          pagesScanned: i + 1,
          imagesFound: allImages.length,
        });
      } catch {
        // Individual page failure, continue
        updateJob(jobId, { pagesScanned: i + 1 });
      }
    }

    // Step 3: Download and store all images
    if (allImages.length > 0) {
      await processImageBatch(allImages, jobId, minWidth, minHeight, concurrency);
    }

    updateJob(jobId, {
      status: "completed",
      completedAt: new Date().toISOString(),
    });
  } catch (error) {
    updateJob(jobId, {
      status: "failed",
      error: error instanceof Error ? error.message : "Unknown error",
      completedAt: new Date().toISOString(),
    });
  }
}
