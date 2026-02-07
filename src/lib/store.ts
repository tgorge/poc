/**
 * In-memory store for scraping jobs and images.
 * In production, replace with a database (Postgres, D1, etc.)
 */

export interface ScrapeJob {
  id: string;
  url: string;
  status: "pending" | "discovering" | "downloading" | "completed" | "failed";
  pagesFound: number;
  pagesScanned: number;
  imagesFound: number;
  imagesDownloaded: number;
  imagesFailed: number;
  createdAt: string;
  completedAt?: string;
  error?: string;
  settings: {
    maxPages: number;
    minWidth: number;
    minHeight: number;
    useSitemap: boolean;
  };
}

export interface StoredImage {
  id: string;
  jobId: string;
  originalUrl: string;
  storedUrl: string;
  thumbnailUrl: string;
  filename: string;
  contentType: string;
  width: number;
  height: number;
  fileSize: number;
  alt: string;
  sourcePage: string;
  createdAt: string;
}

// In-memory stores (reset on server restart)
const jobs = new Map<string, ScrapeJob>();
const images = new Map<string, StoredImage>();
// jobId -> images
const jobImages = new Map<string, Set<string>>();
// SSE listeners for job progress
const listeners = new Map<string, Set<(data: string) => void>>();

export function createJob(job: ScrapeJob): void {
  jobs.set(job.id, job);
  jobImages.set(job.id, new Set());
}

export function updateJob(id: string, updates: Partial<ScrapeJob>): void {
  const job = jobs.get(id);
  if (job) {
    Object.assign(job, updates);
    // Notify SSE listeners
    notifyListeners(id, JSON.stringify({ type: "job_update", job: { ...job } }));
  }
}

export function getJob(id: string): ScrapeJob | undefined {
  return jobs.get(id);
}

export function getAllJobs(): ScrapeJob[] {
  return Array.from(jobs.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function addImage(image: StoredImage): void {
  images.set(image.id, image);
  const jobSet = jobImages.get(image.jobId);
  if (jobSet) {
    jobSet.add(image.id);
  }
  const job = jobs.get(image.jobId);
  if (job) {
    notifyListeners(
      image.jobId,
      JSON.stringify({ type: "image_added", image })
    );
  }
}

export function getImage(id: string): StoredImage | undefined {
  return images.get(id);
}

export function getJobImages(jobId: string): StoredImage[] {
  const ids = jobImages.get(jobId);
  if (!ids) return [];
  return Array.from(ids)
    .map((id) => images.get(id)!)
    .filter(Boolean)
    .sort((a, b) => b.fileSize - a.fileSize);
}

export function getAllImages(
  page = 1,
  perPage = 50
): { images: StoredImage[]; total: number } {
  const all = Array.from(images.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  const start = (page - 1) * perPage;
  return {
    images: all.slice(start, start + perPage),
    total: all.length,
  };
}

// SSE listener management
export function addListener(
  jobId: string,
  callback: (data: string) => void
): () => void {
  if (!listeners.has(jobId)) {
    listeners.set(jobId, new Set());
  }
  listeners.get(jobId)!.add(callback);
  return () => {
    listeners.get(jobId)?.delete(callback);
  };
}

function notifyListeners(jobId: string, data: string): void {
  const jobListeners = listeners.get(jobId);
  if (jobListeners) {
    for (const listener of jobListeners) {
      listener(data);
    }
  }
}
