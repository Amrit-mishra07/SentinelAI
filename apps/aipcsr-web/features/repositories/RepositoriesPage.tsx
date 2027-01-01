'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, FolderGit2, GitBranch, ExternalLink, Play } from 'lucide-react';
import { ErrorState } from '../../components/ui/ErrorState';
import { mapApiError } from '../../lib/error-mapper';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { formatRelative } from '../../lib/formatters';
import { isValidGitHubRepoUrl } from '../../lib/finding-meta';
import { ConnectRepoModal } from './ConnectRepoModal';
import { useToast } from '../../hooks/useToast';
import { apiClient } from '../../lib/api-client';
import { Repository } from '../../types';

export const RepositoriesPage: React.FC = () => {
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scanningId, setScanningId] = useState<string | null>(null);
  const { toast } = useToast();
  const router = useRouter();

  const fetchRepositories = async () => {
    try {
      const response = await apiClient.get('/repository/list');
      setRepositories(response.data);
      setError(null);
    } catch (err) {
      setError(mapApiError(err));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(fetchRepositories);
  }, []);

  const triggerScan = async (repo: Repository) => {
    if (scanningId) return;
    setScanningId(repo.id);
    try {
      const { data } = await apiClient.post<{ id: string }>('/scan/create', {
        repository: repo.id,
        branch: repo.default_branch,
      });
      toast.success(`Scan queued for ${repo.name}.`);
      router.push(`/scans/${data.id}`);
    } catch (err) {
      toast.error(mapApiError(err));
    } finally {
      setScanningId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-sentinel-text-primary tracking-tight">Repositories</h1>
          <p className="text-[13px] text-sentinel-text-secondary mt-0.5">
            Connected GitHub repositories and their latest static analysis state.
          </p>
        </div>

        <Button
          leftIcon={<Plus className="w-3.5 h-3.5" />}
          onClick={() => setConnectModalOpen(true)}
        >
          Connect repository
        </Button>
      </div>

      <div className="bg-sentinel-panel border border-sentinel-border rounded-lg overflow-hidden">
        {error ? (
          <ErrorState description={error} onRetry={fetchRepositories} />
        ) : isLoading ? (
          <div className="p-4 space-y-2">
            <div className="h-9 bg-sentinel-elevated rounded" />
            <div className="h-12 bg-sentinel-elevated rounded" />
          </div>
        ) : repositories.length === 0 ? (
          <EmptyState
            icon={<FolderGit2 className="w-10 h-10 text-sentinel-text-tertiary" strokeWidth={1.5} />}
            title="No repositories connected"
            description="Connect a GitHub repository to start scanning for vulnerabilities."
          />
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Connected repositories table">
            <table className="w-full text-left whitespace-nowrap border-collapse">
              <caption className="sr-only">Connected GitHub repositories</caption>
              <thead>
                <tr className="border-b border-sentinel-border-muted text-[11px] uppercase tracking-wider font-medium text-sentinel-text-secondary bg-sentinel-inset">
                  <th scope="col" className="px-3.5 py-3 xl:px-5">Repository</th>
                  <th scope="col" className="px-3.5 py-3 xl:px-5">Default Branch</th>
                  <th scope="col" className="px-3.5 py-3 xl:px-5">Last Scanned</th>
                  <th scope="col" className="px-3.5 py-3 xl:px-5">Vulns / Risk</th>
                  <th scope="col" className="px-3.5 py-3 xl:px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sentinel-border-muted">
                {repositories.map((repo) => (
                  <tr key={repo.id} className="hover:bg-sentinel-elevated transition-colors duration-100">
                    <td className="px-3.5 py-3 xl:px-5">
                      <span className="inline-flex items-center gap-2 font-mono text-[13px] text-sentinel-text-primary max-w-[220px]" title={repo.url}>
                        <FolderGit2 className="w-4 h-4 shrink-0 text-sentinel-text-tertiary" strokeWidth={1.75} aria-hidden="true" />
                        <span className="truncate">{repo.name}</span>
                      </span>
                    </td>
                    <td className="px-3.5 py-3 xl:px-5 text-[12px] font-mono text-sentinel-text-secondary">
                      <span className="inline-flex items-center gap-1.5">
                        <GitBranch className="w-3.5 h-3.5 opacity-70 shrink-0" aria-hidden="true" />
                        {repo.default_branch}
                      </span>
                    </td>
                    <td className="px-3.5 py-3 xl:px-5 text-[12px] text-sentinel-text-secondary tabular-nums">
                      {repo.last_scan_at ? formatRelative(repo.last_scan_at) : 'Never'}
                    </td>
                    <td className="px-3.5 py-3 xl:px-5">
                      {repo.last_scan_severity ? (
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] font-medium tabular-nums text-sentinel-text-primary">
                            {repo.total_vulnerabilities ?? 0}
                          </span>
                          <Badge variant={repo.last_scan_severity} size="sm" />
                        </div>
                      ) : repo.last_scan_at ? (
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] font-medium tabular-nums text-sentinel-text-primary">
                            {repo.total_vulnerabilities ?? 0}
                          </span>
                          <Badge variant="clean" size="sm" />
                        </div>
                      ) : (
                        <span className="text-sentinel-text-tertiary text-[12px]">—</span>
                      )}
                    </td>
                    <td className="px-3.5 py-3 xl:px-5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          leftIcon={<ExternalLink className="w-3 h-3" />}
                          disabled={!isValidGitHubRepoUrl(repo.url)}
                          onClick={() => {
                            if (isValidGitHubRepoUrl(repo.url)) {
                              window.open(repo.url.trim(), '_blank', 'noopener,noreferrer');
                            } else {
                              toast.error('Repository URL is not a valid HTTPS GitHub link.');
                            }
                          }}
                        >
                          View on GitHub
                        </Button>
                        <Button
                          size="sm"
                          loading={scanningId === repo.id}
                          disabled={!!scanningId}
                          leftIcon={<Play className="w-3 h-3" />}
                          onClick={() => triggerScan(repo)}
                        >
                          Scan now
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConnectRepoModal
        isOpen={connectModalOpen}
        onClose={() => setConnectModalOpen(false)}
        onSuccess={() => {
          fetchRepositories();
        }}
      />
    </div>
  );
};
