import { ChartColumnIncreasing, Inbox } from "lucide-react";
import type { AttendanceTrend, AttendanceTrendPoint } from "@/lib/attendance-overview";

type Distribution = {
  presentHours: number;
  absentHours: number;
  unencodedHours: number;
};

const CHART = {
  present: "#15803d",
  absent: "#b42318",
  unencoded: "#94a3b8",
};

const GRANULARITY_LABEL = {
  day: "day",
  week: "week",
  month: "month",
} as const;

function formatHours(value: number): string {
  return `${value} hr${value === 1 ? "" : "s"}`;
}

function percentage(value: number, total: number): number {
  return total > 0 ? Math.round((value / total) * 100) : 0;
}

function DistributionChart({ distribution }: { distribution: Distribution }) {
  const total =
    distribution.presentHours + distribution.absentHours + distribution.unencodedHours;
  const segments = [
    {
      label: "Present",
      value: distribution.presentHours,
      color: CHART.present,
      detail: `${formatHours(distribution.presentHours)} (${percentage(distribution.presentHours, total)}% of scheduled hours)`,
    },
    {
      label: "Absent",
      value: distribution.absentHours,
      color: CHART.absent,
      detail: `${formatHours(distribution.absentHours)} (${percentage(distribution.absentHours, total)}% of scheduled hours)`,
    },
    {
      label: "Not encoded",
      value: distribution.unencodedHours,
      color: CHART.unencoded,
      detail: `${formatHours(distribution.unencodedHours)} (${percentage(distribution.unencodedHours, total)}% of scheduled hours)`,
    },
  ];

  return (
    <section className="card" aria-labelledby="attendance-distribution-heading">
      <div className="flex items-start gap-2">
        <span aria-hidden className="mt-0.5 text-navy">
          <ChartColumnIncreasing className="h-4 w-4" />
        </span>
        <div>
          <h2 id="attendance-distribution-heading" className="section-title">
            Attendance distribution
          </h2>
          <p className="mt-0.5 text-xs text-muted">Scheduled hours in the selected range.</p>
        </div>
      </div>

      <div
        role="img"
        aria-label={`Present ${formatHours(distribution.presentHours)}, absent ${formatHours(distribution.absentHours)}, not encoded ${formatHours(distribution.unencodedHours)}`}
        className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-slate-100"
      >
        {segments.map((segment) => (
          <span
            key={segment.label}
            title={segment.detail}
            style={{
              width: `${percentage(segment.value, total)}%`,
              backgroundColor: segment.color,
            }}
          />
        ))}
      </div>

      <ul className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
        {segments.map((segment) => (
          <li key={segment.label} className="flex items-start gap-2">
            <span
              aria-hidden
              className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm"
              style={{ backgroundColor: segment.color }}
            />
            <span>
              <span className="block font-medium text-ink">{segment.label}</span>
              <span className="block tabular-nums text-muted">
                {segment.value} hr{segment.value === 1 ? "" : "s"}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TrendChart({
  points,
  granularity,
}: {
  points: AttendanceTrendPoint[];
  granularity: AttendanceTrend["granularity"];
}) {
  const width = Math.max(640, points.length * 44);
  const height = 220;
  const padding = { top: 16, right: 18, bottom: 36, left: 44 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maxValue = Math.max(1, ...points.flatMap((p) => [p.present, p.absent]));
  const x = (index: number) =>
    padding.left + (points.length === 1 ? plotWidth / 2 : (index * plotWidth) / (points.length - 1));
  const y = (value: number) => padding.top + (1 - value / maxValue) * plotHeight;
  const labelEvery = Math.max(1, Math.ceil(points.length / 10));
  const line = (key: "present" | "absent") =>
    points.map((point, index) => `${x(index)},${y(point[key])}`).join(" ");

  return (
    <div
      role="region"
      aria-label="Attendance trend chart"
      tabIndex={0}
      className="scroll-region mt-3 overflow-x-auto"
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby="attendance-trend-title attendance-trend-description"
      >
        <title id="attendance-trend-title">
          {`Present and absent hours by ${GRANULARITY_LABEL[granularity]}`}
        </title>
        <desc id="attendance-trend-description">
          {`The chart compares present and absent hours for each ${GRANULARITY_LABEL[granularity]} in the selected range. Exact values are listed in the data table below.`}
        </desc>

        {[0, 0.5, 1].map((ratio) => {
          const value = Math.round(maxValue * ratio);
          const lineY = y(value);
          return (
            <g key={ratio}>
              <line
                x1={padding.left}
                x2={width - padding.right}
                y1={lineY}
                y2={lineY}
                stroke="#dce3eb"
                strokeWidth={1}
              />
              <text
                x={padding.left - 8}
                y={lineY + 4}
                textAnchor="end"
                className="fill-[#5b6577] text-[10px] tabular-nums"
              >
                {value}
              </text>
            </g>
          );
        })}

        <polyline
          points={line("present")}
          fill="none"
          stroke={CHART.present}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <polyline
          points={line("absent")}
          fill="none"
          stroke={CHART.absent}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {points.map((point, index) => (
          <g key={point.key}>
            <circle cx={x(index)} cy={y(point.present)} r={3.5} fill={CHART.present}>
              <title>{`${point.detail}: ${formatHours(point.present)} present`}</title>
            </circle>
            <circle cx={x(index)} cy={y(point.absent)} r={3.5} fill={CHART.absent}>
              <title>{`${point.detail}: ${formatHours(point.absent)} absent`}</title>
            </circle>
            {(index % labelEvery === 0 || index === points.length - 1) && (
              <text
                x={x(index)}
                y={height - 12}
                textAnchor="middle"
                className="fill-[#5b6577] text-[10px]"
              >
                {point.label}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

export function AttendanceCharts({
  distribution,
  trend,
}: {
  distribution: Distribution;
  trend: AttendanceTrend;
}) {
  const hasEncodedHours = trend.points.some((point) => point.present + point.absent > 0);

  return (
    <section aria-label="Attendance statistics" className="grid gap-3 lg:grid-cols-2">
      <DistributionChart distribution={distribution} />
      <div className="card" aria-labelledby="attendance-trend-heading">
        <div className="flex items-start gap-2">
          <span aria-hidden className="mt-0.5 text-navy">
            <ChartColumnIncreasing className="h-4 w-4" />
          </span>
          <div>
            <h2 id="attendance-trend-heading" className="section-title">
              Attendance trend
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Present and absent hours by {GRANULARITY_LABEL[trend.granularity]}.
            </p>
          </div>
        </div>

        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: CHART.present }} />
            Present
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: CHART.absent }} />
            Absent
          </li>
        </ul>

        {hasEncodedHours ? (
          <TrendChart points={trend.points} granularity={trend.granularity} />
        ) : (
          <div className="mt-4 rounded-md border border-line bg-slate-50 px-3 py-6 text-center">
            <Inbox className="mx-auto h-5 w-5 text-muted" aria-hidden />
            <p className="mt-2 text-sm font-medium text-ink">No encoded hours in this range</p>
            <p className="mt-1 text-xs text-muted">
              Change the date range or encode attendance to see a trend.
            </p>
          </div>
        )}

        {hasEncodedHours ? (
          <div className="visually-hidden">
            <table>
              <caption>{`Present and absent hours by ${GRANULARITY_LABEL[trend.granularity]}`}</caption>
              <thead>
                <tr>
                  <th scope="col">Period</th>
                  <th scope="col">Present hours</th>
                  <th scope="col">Absent hours</th>
                </tr>
              </thead>
              <tbody>
                {trend.points.map((point) => (
                  <tr key={point.key}>
                    <th scope="row">{point.detail}</th>
                    <td>{point.present}</td>
                    <td>{point.absent}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </section>
  );
}
