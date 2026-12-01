import {
  Activity,
  Bell,
  Container,
  FolderGit2,
  GitBranch,
  LayoutDashboard,
  PlayCircle,
  Users,
  X,
} from 'lucide-react';

import type { TeamMember } from '../shared/types';

export type NavSection =
  | 'overview'
  | 'projects'
  | 'pipelines'
  | 'hosting'
  | 'monitoring'
  | 'alerts'
  | 'team'
  | 'guide';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  firingAlertCount: number;
  runningPipelineCount: number;
  owner?: TeamMember;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'projects', label: 'Projects & Repos', icon: FolderGit2 },
  { id: 'pipelines', label: 'CI/CD Pipelines', icon: GitBranch },
  { id: 'hosting', label: 'Cloud Hosting', icon: Container },
  { id: 'monitoring', label: 'Monitoring', icon: Activity },
  { id: 'alerts', label: 'History & Alerts', icon: Bell },
  { id: 'team', label: 'Team & Access', icon: Users },
  { id: 'guide', label: 'How It Works', icon: PlayCircle },
];

export function Sidebar({
  activeSection,
  onSelect,
  firingAlertCount,
  runningPipelineCount,
  owner,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const ownerName = owner?.name ?? 'Rakshitha Gowda';
  const ownerSubtitle = owner ? `${owner.title} · ${owner.role}` : 'Lead DevOps · Owner';
  const ownerAvatar = owner?.avatarUrl || '/src/assets/images/avatar_backend_dev_1796045871801.jpg';

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      <div>
        <div className="flex h-16 items-center justify-between px-6 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              onSelect('overview');
              onCloseMobile();
            }}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 font-display focus-visible:outline-2 focus-visible:outline-sky-600 rounded"
          >
            CloudOps
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-2 -mr-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-md"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="px-3 py-5 space-y-1" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            const count =
              item.id === 'alerts' && firingAlertCount > 0
                ? firingAlertCount
                : item.id === 'pipelines' && runningPipelineCount > 0
                ? runningPipelineCount
                : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-600 ${
                  active
                    ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800/50'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-sky-600 dark:text-sky-400' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {count !== null && (
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      item.id === 'alerts'
                        ? 'text-rose-600 dark:text-rose-400 font-semibold'
                        : 'text-sky-600 dark:text-sky-400 font-semibold'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <img
            src={ownerAvatar}
            alt={ownerName}
            referrerPolicy="no-referrer"
            className="h-9 w-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-200 dark:bg-slate-800"
          />
          <div className="min-w-0">
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
              {ownerName}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {ownerSubtitle}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10">{navContent}</div>
        </div>
      )}
    </>
  );
}
