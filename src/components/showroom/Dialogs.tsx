"use client";

import { ChevronLeft, ChevronRight, Download, ExternalLink, Mail, Phone, PlayCircle } from "lucide-react";
import { useState } from "react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatArea, type Layout } from "@/lib/domain";
import type { PublicProject } from "@/lib/dto";
import type { MediaItem, PublicContent } from "@/lib/server/public-data";

import { trackClick } from "./hooks";
import { LeadForm } from "./LeadForm";
import { useShowroom } from "./store";
import { Icon } from "./ui";

export function Dialogs({ project, content, layout }: { project: PublicProject; content: PublicContent; layout: Layout }) {
  const panel = useShowroom((s) => s.panel);
  const enquiryPlot = useShowroom((s) => s.enquiryPlot);
  const close = (open: boolean) => !open && useShowroom.setState({ panel: null });
  const plot = enquiryPlot ? layout.plots.find((p) => p.no === enquiryPlot) : null;
  const areaUnit = useShowroom((s) => s.areaUnit);

  return (
    <>
      <Dialog open={panel === "visit"} onOpenChange={close}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{plot ? `Enquire about Plot ${plot.no}` : "Book a site visit"}</DialogTitle>
            <DialogDescription>
              {plot ? `${formatArea(plot.areaSqm, areaUnit)} at ${project.name}. ` : `See ${project.name} in person. `}
              We usually call back within a few hours.
            </DialogDescription>
          </DialogHeader>
          <LeadForm key={`${panel}-${enquiryPlot ?? ""}`} project={project} plotNo={plot?.no ?? null} />
        </DialogContent>
      </Dialog>

      <Dialog open={panel === "info"} onOpenChange={close}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{project.name}</DialogTitle>
            <DialogDescription>{project.tagline}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 text-sm text-slate-700">
            {project.description && <p className="leading-relaxed">{project.description}</p>}
            <dl className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-900/[0.035] p-3">
                <dt className="text-[11px] text-slate-500 uppercase">Plots</dt>
                <dd className="font-semibold">{layout.plots.length}</dd>
              </div>
              <div className="rounded-xl bg-slate-900/[0.035] p-3">
                <dt className="text-[11px] text-slate-500 uppercase">Location</dt>
                <dd className="font-semibold">{project.locationLabel || "—"}</dd>
              </div>
              {project.reraNumber && (
                <div className="col-span-2 rounded-xl bg-slate-900/[0.035] p-3">
                  <dt className="text-[11px] text-slate-500 uppercase">RERA registration</dt>
                  <dd className="font-semibold">
                    {project.reraNumber}
                    {project.reraUrl && (
                      <a href={project.reraUrl} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 text-xs font-medium text-[var(--brand)]">
                        {project.reraUrl.replace(/^https?:\/\//, "")} <ExternalLink className="size-3" />
                      </a>
                    )}
                  </dd>
                </div>
              )}
              {project.approvalNumber && (
                <div className="col-span-2 rounded-xl bg-slate-900/[0.035] p-3">
                  <dt className="text-[11px] text-slate-500 uppercase">Layout approval</dt>
                  <dd className="font-semibold">{project.approvalNumber}</dd>
                </div>
              )}
            </dl>
            {project.address && <p className="text-slate-600">{project.address}</p>}
            <div className="flex flex-wrap gap-2">
              {content.media
                .filter((m) => m.kind === "brochure")
                .map((m) => (
                  <a key={m.id} href={m.url} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--brand)] px-4 text-sm font-semibold text-white">
                    <Download className="size-4" /> {m.title || "Brochure"}
                  </a>
                ))}
              {project.phone && (
                <a href={`tel:${project.phone}`} onClick={() => trackClick("call_click")} className="inline-flex h-10 items-center gap-2 rounded-full border border-slate-900/10 px-4 text-sm font-semibold">
                  <Phone className="size-4" /> {project.phone}
                </a>
              )}
              {project.email && (
                <a href={`mailto:${project.email}`} className="inline-flex h-10 items-center gap-2 rounded-full border border-slate-900/10 px-4 text-sm font-semibold">
                  <Mail className="size-4" /> Email
                </a>
              )}
            </div>
            {project.disclaimer && <p className="border-t border-slate-900/5 pt-3 text-xs leading-relaxed text-slate-500">{project.disclaimer}</p>}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={panel === "amenities"} onOpenChange={close}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Amenities</DialogTitle>
            <DialogDescription>Life at {project.name}</DialogDescription>
          </DialogHeader>
          {content.amenities.length ? (
            <ul className="grid grid-cols-2 gap-2">
              {content.amenities.map((a) => (
                <li key={a.id} className="flex gap-3 rounded-2xl bg-slate-900/[0.035] p-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white text-[var(--brand)] shadow-sm">
                    <Icon name={a.icon} className="size-[18px]" />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold">{a.name}</span>
                    {a.description && <span className="block text-xs text-slate-500">{a.description}</span>}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">Amenities will be listed here soon.</p>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={panel === "gallery"} onOpenChange={close}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Gallery</DialogTitle>
            <DialogDescription>Photos, videos and renders</DialogDescription>
          </DialogHeader>
          <Gallery items={content.media.filter((m) => m.kind === "image" || m.kind === "video")} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function Gallery({ items }: { items: MediaItem[] }) {
  const [index, setIndex] = useState<number | null>(null);
  if (!items.length) return <p className="text-sm text-slate-500">Photos will be added soon.</p>;
  if (index !== null) {
    const m = items[index];
    return (
      <div className="space-y-3">
        <div className="relative overflow-hidden rounded-2xl bg-slate-950">
          {m.kind === "video" ? (
            /\.(mp4|webm)(\?|$)/i.test(m.url) ? (
              <video src={m.url} controls playsInline className="max-h-[65dvh] w-full" />
            ) : (
              <a href={m.url} target="_blank" rel="noreferrer" className="flex aspect-video items-center justify-center gap-2 text-white">
                <PlayCircle className="size-6" /> Watch video
              </a>
            )
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- storage URLs vary per deployment
            <img src={m.url} alt={m.title || m.caption || "Project photo"} className="max-h-[65dvh] w-full object-contain" />
          )}
          <button type="button" onClick={() => setIndex((index + items.length - 1) % items.length)} className="absolute top-1/2 left-2 -translate-y-1/2 rounded-full bg-white/90 p-2" aria-label="Previous">
            <ChevronLeft className="size-5" />
          </button>
          <button type="button" onClick={() => setIndex((index + 1) % items.length)} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full bg-white/90 p-2" aria-label="Next">
            <ChevronRight className="size-5" />
          </button>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-600">{m.caption || m.title}</span>
          <button type="button" onClick={() => setIndex(null)} className="font-medium text-[var(--brand)]">
            All photos
          </button>
        </div>
      </div>
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {items.map((m, i) => (
        <li key={m.id}>
          <button type="button" onClick={() => setIndex(i)} className="group relative block aspect-[4/3] w-full overflow-hidden rounded-xl bg-slate-200">
            {m.kind === "video" ? (
              <span className="flex size-full items-center justify-center bg-slate-800 text-white">
                <PlayCircle className="size-8" />
              </span>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- storage URLs vary per deployment
              <img src={m.url} alt={m.title || "Project photo"} loading="lazy" className="size-full object-cover transition group-hover:scale-105" />
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}
