"use client";

import { useState, useEffect, useCallback } from "react";
import type { ScrapeJob, StoredImage } from "@/lib/store";
import ImageCard from "./ImageCard";
import ScrapeForm from "./ScrapeForm";
import JobProgress from "./JobProgress";

export default function Dashboard() {
  const [activeJobIds, setActiveJobIds] = useState<string[]>([]);
  const [pastJobs, setPastJobs] = useState<ScrapeJob[]>([]);
  const [galleryImages, setGalleryImages] = useState<StoredImage[]>([]);
  const [totalImages, setTotalImages] = useState(0);
  const [page, setPage] = useState(1);
  const [view, setView] = useState<"gallery" | "jobs">("gallery");
  const [selectedJob, setSelectedJob] = useState<string | null>(null);

  const fetchImages = useCallback(async () => {
    try {
      const url = selectedJob
        ? `/api/images?jobId=${selectedJob}`
        : `/api/images?page=${page}&perPage=50`;
      const res = await fetch(url);
      const data = await res.json();
      setGalleryImages(data.images || []);
      setTotalImages(data.total || 0);
    } catch {
      // Fetch error
    }
  }, [page, selectedJob]);

  const fetchJobs = useCallback(async () => {
    try {
      const res = await fetch("/api/scrape");
      const data = await res.json();
      setPastJobs(data.jobs || []);
    } catch {
      // Fetch error
    }
  }, []);

  useEffect(() => {
    fetchImages();
    fetchJobs();
    const interval = setInterval(() => {
      fetchImages();
      fetchJobs();
    }, 5000);
    return () => clearInterval(interval);
  }, [fetchImages, fetchJobs]);

  const handleJobStarted = (jobId: string) => {
    setActiveJobIds((prev) => [jobId, ...prev]);
    setView("gallery");
  };

  const totalPages = Math.ceil(totalImages / 50);

  return (
    <div className="min-h-screen bg-black text-white">
      {/* Header */}
      <header className="border-b border-neutral-800 bg-neutral-950">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h1 className="text-xl font-bold tracking-tight">
                Image Scraper
              </h1>
              <p className="text-xs text-neutral-500 mt-0.5">
                Discover, download, and store high-res images from any website
              </p>
            </div>
            <div className="flex gap-1 bg-neutral-900 rounded-lg p-0.5">
              <button
                onClick={() => setView("gallery")}
                className={`px-3 py-1.5 text-xs rounded-md transition-colors ${
                  view === "gallery"
                    ? "bg-neutral-700 text-white"
                    : "text-neutral-400 hover:text-white"
                }`}
              >
                Gallery ({totalImages})
              </button>
              <button
                onClick={() => setView("jobs")}
                className={`px-3 py-1.5 text-xs rounded-md transition-colors ${
                  view === "jobs"
                    ? "bg-neutral-700 text-white"
                    : "text-neutral-400 hover:text-white"
                }`}
              >
                Jobs ({pastJobs.length})
              </button>
            </div>
          </div>

          <ScrapeForm onJobStarted={handleJobStarted} />
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6">
        {/* Active job progress */}
        {activeJobIds.length > 0 && (
          <div className="mb-6 space-y-4">
            {activeJobIds.map((jobId) => (
              <JobProgress key={jobId} jobId={jobId} />
            ))}
          </div>
        )}

        {view === "gallery" ? (
          <>
            {/* Job filter */}
            {pastJobs.length > 1 && (
              <div className="mb-4 flex items-center gap-2 overflow-x-auto pb-2">
                <span className="text-xs text-neutral-500 whitespace-nowrap">
                  Filter:
                </span>
                <button
                  onClick={() => { setSelectedJob(null); setPage(1); }}
                  className={`px-3 py-1 text-xs rounded-full whitespace-nowrap transition-colors ${
                    !selectedJob
                      ? "bg-blue-600 text-white"
                      : "bg-neutral-800 text-neutral-400 hover:text-white"
                  }`}
                >
                  All
                </button>
                {pastJobs.map((job) => (
                  <button
                    key={job.id}
                    onClick={() => { setSelectedJob(job.id); setPage(1); }}
                    className={`px-3 py-1 text-xs rounded-full whitespace-nowrap transition-colors ${
                      selectedJob === job.id
                        ? "bg-blue-600 text-white"
                        : "bg-neutral-800 text-neutral-400 hover:text-white"
                    }`}
                  >
                    {new URL(job.url).hostname}
                  </button>
                ))}
              </div>
            )}

            {/* Image grid */}
            {galleryImages.length > 0 ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                  {galleryImages.map((image) => (
                    <ImageCard key={image.id} image={image} />
                  ))}
                </div>

                {/* Pagination */}
                {totalPages > 1 && !selectedJob && (
                  <div className="mt-6 flex items-center justify-center gap-2">
                    <button
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page === 1}
                      className="px-3 py-1.5 text-sm bg-neutral-800 rounded hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      Previous
                    </button>
                    <span className="text-sm text-neutral-400">
                      Page {page} of {totalPages}
                    </span>
                    <button
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page === totalPages}
                      className="px-3 py-1.5 text-sm bg-neutral-800 rounded hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="text-center py-20">
                <div className="text-neutral-600 text-5xl mb-4">
                  <svg className="w-16 h-16 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </div>
                <p className="text-neutral-500 text-sm">
                  No images yet. Enter a URL above to start scraping.
                </p>
              </div>
            )}
          </>
        ) : (
          /* Jobs list */
          <div className="space-y-3">
            {pastJobs.length > 0 ? (
              pastJobs.map((job) => (
                <div
                  key={job.id}
                  className="border border-neutral-800 rounded-lg px-4 py-3 hover:border-neutral-700 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            job.status === "completed"
                              ? "bg-green-400"
                              : job.status === "failed"
                                ? "bg-red-400"
                                : "bg-blue-400 animate-pulse"
                          }`}
                        />
                        <span className="text-sm font-medium">{job.url}</span>
                      </div>
                      <div className="mt-1 flex gap-3 text-xs text-neutral-500">
                        <span>{job.pagesScanned} pages scanned</span>
                        <span>{job.imagesDownloaded} images saved</span>
                        <span>
                          {new Date(job.createdAt).toLocaleDateString()}{" "}
                          {new Date(job.createdAt).toLocaleTimeString()}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setSelectedJob(job.id);
                        setView("gallery");
                      }}
                      className="px-3 py-1.5 text-xs bg-neutral-800 hover:bg-neutral-700 rounded transition-colors"
                    >
                      View images
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-20 text-neutral-500 text-sm">
                No scraping jobs yet.
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
