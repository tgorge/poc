import { NextRequest } from "next/server";
import { addListener, getJob } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const jobId = searchParams.get("jobId");

  if (!jobId) {
    return new Response("jobId is required", { status: 400 });
  }

  const job = getJob(jobId);
  if (!job) {
    return new Response("Job not found", { status: 404 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      // Send initial state
      controller.enqueue(
        encoder.encode(`data: ${JSON.stringify({ type: "job_update", job })}\n\n`)
      );

      // Listen for updates
      const unsubscribe = addListener(jobId, (data: string) => {
        try {
          controller.enqueue(encoder.encode(`data: ${data}\n\n`));

          // Close stream when job completes
          const parsed = JSON.parse(data);
          if (
            parsed.type === "job_update" &&
            (parsed.job.status === "completed" || parsed.job.status === "failed")
          ) {
            setTimeout(() => {
              try {
                controller.close();
              } catch {
                // Already closed
              }
            }, 1000);
          }
        } catch {
          // Encoding error, skip
        }
      });

      // Cleanup on abort
      request.signal.addEventListener("abort", () => {
        unsubscribe();
        try {
          controller.close();
        } catch {
          // Already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
