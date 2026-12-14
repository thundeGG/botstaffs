"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

type LiveDetail = { kind: "status" | "update"; connected?: boolean; type?: string };

export default function BotLiveRefresh({ slug }: { slug: string }) {
  const router = useRouter();
  const source = useRef<EventSource | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRefresh = useRef(0);

  useEffect(() => {
    const notify = (detail: LiveDetail) => window.dispatchEvent(new CustomEvent("botstaff:live", { detail }));
    lastRefresh.current = Date.now();
    const refresh = () => {
      const now = Date.now();
      if (now - lastRefresh.current < 5_000) return;
      lastRefresh.current = now;
      router.refresh();
    };
    const connect = () => {
      source.current?.close();
      const es = new EventSource(`/api/events?slug=${encodeURIComponent(slug)}`);
      source.current = es;
      es.addEventListener("ready", () => notify({ kind: "status", connected: true }));
      es.addEventListener("update", (event) => {
        const data = JSON.parse((event as MessageEvent).data) as { type?: string };
        notify({ kind: "update", type: data.type });
        if (refreshTimer.current) clearTimeout(refreshTimer.current);
        refreshTimer.current = setTimeout(refresh, 1000);
      });
      es.onerror = () => notify({ kind: "status", connected: false });
    };
    connect();
    const onPageShow = () => { connect(); };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      source.current?.close();
      source.current = null;
      notify({ kind: "status", connected: false });
    };
  }, [router, slug]);

  return null;
}
