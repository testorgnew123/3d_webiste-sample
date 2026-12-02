export function AdminLoading({ label = "Loading…" }: { label?: string }) {
  return <div className="rounded-2xl bg-white p-8 text-sm text-slate-500 ring-1 ring-slate-900/5">{label}</div>;
}
