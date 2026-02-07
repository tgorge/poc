"use client";

import { useEffect, useState, useRef } from "react";
import type { ScrapeJob, StoredImage } from "@/lib/store";
import ImageCard from "./ImageCard";

interface JobProgressProps {
  jobId: string;
}

export default function JobProgress({ jobId }: JobProgressProps) {
  const [job, setJob] = useState<ScrapeJob | null>(null);
  const [images, setImages] = useState<StoredImage[]>([]);
  const eventSourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    const es = new EventSource(`/api/scrape/progress?jobId=${jobId}`);
    eventSourceRef.current = es;

    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === "job_update") {
          setJob(data.job);
        } else if (data.type === "image_added") {
          setImages((prev) => [data.image, ...prev]);
        }
      } catch {
        // Parse error, skip
      }
    };

    es.onerror = () => {
      // Fetch final state
      fetch(`/api/scrape?jobId=${jobId}`)
        .then((r) => r.json())
        .then(setJob)
        .catch(() => {});
      fetch(`/api/images?jobId=${jobId}`)
        .then((r) => r.json())
        .then((data) => setImages(data.images || []))
        .catch(() => {});
      es.close();
    };

    return () => {
      es.close();
    };
  }, [jobId]);

  if (!job) {
    return (
      <div className="animate-pulse text-neutral-400 text-sm py-4">
        Connecting...
      </div>
    );
  }

  const statusColors: Record<string, string> = {
    pending: "text-yellow-400",
    discovering: "text-blue-400",
    downloading: "text-blue-400",
    completed: "text-green-400",
    failed: "text-red-400",
  };

  const statusLabels: Record<string, string> = {
    pending: "Starting...",
    discovering: "Discovering pages...",
    downloading: "Downloading images...",
    completed: "Complete",
    failed: "Failed",
  };

  const progress =
    job.imagesFound > 0
      ? ((job.imagesDownloaded + job.imagesFailed) / job.imagesFound) * 100
      : job.pagesFound > 0
        ? (job.pagesScanned / job.pagesFound) * 100
        : 0;

  return (
    <div className="border border-neutral-800 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 bg-neutral-900/50 border-b border-neutral-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className={`text-sm font-medium ${statusColors[job.status]}`}>
              {statusLabels[job.status]}
            </span>
            <span className="text-xs text-neutral-500 truncate max-w-md">
              {job.url}
            </span>
          </div>
          {job.status !== "completed" && job.status !== "failed" && (
            <svg className="animate-spin h-4 w-4 text-blue-400" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
          )}
        </div>

        {/* Progress bar */}
        {(job.status === "discovering" || job.status === "downloading") && (
          <div className="mt-2 h-1.5 bg-neutral-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-500 rounded-full transition-all duration-500 ease-out"
              style={{ width: `${Math.min(progress, 100)}%` }}
            />
          </div>
        )}

        {/* Stats */}
        <div className="mt-2 flex gap-4 text-xs text-neutral-400">
          <span>
            Pages: {job.pagesScanned}/{job.pagesFound || "?"}
          </span>
          <span>
            Images found: {job.imagesFound}
          </span>
          <span>
            Downloaded: {job.imagesDownloaded}
          </span>
          {job.imagesFailed > 0 && (
            <span className="text-red-400">
              Failed: {job.imagesFailed}
            </span>
          )}
        </div>

        {job.error && (
          <div className="mt-2 text-xs text-red-400">{job.error}</div>
        )}
      </div>

      {/* Images grid */}
      {images.length > 0 && (
        <div className="p-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {images.map((image) => (
            <ImageCard key={image.id} image={image} />
          ))}
        </div>
      )}
    </div>
  );
}
