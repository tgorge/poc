import { v4 as uuidv4 } from "uuid";
import { uploadToR2 } from "./r2";
import { fetchWithProxy } from "./proxy";
import { addImage, updateJob, getJob, type StoredImage } from "./store";
import { type DiscoveredImage } from "./scraper";

const SUPPORTED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
  "image/svg+xml",
  "image/bmp",
  "image/tiff",
]);

function getContentType(url: string, headers: Headers): string {
  const ct = headers.get("content-type") || "";
  if (SUPPORTED_TYPES.has(ct.split(";")[0])) {
    return ct.split(";")[0];
  }
  // Infer from URL
  const ext = url.split("?")[0].split(".").pop()?.toLowerCase();
  const extMap: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    avif: "image/avif",
    gif: "image/gif",
    svg: "image/svg+xml",
    bmp: "image/bmp",
    tiff: "image/tiff",
  };
  return extMap[ext || ""] || "image/jpeg";
}

function getExtension(contentType: string): string {
  const map: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/avif": "avif",
    "image/gif": "gif",
    "image/svg+xml": "svg",
    "image/bmp": "bmp",
    "image/tiff": "tiff",
  };
  return map[contentType] || "jpg";
}

/**
 * Get image dimensions from buffer using a simple header parser.
 * Avoids sharp dependency for dimension detection.
 */
function getImageDimensions(
  buffer: Buffer,
  contentType: string
): { width: number; height: number } {
  try {
    if (contentType === "image/png") {
      if (buffer.length >= 24 && buffer[0] === 0x89 && buffer[1] === 0x50) {
        return {
          width: buffer.readUInt32BE(16),
          height: buffer.readUInt32BE(20),
        };
      }
    }

    if (contentType === "image/jpeg") {
      let offset = 2;
      while (offset < buffer.length - 1) {
        if (buffer[offset] !== 0xff) break;
        const marker = buffer[offset + 1];
        if (marker === 0xc0 || marker === 0xc2) {
          if (offset + 9 < buffer.length) {
            return {
              height: buffer.readUInt16BE(offset + 5),
              width: buffer.readUInt16BE(offset + 7),
            };
          }
        }
        if (marker === 0xd9 || marker === 0xda) break;
        const segLen = buffer.readUInt16BE(offset + 2);
        offset += 2 + segLen;
      }
    }

    if (contentType === "image/gif") {
      if (buffer.length >= 10) {
        return {
          width: buffer.readUInt16LE(6),
          height: buffer.readUInt16LE(8),
        };
      }
    }

    if (contentType === "image/webp") {
      if (buffer.length >= 30 && buffer.toString("ascii", 0, 4) === "RIFF") {
        // VP8 format
        if (buffer.toString("ascii", 12, 16) === "VP8 ") {
          const w = buffer.readUInt16LE(26) & 0x3fff;
          const h = buffer.readUInt16LE(28) & 0x3fff;
          return { width: w, height: h };
        }
        // VP8L format
        if (buffer.toString("ascii", 12, 16) === "VP8L") {
          const bits = buffer.readUInt32LE(21);
          return {
            width: (bits & 0x3fff) + 1,
            height: ((bits >> 14) & 0x3fff) + 1,
          };
        }
      }
    }
  } catch {
    // Fall through
  }
  return { width: 0, height: 0 };
}

/**
 * Generate a thumbnail by just storing the original.
 * In production, use sharp or Cloudflare Image Resizing.
 */
async function generateThumbnail(
  buffer: Buffer,
  jobId: string,
  imageId: string,
  contentType: string
): Promise<string> {
  const ext = getExtension(contentType);
  const thumbKey = `${jobId}/thumbs/${imageId}.${ext}`;

  try {
    // Try to use sharp for real thumbnail generation
    const sharp = (await import("sharp")).default;
    const thumbBuffer = await sharp(buffer)
      .resize(400, 400, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
    return await uploadToR2(thumbKey.replace(`.${ext}`, ".jpg"), thumbBuffer, "image/jpeg");
  } catch {
    // Fallback: store original as thumbnail
    return await uploadToR2(thumbKey, buffer, contentType);
  }
}

/**
 * Download a single image, upload to R2, and store metadata.
 */
export async function downloadAndStoreImage(
  discovered: DiscoveredImage,
  jobId: string,
  minWidth: number,
  minHeight: number
): Promise<StoredImage | null> {
  try {
    const response = await fetchWithProxy(discovered.src, { timeout: 30000 });
    if (!response.ok) return null;

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Skip tiny files (< 1KB likely tracking pixels)
    if (buffer.length < 1024) return null;

    const contentType = getContentType(discovered.src, response.headers);
    if (!SUPPORTED_TYPES.has(contentType)) return null;

    const { width, height } = getImageDimensions(buffer, contentType);

    // Filter by dimensions if known
    if (width > 0 && height > 0) {
      if (width < minWidth || height < minHeight) return null;
    }

    const imageId = uuidv4();
    const ext = getExtension(contentType);
    const filename = `${imageId}.${ext}`;
    const fullKey = `${jobId}/full/${filename}`;

    // Upload full image and thumbnail in parallel
    const [storedUrl, thumbnailUrl] = await Promise.all([
      uploadToR2(fullKey, buffer, contentType),
      generateThumbnail(buffer, jobId, imageId, contentType),
    ]);

    const stored: StoredImage = {
      id: imageId,
      jobId,
      originalUrl: discovered.src,
      storedUrl,
      thumbnailUrl,
      filename,
      contentType,
      width,
      height,
      fileSize: buffer.length,
      alt: discovered.alt,
      sourcePage: discovered.sourcePage,
      createdAt: new Date().toISOString(),
    };

    addImage(stored);
    return stored;
  } catch {
    return null;
  }
}

/**
 * Process a batch of discovered images with concurrency control.
 */
export async function processImageBatch(
  images: DiscoveredImage[],
  jobId: string,
  minWidth: number,
  minHeight: number,
  concurrency = 5
): Promise<void> {
  let index = 0;
  let downloaded = 0;
  let failed = 0;

  async function worker() {
    while (index < images.length) {
      const current = index++;
      const img = images[current];

      const result = await downloadAndStoreImage(img, jobId, minWidth, minHeight);
      if (result) {
        downloaded++;
      } else {
        failed++;
      }

      // Update job progress
      updateJob(jobId, {
        imagesDownloaded: downloaded,
        imagesFailed: failed,
      });
    }
  }

  // Spawn workers
  const workers: Promise<void>[] = [];
  for (let i = 0; i < Math.min(concurrency, images.length); i++) {
    workers.push(worker());
  }

  await Promise.all(workers);
}
