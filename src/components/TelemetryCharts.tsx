import { useId, useState } from 'react';
import type { MetricPoint } from '../shared/types';

interface TelemetryChartProps {
  title: string;
  promql: string;
  unit: string;
  data: MetricPoint[];
  accessor: (point: MetricPoint) => number;
  color: string;
  maxVal?: number;
  threshold?: number;
  thresholdLabel?: string;
  height?: number;
}

export function TelemetryChart({
  title,
  promql,
  unit,
  data,
  accessor,
  color,
  maxVal,
  threshold,
  thresholdLabel,
  height = 180,
}: TelemetryChartProps) {
  const gradId = useId().replace(/:/g, '');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 560;
  const padLeft = 42;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const values = data.map(accessor);
  const rawMax = Math.max(...values, threshold ?? 0, 1);
  const yMax = maxVal ?? Math.ceil(rawMax * 1.18);
  const latestVal = values.length > 0 ? values[values.length - 1] : 0;
  const avgVal = values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : 0;

  const getX = (idx: number) => {
    if (data.length <= 1) return padLeft + plotW;
    return padLeft + (idx / (data.length - 1)) * plotW;
  };

  const getY = (val: number) => {
    const ratio = Math.min(1, Math.max(0, val / yMax));
    return padTop + plotH - ratio * plotH;
  };

  const linePath = data
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(accessor(pt)).toFixed(1)}`)
    .join(' ');

  const areaPath =
    data.length > 0
      ? `${linePath} L ${getX(data.length - 1).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${getX(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const activePoint = hoverIdx !== null && data[hoverIdx] ? data[hoverIdx] : null;
  const activeValue = activePoint ? accessor(activePoint) : latestVal;

  const yTicks = [0, 0.5, 1].map((t) => ({
    val: Math.round(yMax * t),
    y: padTop + plotH - t * plotH,
  }));

  return (
    <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg p-5">
      <div className="flex items-start justify-between gap-4 mb-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {title}
          </h3>
          <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {promql}
          </p>
        </div>
        <div className="text-right shrink-0">
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {activeValue}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1">
              {unit}
            </span>
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {activePoint ? `@ ${activePoint.label}` : `avg ${avgVal.toFixed(1)} ${unit}`}
          </div>
        </div>
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto overflow-visible select-none"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.22" />
              <stop offset="100%" stopColor={color} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {yTicks.map((tick) => (
            <g key={tick.val}>
              <line
                x1={padLeft}
                y1={tick.y}
                x2={width - padRight}
                y2={tick.y}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={tick.y + 3.5}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 font-mono text-[10px]"
              >
                {tick.val}
              </text>
            </g>
          ))}

          {threshold !== undefined && threshold <= yMax && (
            <g>
              <line
                x1={padLeft}
                y1={getY(threshold)}
                x2={width - padRight}
                y2={getY(threshold)}
                stroke="#DC2626"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              {thresholdLabel && (
                <text
                  x={width - padRight}
                  y={getY(threshold) - 5}
                  textAnchor="end"
                  className="fill-rose-600 dark:fill-rose-400 font-mono text-[10px]"
                >
                  {thresholdLabel}
                </text>
              )}
            </g>
          )}

          {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke={color}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {data.length > 1 && (
            <>
              <text
                x={padLeft}
                y={height - 6}
                textAnchor="start"
                className="fill-slate-400 dark:fill-slate-500 font-mono text-[10px]"
              >
                {data[0].label}
              </text>
              <text
                x={padLeft + plotW / 2}
                y={height - 6}
                textAnchor="middle"
                className="fill-slate-400 dark:fill-slate-500 font-mono text-[10px]"
              >
                {data[Math.floor(data.length / 2)].label}
              </text>
              <text
                x={width - padRight}
                y={height - 6}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 font-mono text-[10px]"
              >
                {data[data.length - 1].label}
              </text>
            </>
          )}

          {hoverIdx !== null && data[hoverIdx] && (
            <g>
              <line
                x1={getX(hoverIdx)}
                y1={padTop}
                x2={getX(hoverIdx)}
                y2={padTop + plotH}
                className="stroke-slate-400 dark:stroke-slate-500"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle
                cx={getX(hoverIdx)}
                cy={getY(accessor(data[hoverIdx]))}
                r="4"
                fill={color}
                className="stroke-white dark:stroke-slate-900"
                strokeWidth="2"
              />
            </g>
          )}

          {data.map((pt, i) => {
            const sliceW = data.length > 1 ? plotW / (data.length - 1) : plotW;
            return (
              <rect
                key={pt.timestamp + i}
                x={Math.max(padLeft, getX(i) - sliceW / 2)}
                y={padTop}
                width={sliceW}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
}
