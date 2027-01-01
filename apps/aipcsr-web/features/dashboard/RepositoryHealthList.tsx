'use client';

import React from 'react';
import Link from 'next/link';
import { Repository } from '../../types';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { formatRelative } from '../../lib/formatters';
import { SEVERITY_COLORS } from '../../lib/constants';
import { Plus, FolderGit2 } from 'lucide-react';

interface RepositoryHealthListProps {
  repositories: Repository[];
}

export const RepositoryHealthList: React.FC<RepositoryHealthListProps> = ({ repositories }) => {
  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto space-y-2 mb-4">
        {repositories.length === 0 ? (
          <p className="text-[13px] text-sentinel-text-tertiary py-6 text-center">
            No repositories connected yet.
          </p>
        ) : (
          repositories.map((repo) => {
            const color = repo.last_scan_severity
              ? SEVERITY_COLORS[repo.last_scan_severity]
              : 'var(--color-border)';

            return (
              <Link
                key={repo.id}
                href="/repositories"
                className="flex items-center justify-between p-3 bg-sentinel-inset border border-sentinel-border-muted rounded-md hover:bg-sentinel-elevated transition-colors duration-100 relative overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent"
                style={{ borderLeftWidth: '2px', borderLeftColor: color }}
              >
                <div className="flex flex-col min-w-0 pr-3">
                  <span className="font-mono text-[12px] text-sentinel-text-primary truncate inline-flex items-center gap-1.5">
                    <FolderGit2 className="w-3.5 h-3.5 text-sentinel-text-tertiary shrink-0" aria-hidden="true" />
                    <span className="truncate">{repo.name}</span>
                  </span>
                  <span className="text-[11px] text-sentinel-text-secondary mt-0.5 tabular-nums">
                    {repo.last_scan_at ? `Scanned ${formatRelative(repo.last_scan_at)}` : 'Never scanned'}
                  </span>
                </div>
                <div className="shrink-0">
                  {repo.last_scan_severity ? (
                    <Badge variant={repo.last_scan_severity} />
                  ) : repo.last_scan_at ? (
                    <Badge variant="clean" />
                  ) : (
                    <span className="text-[11px] text-sentinel-text-tertiary">Unscanned</span>
                  )}
                </div>
              </Link>
            );
          })
        )}
      </div>

      <div className="pt-3 mt-auto border-t border-sentinel-border-muted">
        <Link href="/repositories" className="block">
          <Button variant="secondary" fullWidth leftIcon={<Plus className="w-3.5 h-3.5" />}>
            Manage repositories
          </Button>
        </Link>
      </div>
    </div>
  );
};
