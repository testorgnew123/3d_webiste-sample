import { Suspense } from "react";

import { parseControlPoints, type ProjectRow } from "@/lib/dto";
import { db, one } from "@/lib/server/db";
import { layout } from "@/lib/server/layout";
import { requireStaff } from "@/lib/server/staff";

import { AdminLoading } from "../Loading";
import { ProjectForm } from "./ProjectForm";

export default function ProjectPage() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <ProjectData />
    </Suspense>
  );
}

async function ProjectData() {
  await requireStaff();
  const data = one(await db()<ProjectRow[]>`select * from project where id = 1`);
  const theme = (data.theme ?? {}) as { accent?: string };
  const rawPoints = Array.isArray(data.control_points) ? (data.control_points as { label?: string }[]) : [];
  const points = parseControlPoints(data.control_points).map((p, i) => ({ ...p, label: rawPoints[i]?.label ?? "" }));
  return (
    <ProjectForm
      initial={{
        name: data.name,
        tagline: data.tagline,
        builder_name: data.builder_name,
        location_label: data.location_label,
        address: data.address,
        description: data.description,
        rera_number: data.rera_number,
        rera_url: data.rera_url,
        approval_number: data.approval_number,
        disclaimer: data.disclaimer,
        whatsapp: data.whatsapp,
        phone: data.phone,
        email: data.email,
        lead_notify_email: data.lead_notify_email,
        show_price: data.show_price,
        rate_unit: data.rate_unit as "sqyd" | "sqft" | "sqm", // the column's check constraint allows only these
        default_rate: data.default_rate === null ? null : Number(data.default_rate),
        accent: theme.accent ?? "",
        control_points: points,
      }}
      corners={layout.boundary}
    />
  );
}
