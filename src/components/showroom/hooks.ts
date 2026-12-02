"use client";

import { useEffect } from "react";

import { CODE_STATUS, type StatusSnapshot } from "@/lib/dto";

import { useShowroom } from "./store";

const POLL_MS = 30_000;

/** Poll live plot status while the tab is visible; apply only when something changed. */
export function useLiveStatus() {
  useEffect(() => {
    let last = "";
    let busy = false;
    const tick = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const res = await fetch("/api/status", { cache: "no-store" });
        if (!res.ok) return;
        const snap = (await res.json()) as StatusSnapshot;
        if (snap.at === last) return;
        last = snap.at;
        useShowroom.getState().applyStatuses(snap.plots.map(([no, code]) => [no, CODE_STATUS[code] ?? "blocked"]));
      } catch {
        // offline or server hiccup: keep showing the last known status
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(tick, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
}

export interface Attribution {
  ref: string;
  utm: Record<string, string>;
}

const ATTR_KEY = "showroom:attr";

/** Remember ?ref= (broker) and utm_* from the landing URL for this browsing session. */
export function captureAttribution() {
  try {
    const q = new URLSearchParams(window.location.search);
    const utm: Record<string, string> = {};
    q.forEach((v, k) => {
      if (/^utm_[a-z]+$/.test(k)) utm[k] = v.slice(0, 100);
    });
    const ref = (q.get("ref") ?? "").slice(0, 60);
    if (ref || Object.keys(utm).length) sessionStorage.setItem(ATTR_KEY, JSON.stringify({ ref, utm }));
  } catch {
    // storage blocked: attribution is best-effort
  }
}

export function getAttribution(): Attribution {
  try {
    const raw = sessionStorage.getItem(ATTR_KEY);
    if (raw) return JSON.parse(raw) as Attribution;
  } catch {
    // ignore
  }
  return { ref: "", utm: {} };
}

export function trackClick(kind: "whatsapp_click" | "call_click", plot?: string | null) {
  const a = getAttribution();
  const body = JSON.stringify({ kind, plot: plot ?? undefined, ref: a.ref || undefined, utm: a.utm });
  try {
    if (!navigator.sendBeacon?.("/api/events", new Blob([body], { type: "application/json" }))) {
      void fetch("/api/events", { method: "POST", body, keepalive: true });
    }
  } catch {
    // tracking must never block the click
  }
}
