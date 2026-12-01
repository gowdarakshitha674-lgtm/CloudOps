import { GitCommitHorizontal, Menu, Moon, Sun } from 'lucide-react';
import type { NavSection } from './Sidebar';

interface TopBarProps {
  activeSection: NavSection;
  darkMode: boolean;
  onToggleDark: () => void;
  onOpenMobileNav: () => void;
  onOpenPushModal: () => void;
}

const SECTION_LABELS: Record<NavSection, string> = {
  overview: 'Overview',
  projects: 'Projects & Repositories',
  pipelines: 'CI/CD Pipelines & Docker',
  hosting: 'AWS EC2 & Cloud Hosting',
  monitoring: 'Prometheus & Grafana Monitoring',
  alerts: 'Deployment History & Alerts',
  team: 'Team & Access Control',
  guide: 'How It Works · Walkthrough',
};

export function TopBar({
  activeSection,
  darkMode,
  onToggleDark,
  onOpenMobileNav,
  onOpenPushModal,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-8 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-md"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            CloudOps
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            /
          </span>
          <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
            {SECTION_LABELS[activeSection]}
          </span>
        </nav>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onToggleDark}
          className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-sky-600"
          aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
          title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onOpenPushModal}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
        >
          <GitCommitHorizontal className="h-4 w-4 shrink-0" />
          <span>Simulate Git Push</span>
        </button>
      </div>
    </header>
  );
}
