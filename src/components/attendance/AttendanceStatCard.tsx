import type { LucideIcon } from "lucide-react";

type Tone = "navy" | "green" | "red" | "neutral";

const TONES: Record<Tone, { value: string; icon: string }> = {
  navy: { value: "text-navy", icon: "bg-slate-100 text-navy" },
  green: { value: "text-green-700", icon: "bg-green-50 text-green-700" },
  red: { value: "text-red-700", icon: "bg-red-50 text-red-700" },
  neutral: { value: "text-ink", icon: "bg-slate-100 text-muted" },
};

export function AttendanceStatCard({
  label,
  value,
  detail,
  icon: Icon,
  tone = "navy",
  className = "",
}: {
  label: string;
  value: string | number;
  detail?: string;
  icon: LucideIcon;
  tone?: Tone;
  className?: string;
}) {
  const classes = TONES[tone];
  return (
    <div className={`card flex items-start justify-between gap-3 p-3 sm:p-4 ${className}`}>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
        <p className={`mt-1 text-2xl font-bold leading-tight tabular-nums ${classes.value}`}>
          {value}
        </p>
        {detail ? <p className="mt-1 text-xs text-muted">{detail}</p> : null}
      </div>
      <span
        aria-hidden
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${classes.icon}`}
      >
        <Icon className="h-4 w-4" />
      </span>
    </div>
  );
}
