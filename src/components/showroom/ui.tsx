"use client";

import {
  Baby,
  Building2,
  Bus,
  Car,
  CircleParking,
  Cross,
  DoorClosed,
  Droplets,
  Dumbbell,
  Flower2,
  GraduationCap,
  Hospital,
  Lamp,
  Landmark,
  MapPin,
  Plane,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  ToyBrick,
  TrainFront,
  Trees,
  Trophy,
  Waves,
  Wifi,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { STATUS_META, type Status } from "@/lib/domain";
import { cn } from "@/lib/utils";

export const glass = "bg-white/90 backdrop-blur-xl ring-1 ring-black/[0.06] shadow-[0_12px_40px_-12px_rgba(15,23,42,0.28)]";

/** Icons the admin can choose for amenities and tour places. */
export const ICONS: Record<string, LucideIcon> = {
  "building-2": Building2,
  trees: Trees,
  flower: Flower2,
  landmark: Landmark,
  "toy-brick": ToyBrick,
  baby: Baby,
  "door-closed": DoorClosed,
  "shield-check": ShieldCheck,
  droplets: Droplets,
  lamp: Lamp,
  dumbbell: Dumbbell,
  waves: Waves,
  trophy: Trophy,
  zap: Zap,
  wifi: Wifi,
  parking: CircleParking,
  car: Car,
  store: Store,
  sparkles: Sparkles,
  pin: MapPin,
  // tour place icons
  gate: DoorClosed,
  park: Trees,
  club: Building2,
  temple: Landmark,
  water: Droplets,
  shop: Store,
  sport: Trophy,
  // POI categories
  school: GraduationCap,
  hospital: Hospital,
  transport: Bus,
  train: TrainFront,
  shopping: ShoppingBag,
  airport: Plane,
  recreation: Trees,
  office: Building2,
  other: MapPin,
  clinic: Cross,
};

export function Icon({ name, className }: { name: string; className?: string }) {
  const C = ICONS[name] ?? Sparkles;
  return <C className={className} aria-hidden />;
}

export function IconButton({ label, children, className, ...rest }: ComponentProps<"button"> & { label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-10 items-center justify-center rounded-full text-slate-700 transition hover:bg-slate-900/5 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] disabled:opacity-40",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  const meta = STATUS_META[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", className)} style={{ backgroundColor: `${meta.color}1f`, color: meta.color }}>
      <span className="size-1.5 rounded-full" style={{ backgroundColor: meta.color }} />
      {meta.label}
    </span>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
  size = "md",
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div role="radiogroup" className={cn("inline-flex rounded-full bg-slate-900/[0.06] p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full font-medium transition",
            size === "sm" ? "px-2.5 py-1 text-xs" : "px-3.5 py-1.5 text-sm",
            value === o.value ? "bg-white text-slate-950 shadow-sm" : "text-slate-600 hover:text-slate-900",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
