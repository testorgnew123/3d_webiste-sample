"use client";

import { CalendarCheck, Check, Maximize2, MessageCircle, Minimize2, Share2 } from "lucide-react";
import { useEffect, useState } from "react";

import { whatsappLink } from "@/lib/domain";
import type { PublicProject } from "@/lib/dto";
import { cn } from "@/lib/utils";

import { trackClick } from "./hooks";
import { useShowroom } from "./store";
import { glass, IconButton } from "./ui";

export function TopBar({ project }: { project: PublicProject }) {
  const [copied, setCopied] = useState(false);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: project.name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // user cancelled the share sheet
    }
  };

  const initials = project.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  return (
    <header className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-start justify-between gap-3">
      <div className={cn(glass, "pointer-events-auto flex min-w-0 items-center gap-3 rounded-2xl py-2 pr-4 pl-2")}>
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--brand)] text-sm font-bold tracking-wide text-white">{initials}</div>
        <div className="min-w-0">
          <h1 className="truncate text-[15px] leading-tight font-semibold text-slate-950">{project.name}</h1>
          <p className="truncate text-xs text-slate-500">
            {project.locationLabel}
            {project.builderName && <span className="hidden sm:inline"> · by {project.builderName}</span>}
          </p>
        </div>
      </div>
      <div className="pointer-events-auto flex items-center gap-2">
        <div className={cn(glass, "hidden items-center rounded-full p-1 sm:flex")}>
          <IconButton label={copied ? "Link copied" : "Share"} onClick={share}>
            {copied ? <Check className="size-[18px]" /> : <Share2 className="size-[18px]" />}
          </IconButton>
          {project.whatsapp && (
            <a
              href={whatsappLink(project.whatsapp, `Hi, I'd like to know more about ${project.name}.`)}
              target="_blank"
              rel="noreferrer"
              onClick={() => trackClick("whatsapp_click")}
              aria-label="Chat on WhatsApp"
              title="Chat on WhatsApp"
              className="inline-flex size-10 items-center justify-center rounded-full text-slate-700 transition hover:bg-slate-900/5 hover:text-slate-950"
            >
              <MessageCircle className="size-[18px]" />
            </a>
          )}
          <IconButton
            label={full ? "Exit full screen" : "Full screen"}
            className="hidden lg:inline-flex"
            onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}
          >
            {full ? <Minimize2 className="size-[18px]" /> : <Maximize2 className="size-[18px]" />}
          </IconButton>
        </div>
        <button
          type="button"
          onClick={() => useShowroom.setState({ panel: "visit", enquiryPlot: null })}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-[var(--brand)] px-4 text-sm font-semibold text-white shadow-lg shadow-black/10 transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
        >
          <CalendarCheck className="size-4" />
          <span>Book a visit</span>
        </button>
      </div>
    </header>
  );
}
