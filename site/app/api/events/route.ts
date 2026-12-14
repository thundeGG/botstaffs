import { loadCatalog } from "@/lib/catalog-server";
import { subscribe } from "@/lib/events";

const encoder = new TextEncoder();

export async function GET(request: Request) {
  const slug = new URL(request.url).searchParams.get("slug");
  if (!slug || !loadCatalog().some((bot) => bot.slug === slug)) {
    return Response.json({ ok: false, error: "unknown bot" }, { status: 400 });
  }

  let unsubscribe = () => {};
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (frame: string) => {
        try { controller.enqueue(encoder.encode(frame)); } catch { /* closed */ }
      };
      send('retry: 3000\n\nevent: ready\ndata: {"ok":true}\n\n');
      unsubscribe = subscribe(slug, (kind) =>
        send(`event: update\ndata: ${JSON.stringify({ type: kind })}\n\n`),
      );
      heartbeat = setInterval(() => send(": ping\n\n"), 22_000);
      request.signal.addEventListener("abort", () => {
        unsubscribe();
        if (heartbeat) clearInterval(heartbeat);
        try { controller.close(); } catch { /* already closed */ }
      }, { once: true });
    },
    cancel() {
      unsubscribe();
      if (heartbeat) clearInterval(heartbeat);
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
