import { NextRequest, NextResponse } from "next/server";
import { getAllImages, getJobImages } from "@/lib/store";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const jobId = searchParams.get("jobId");
  const page = parseInt(searchParams.get("page") || "1");
  const perPage = parseInt(searchParams.get("perPage") || "50");

  if (jobId) {
    const images = getJobImages(jobId);
    return NextResponse.json({
      images,
      total: images.length,
    });
  }

  const result = getAllImages(page, perPage);
  return NextResponse.json(result);
}
