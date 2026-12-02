"use client";

import { useEffect, useState } from "react";

import type { PublicProject } from "@/lib/dto";
import { cn } from "@/lib/utils";

export function LoadingScreen({ project, done, error }: { project: PublicProject; done: boolean; error: boolean }) {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setGone(true), 700);
    return () => clearTimeout(t);
  }, [done]);
  if (gone) return null;

  return (
    <div
      className={cn(
        "absolute inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-[radial-gradient(120%_80%_at_50%_0%,#f8f7f2_0%,#eceee8_55%,#e1e5de_100%)] px-6 text-center transition-opacity duration-700",
        done && "pointer-events-none opacity-0",
      )}
      role="status"
      aria-live="polite"
    >
      <div className="grid grid-cols-4 gap-1.5" aria-hidden>
        {Array.from({ length: 12 }, (_, i) => (
          <span
            key={i}
            className="h-4 w-6 rounded-[3px] bg-[var(--brand)] motion-safe:animate-pulse"
            style={{ animationDelay: `${(i % 4) * 120 + Math.floor(i / 4) * 90}ms`, opacity: 0.25 + ((i * 7) % 5) * 0.12 }}
          />
        ))}
      </div>
      <div>
        <p className="text-2xl font-semibold tracking-tight text-slate-950">{project.name}</p>
        <p className="mt-1 text-sm text-slate-500">
          {project.locationLabel}
          {project.builderName ? ` · by ${project.builderName}` : ""}
        </p>
      </div>
      <p className="text-xs font-medium tracking-widest text-slate-500 uppercase">{error ? "Could not load the master plan. Please refresh." : "Preparing interactive master plan"}</p>
    </div>
  );
}
