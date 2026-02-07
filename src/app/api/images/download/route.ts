import { NextRequest, NextResponse } from "next/server";
import { getImage } from "@/lib/store";
import { getSignedDownloadUrl, isR2Configured } from "@/lib/r2";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const imageId = searchParams.get("id");

  if (!imageId) {
    return NextResponse.json({ error: "Image ID required" }, { status: 400 });
  }

  const image = getImage(imageId);
  if (!image) {
    return NextResponse.json({ error: "Image not found" }, { status: 404 });
  }

  if (isR2Configured()) {
    const key = `${image.jobId}/full/${image.filename}`;
    const url = await getSignedDownloadUrl(key);
    return NextResponse.redirect(url);
  }

  // For local/demo mode, redirect to stored URL
  return NextResponse.redirect(new URL(image.storedUrl, request.url));
}
