'use client';

import { useRouter } from 'next/navigation';
import React, { useState, useEffect } from 'react';
import { ErrorState } from '../../components/ui/ErrorState';
import { mapApiError } from '../../lib/error-mapper';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { formatRelative } from '../../lib/formatters';
import { apiClient } from '../../lib/api-client';
import { Report } from '../../types';
import { SearchX, FolderGit2, FileText } from 'lucide-react';

export const ReportsPage: React.FC = () => {
  const router = useRouter();
  const [reports, setReports] = useState<Report[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchReports = async () => {
    try {
      const response = await apiClient.get('/report/list/all');
      setReports(response.data);
      setError(null);
    } catch (err) {
      setError(mapApiError(err));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(fetchReports);
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold text-sentinel-text-primary tracking-tight">Reports</h1>
        <p className="text-[13px] text-sentinel-text-secondary mt-0.5">
          Download or view security audit summaries and generated security reports.
        </p>
      </div>

      <div className="bg-sentinel-panel border border-sentinel-border rounded-lg overflow-hidden">
        {error ? (
          <ErrorState description={error} onRetry={fetchReports} />
        ) : isLoading ? (
          <div className="p-4 space-y-2">
            <div className="h-9 bg-sentinel-elevated rounded" />
            <div className="h-12 bg-sentinel-elevated rounded" />
          </div>
        ) : reports.length === 0 ? (
          <EmptyState
            icon={<SearchX className="w-10 h-10 text-sentinel-text-tertiary" strokeWidth={1.5} />}
            title="No reports generated"
            description="Run a repository security scan first to generate security reports."
          />
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Security reports table">
            <table className="w-full text-left whitespace-nowrap border-collapse">
              <caption className="sr-only">Generated security reports</caption>
              <thead>
                <tr className="border-b border-sentinel-border-muted text-[11px] uppercase tracking-wider font-medium text-sentinel-text-secondary bg-sentinel-inset">
                  <th scope="col" className="px-2.5 py-3 xl:px-5">ID</th>
                  <th scope="col" className="px-2.5 py-3 xl:px-5">Repository</th>
                  <th scope="col" className="px-2.5 py-3 xl:px-5">Vulnerabilities</th>
                  <th scope="col" className="px-2.5 py-3 xl:px-5">Overall Risk</th>
                  <th scope="col" className="px-2.5 py-3 xl:px-5">Generated At</th>
                  <th scope="col" className="px-2.5 py-3 xl:px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sentinel-border-muted">
                {reports.map((report) => (
                  <tr key={report.id} className="hover:bg-sentinel-elevated transition-colors duration-100">
                    <td className="px-2.5 py-3 xl:px-5">
                      <span className="font-mono text-[12px] text-sentinel-text-secondary">
                        #{report.id.substring(0, 6)}
                      </span>
                    </td>
                    <td className="px-2.5 py-3 xl:px-5 font-mono text-[12px] text-sentinel-text-primary">
                      <span className="inline-flex items-center max-w-[180px] xl:max-w-[200px]" title={report.repository_name}>
                        <FolderGit2 className="w-3.5 h-3.5 mr-2 shrink-0 text-sentinel-text-tertiary" strokeWidth={1.75} aria-hidden="true" />
                        <span className="truncate">{report.repository_name}</span>
                      </span>
                    </td>
                    <td className="px-2.5 py-3 xl:px-5 text-[12px] text-sentinel-text-primary font-medium tabular-nums">
                      {report.vulnerabilities_count} {report.vulnerabilities_count === 1 ? 'finding' : 'findings'}
                    </td>
                    <td className="px-2.5 py-3 xl:px-5">
                      {report.severity ? (
                        <Badge variant={report.severity} size="sm" />
                      ) : (
                        <span className="text-[12px] text-sentinel-text-secondary">
                          {report.status === 'ready' && report.vulnerabilities_count === 0 ? 'Clean' : 'Unavailable'}
                        </span>
                      )}
                    </td>
                    <td className="px-2.5 py-3 xl:px-5 text-[12px] text-sentinel-text-secondary tabular-nums">
                      {formatRelative(report.created_at)}
                    </td>
                    <td className="px-2.5 py-3 xl:px-5 text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<FileText className="w-3.5 h-3.5" />}
                        onClick={() => router.push(`/reports/${report.scan_id}`)}
                      >
                        View Report
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
