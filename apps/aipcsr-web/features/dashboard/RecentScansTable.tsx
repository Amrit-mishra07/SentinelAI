'use client';

import { useRouter } from 'next/navigation';
import React from 'react';
import Link from 'next/link';
import { Scan } from '../../types';
import { formatRelative, formatCommitHash } from '../../lib/formatters';
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { GitBranch, FolderGit2, SearchX, ArrowRight } from 'lucide-react';

interface RecentScansTableProps {
  scans: Scan[];
}

export const RecentScansTable: React.FC<RecentScansTableProps> = ({ scans }) => {
  const router = useRouter();
  if (!scans || scans.length === 0) {
    return (
      <EmptyState
        icon={<SearchX className="w-10 h-10 text-sentinel-text-tertiary" strokeWidth={1.5} />}
        title="No recent scans"
        description="Run a scan against a connected repository to see results here."
      />
    );
  }

  const displayScans = scans.slice(0, 6);

  return (
    <div className="w-full">
      <div
        className="overflow-x-auto rounded-md border border-sentinel-border-muted"
        tabIndex={0}
        role="region"
        aria-label="Recent scans"
      >
        <table className="w-full text-left border-collapse whitespace-nowrap">
          <caption className="sr-only">Recent security scans</caption>
          <thead>
            <tr className="border-b border-sentinel-border-muted text-[11px] font-medium uppercase tracking-wider text-sentinel-text-secondary bg-sentinel-inset">
              <th scope="col" className="px-3 py-2.5">Status</th>
              <th scope="col" className="px-3 py-2.5">Repository</th>
              <th scope="col" className="px-3 py-2.5">Branch / Hash</th>
              <th scope="col" className="px-3 py-2.5">Risk</th>
              <th scope="col" className="px-3 py-2.5 text-right">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sentinel-border-muted">
            {displayScans.map((scan) => (
              <tr
                key={scan.id}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    router.push(`/scans/${scan.id}`);
                  }
                }}
                className="hover:bg-sentinel-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sentinel-accent transition-colors duration-100 cursor-pointer"
                onClick={() => router.push(`/scans/${scan.id}`)}
              >
                <td className="px-3 py-2.5">
                  <Badge variant={scan.status} pulse={scan.status === 'scanning'} />
                </td>
                <td className="px-3 py-2.5 font-mono text-[12px] text-sentinel-text-primary">
                  <Link
                    href={`/scans/${scan.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1.5 max-w-[160px] hover:text-sentinel-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent rounded"
                    title={scan.repository_name}
                  >
                    <FolderGit2 className="w-3.5 h-3.5 shrink-0 text-sentinel-text-tertiary" strokeWidth={1.75} aria-hidden="true" />
                    <span className="truncate">{scan.repository_name}</span>
                  </Link>
                </td>
                <td className="px-3 py-2.5 text-[12px] text-sentinel-text-secondary">
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <GitBranch className="w-3 h-3 opacity-70 shrink-0" aria-hidden="true" />
                    <span>{scan.branch}</span>
                    {scan.commit_hash && (
                      <span className="text-sentinel-text-tertiary">· {formatCommitHash(scan.commit_hash)}</span>
                    )}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  {scan.status === 'completed' ? (
                    scan.severity ? <Badge variant={scan.severity} /> : <Badge variant="clean" />
                  ) : (
                    <span className="text-sentinel-text-tertiary text-[12px]">—</span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right text-[12px] text-sentinel-text-secondary tabular-nums">
                  {formatRelative(scan.created_at)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="pt-3 text-right">
        <Link
          href="/scans"
          className="text-[12px] text-sentinel-accent hover:underline font-medium inline-flex items-center gap-1"
        >
          View all scans <ArrowRight className="w-3 h-3" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
};
