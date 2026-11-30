import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MinusCircle,
  RotateCcw,
  XCircle,
} from 'lucide-react';

interface StatusTextProps {
  status: string;
  label?: string;
}

export function StatusText({ status, label }: StatusTextProps) {
  const normalized = status.toLowerCase();

  if (
    normalized === 'healthy' ||
    normalized === 'succeeded' ||
    normalized === 'passed' ||
    normalized === 'running' ||
    normalized === 'active' ||
    normalized === 'resolved'
  ) {
    // Note: pipeline 'running' shows spinner; container/instance 'running' shows check
    if (normalized === 'running' && label === 'Running Build') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400 whitespace-nowrap">
          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
          <span>{label}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        <span>{label ?? status.charAt(0).toUpperCase() + status.slice(1)}</span>
      </span>
    );
  }

  if (normalized === 'building' || normalized === 'restarting' || normalized === 'queued') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400 whitespace-nowrap">
        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
        <span>{label ?? status.charAt(0).toUpperCase() + status.slice(1)}</span>
      </span>
    );
  }

  if (normalized === 'degraded' || normalized === 'warning' || normalized === 'acknowledged' || normalized === 'invited') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        <span>{label ?? status.charAt(0).toUpperCase() + status.slice(1)}</span>
      </span>
    );
  }

  if (normalized === 'rolled_back') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400 whitespace-nowrap">
        <RotateCcw className="h-3.5 w-3.5 shrink-0" />
        <span>{label ?? 'Rolled Back'}</span>
      </span>
    );
  }

  if (normalized === 'failed' || normalized === 'critical' || normalized === 'firing') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap">
        <XCircle className="h-3.5 w-3.5 shrink-0" />
        <span>{label ?? status.charAt(0).toUpperCase() + status.slice(1)}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
      <MinusCircle className="h-3.5 w-3.5 shrink-0" />
      <span>{label ?? status.charAt(0).toUpperCase() + status.slice(1)}</span>
    </span>
  );
}
