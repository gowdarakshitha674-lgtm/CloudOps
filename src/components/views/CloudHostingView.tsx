import { useState } from 'react';
import { Flame, Play, RotateCw, Server, Square } from 'lucide-react';
import type { DockerContainer, Ec2Instance } from '../../shared/types';
import { StatusText } from '../StatusText';

interface CloudHostingViewProps {
  instances: Ec2Instance[];
  containers: DockerContainer[];
  onContainerAction: (
    containerId: string,
    action: 'start' | 'stop' | 'restart' | 'scale_up' | 'scale_down' | 'stress'
  ) => Promise<void>;
}

export function CloudHostingView({
  instances,
  containers,
  onContainerAction,
}: CloudHostingViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [instanceFilter, setInstanceFilter] = useState<string>('all');

  const handleAction = async (
    containerId: string,
    action: 'start' | 'stop' | 'restart' | 'scale_up' | 'scale_down' | 'stress'
  ) => {
    setBusyId(containerId);
    try {
      await onContainerAction(containerId, action);
    } finally {
      setBusyId(null);
    }
  };

  const filteredContainers = containers.filter(
    (c) => instanceFilter === 'all' || c.instanceId === instanceFilter
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          AWS EC2 &amp; Docker Container Hosting
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Manage cloud compute nodes, scale Docker container replicas, restart services, or inject load to verify alerts.
        </p>
      </div>

      {/* AWS EC2 Instances Grid */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          AWS EC2 Compute Fleet ({instances.length} Nodes)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {instances.map((inst) => (
            <div
              key={inst.id}
              className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Server className="h-4 w-4 text-slate-400 shrink-0" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {inst.name}
                    </h3>
                  </div>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-1">
                    {inst.instanceType} · {inst.availabilityZone}
                  </p>
                </div>
                <StatusText status={inst.state} />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Public IP</span>
                  <div className="font-mono text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                    {inst.publicIp}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Private IP</span>
                  <div className="font-mono text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                    {inst.privateIp}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Capacity</span>
                  <div className="font-mono text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                    {inst.vcpus} vCPU · {inst.memoryGb} GB RAM
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Runtime</span>
                  <div className="font-mono text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                    Docker {inst.dockerVersion}
                  </div>
                </div>
              </div>

              {/* CPU & Memory utilization bars */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-500 dark:text-slate-400">CPU Load</span>
                    <span
                      className={`font-mono tabular-nums font-medium ${
                        inst.cpuPercent >= 85
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {inst.cpuPercent.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        inst.cpuPercent >= 85 ? 'bg-rose-600' : 'bg-sky-600'
                      }`}
                      style={{ width: `${Math.min(100, inst.cpuPercent)}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-500 dark:text-slate-400">Memory Usage</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {inst.memoryPercent.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all"
                      style={{ width: `${Math.min(100, inst.memoryPercent)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Running Docker Containers */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Hosted Docker Containers ({filteredContainers.length})
          </h2>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg self-start overflow-x-auto">
            <button
              type="button"
              onClick={() => setInstanceFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                instanceFilter === 'all'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              All Nodes
            </button>
            {instances.map((inst) => (
              <button
                key={inst.id}
                type="button"
                onClick={() => setInstanceFilter(inst.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  instanceFilter === inst.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {inst.name}
              </button>
            ))}
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Container &amp; Image</th>
                  <th className="py-3 px-4">Host &amp; Ports</th>
                  <th className="py-3 px-4">State</th>
                  <th className="py-3 px-4 text-right">Replicas</th>
                  <th className="py-3 px-4 text-right">CPU / RAM</th>
                  <th className="py-3 px-4 text-right">Req/s · P95</th>
                  <th className="py-3 px-5 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredContainers.map((cnt) => {
                  const isBusy = busyId === cnt.id;
                  return (
                    <tr
                      key={cnt.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {cnt.projectName}
                        </div>
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 max-w-xs truncate">
                          {cnt.containerIdShort} · {cnt.imageTag}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        <div>{cnt.instanceName}</div>
                        <div className="text-slate-400 dark:text-slate-500 tabular-nums">
                          :{cnt.hostPort} → :{cnt.containerPort}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusText status={cnt.status} />
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums">
                          <button
                            type="button"
                            disabled={isBusy || cnt.desiredReplicas <= 1}
                            onClick={() => handleAction(cnt.id, 'scale_down')}
                            className="w-6 h-6 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                            aria-label="Scale down replicas"
                          >
                            -
                          </button>
                          <span className="w-6 text-center text-slate-900 dark:text-slate-100 font-medium">
                            {cnt.replicas}
                          </span>
                          <button
                            type="button"
                            disabled={isBusy || cnt.desiredReplicas >= 6}
                            onClick={() => handleAction(cnt.id, 'scale_up')}
                            className="w-6 h-6 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                            aria-label="Scale up replicas"
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        <div>{cnt.cpuPercent.toFixed(1)}% CPU</div>
                        <div className="text-slate-400 dark:text-slate-500">
                          {cnt.memoryMb} / {cnt.memoryLimitMb} MB
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        <div>{cnt.requestsPerSec} req/s</div>
                        <div className="text-slate-400 dark:text-slate-500">
                          {cnt.p95LatencyMs} ms · {cnt.errorRatePercent}% err
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {cnt.status === 'stopped' ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAction(cnt.id, 'start')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900 rounded hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                            >
                              <Play className="h-3 w-3" />
                              <span>Start</span>
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleAction(cnt.id, 'restart')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                                title="Restart container"
                              >
                                <RotateCw className="h-3 w-3" />
                                <span>Restart</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleAction(cnt.id, 'stress')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-900 rounded hover:bg-amber-50 dark:hover:bg-amber-950/30"
                                title="Simulate CPU spike for 20s to test Prometheus alerts"
                              >
                                <Flame className="h-3 w-3" />
                                <span>Load Spike</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleAction(cnt.id, 'stop')}
                                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900 rounded hover:bg-rose-50 dark:hover:bg-rose-950/30"
                                aria-label={`Stop ${cnt.projectName}`}
                                title="Stop container"
                              >
                                <Square className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
