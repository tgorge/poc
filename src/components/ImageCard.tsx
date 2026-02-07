"use client";

import { useState, useRef } from "react";
import type { StoredImage } from "@/lib/store";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ImageCard({ image }: { image: StoredImage }) {
  const [showPreview, setShowPreview] = useState(false);
  const [imgError, setImgError] = useState(false);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  const handleMouseEnter = () => {
    timeoutRef.current = setTimeout(() => setShowPreview(true), 300);
  };

  const handleMouseLeave = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setShowPreview(false);
  };

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const link = document.createElement("a");
    link.href = image.storedUrl;
    link.download = image.filename;
    link.target = "_blank";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      className="group relative rounded-lg overflow-hidden bg-neutral-900 border border-neutral-800 hover:border-neutral-600 transition-all duration-200"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {/* Thumbnail */}
      <div className="aspect-square relative overflow-hidden">
        {!imgError ? (
          <img
            src={image.thumbnailUrl}
            alt={image.alt || "Scraped image"}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-neutral-800 text-neutral-500 text-sm">
            Failed to load
          </div>
        )}

        {/* Hover overlay with actions */}
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/50 transition-all duration-200 flex items-center justify-center opacity-0 group-hover:opacity-100">
          <div className="flex gap-2">
            <button
              onClick={() => setShowPreview(true)}
              className="px-3 py-1.5 bg-white/90 text-black text-sm font-medium rounded-md hover:bg-white transition-colors"
            >
              View
            </button>
            <button
              onClick={handleDownload}
              className="px-3 py-1.5 bg-blue-500/90 text-white text-sm font-medium rounded-md hover:bg-blue-500 transition-colors"
            >
              Download
            </button>
          </div>
        </div>
      </div>

      {/* Info bar */}
      <div className="p-2 text-xs text-neutral-400 flex justify-between items-center">
        <span>
          {image.width > 0 ? `${image.width}×${image.height}` : "Unknown"}
        </span>
        <span>{formatFileSize(image.fileSize)}</span>
      </div>

      {/* Full-size preview modal */}
      {showPreview && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowPreview(false)}
        >
          <div
            className="relative max-w-6xl max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close button */}
            <button
              onClick={() => setShowPreview(false)}
              className="absolute -top-10 right-0 text-white/80 hover:text-white text-sm flex items-center gap-1"
            >
              <span>ESC to close</span>
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            {/* Full image */}
            <img
              src={image.storedUrl}
              alt={image.alt || "Full size image"}
              className="max-w-full max-h-[80vh] object-contain rounded-lg"
            />

            {/* Image details */}
            <div className="mt-3 flex items-center justify-between text-sm text-neutral-300 bg-neutral-900/90 rounded-lg px-4 py-3">
              <div className="flex gap-4">
                {image.width > 0 && (
                  <span>{image.width} × {image.height}</span>
                )}
                <span>{formatFileSize(image.fileSize)}</span>
                <span className="text-neutral-500 truncate max-w-xs" title={image.originalUrl}>
                  {new URL(image.originalUrl).pathname.split("/").pop()}
                </span>
              </div>
              <div className="flex gap-2">
                <a
                  href={image.originalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1 text-xs rounded bg-neutral-700 hover:bg-neutral-600 transition-colors"
                >
                  Original
                </a>
                <button
                  onClick={handleDownload}
                  className="px-3 py-1 text-xs rounded bg-blue-600 hover:bg-blue-500 transition-colors text-white"
                >
                  Download
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
