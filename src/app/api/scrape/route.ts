import { NextRequest, NextResponse } from "next/server";
import { runScrapeJob } from "@/lib/engine";
import { getAllJobs, getJob } from "@/lib/store";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { url, maxPages, minWidth, minHeight, useSitemap, concurrency } = body;

    if (!url) {
      return NextResponse.json({ error: "URL is required" }, { status: 400 });
    }

    // Validate URL
    try {
      new URL(url);
    } catch {
      return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
    }

    const jobId = await runScrapeJob({
      url,
      maxPages: maxPages || 50,
      minWidth: minWidth || 100,
      minHeight: minHeight || 100,
      useSitemap: useSitemap !== false,
      concurrency: concurrency || 5,
    });

    return NextResponse.json({ jobId, status: "started" });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal error" },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const jobId = searchParams.get("jobId");

  if (jobId) {
    const job = getJob(jobId);
    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }
    return NextResponse.json(job);
  }

  const jobs = getAllJobs();
  return NextResponse.json({ jobs });
}
