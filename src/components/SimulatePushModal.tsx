import { useEffect, useRef, useState, type FormEvent } from 'react';
import { GitCommitHorizontal, X } from 'lucide-react';
import type { Project } from '../shared/types';

interface SimulatePushModalProps {
  open: boolean;
  projects: Project[];
  defaultProjectId?: string;
  onClose: () => void;
  onSubmit: (payload: {
    projectId: string;
    branch: string;
    commitMessage: string;
    author: string;
    simulateFailure: boolean;
  }) => Promise<void>;
}

export function SimulatePushModal({
  open,
  projects,
  defaultProjectId,
  onClose,
  onSubmit,
}: SimulatePushModalProps) {
  const initialProject = projects.find((p) => p.id === defaultProjectId) ?? projects[0];
  const [projectId, setProjectId] = useState(initialProject?.id ?? '');
  const [branch, setBranch] = useState(initialProject?.branch ?? 'main');
  const [commitMessage, setCommitMessage] = useState(
    'feat: optimize connection pool and readiness probe'
  );
  const [author, setAuthor] = useState('rakshitha.gowda');
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const target = projects.find((p) => p.id === defaultProjectId) ?? projects[0];
      if (target) {
        setProjectId(target.id);
        setBranch(target.branch);
      }
    }
    wasOpenRef.current = open;
  }, [open, defaultProjectId, projects]);

  if (!open) return null;

  const selectedProject = projects.find((p) => p.id === projectId) ?? projects[0];

  const handleProjectChange = (nextId: string) => {
    setProjectId(nextId);
    const nextProj = projects.find((p) => p.id === nextId);
    if (nextProj) setBranch(nextProj.branch);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedProject) return;
    setSubmitting(true);
    try {
      await onSubmit({
        projectId: selectedProject.id,
        branch,
        commitMessage,
        author,
        simulateFailure,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
      <div className="w-full max-w-lg rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <GitCommitHorizontal className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Trigger GitHub Webhook Push
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Target Repository
            </label>
            <select
              value={selectedProject?.id ?? ''}
              onChange={(e) => handleProjectChange(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-sky-600"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.githubRepo})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Git Branch
              </label>
              <input
                type="text"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Commit Author
              </label>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-sky-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Commit Message
            </label>
            <input
              type="text"
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-sky-600"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 cursor-pointer">
            <input
              type="checkbox"
              checked={simulateFailure}
              onChange={(e) => setSimulateFailure(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-sky-600 focus:ring-sky-600"
            />
            <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              <strong className="font-medium text-slate-900 dark:text-slate-100">
                Simulate Automated Test Failure
              </strong>
              <span className="block text-slate-500 dark:text-slate-400 mt-0.5">
                Demonstrates pipeline halt before Docker build so production EC2 containers stay protected.
              </span>
            </span>
          </label>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              {submitting ? 'Triggering...' : 'Push & Run Pipeline'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
