export default function Loading() {
  return (
    <div className="card" role="status" aria-live="polite">
      <div className="flex items-center gap-2 text-sm font-medium text-navy">
        <progress className="loading-spinner" aria-hidden />
        Updating attendance summary…
      </div>
      <p className="mt-1 text-xs text-muted">
        Cards, charts, and the faculty table use the selected date range.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" aria-hidden>
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="h-20 rounded-md border border-line bg-slate-50" />
        ))}
      </div>
      <div className="mt-3 h-48 rounded-md border border-line bg-slate-50" aria-hidden />
    </div>
  );
}
