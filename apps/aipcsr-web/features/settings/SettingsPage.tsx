'use client';

import { useCallback, useEffect, useState } from 'react';
import { Moon, Sun, Lock } from 'lucide-react';
import { useTheme } from '../../components/ui/ThemeProvider';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { ErrorState } from '../../components/ui/ErrorState';
import { apiClient } from '../../lib/api-client';
import { mapApiError } from '../../lib/error-mapper';
import { useToast } from '../../hooks/useToast';
import { GitHubConnections, NotificationSettings } from './IntegrationSettings';
import { cn } from '../../lib/utils';

interface Integrations {
  has_github_token: boolean;
  has_openai_key: boolean;
}

export function SettingsPage({ callbackStatus }: { callbackStatus?: string }) {
  const { theme, toggleTheme } = useTheme();
  const [integrations, setIntegrations] = useState<Integrations | null>(null);
  const [githubToken, setGithubToken] = useState('');
  const [openAiKey, setOpenAiKey] = useState('');
  const [removeGithub, setRemoveGithub] = useState(false);
  const [removeOpenAi, setRemoveOpenAi] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const load = useCallback(async () => {
    try {
      setIntegrations((await apiClient.get<Integrations>('/auth/integrations')).data);
      setError(null);
    } catch (err) {
      setError(mapApiError(err));
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !integrations) return;
    setBusy(true);
    setError(null);
    const payload: { github_token?: string; openai_api_key?: string } = {};
    if (removeGithub) payload.github_token = '';
    else if (githubToken.trim()) payload.github_token = githubToken.trim();
    if (removeOpenAi) payload.openai_api_key = '';
    else if (openAiKey.trim()) payload.openai_api_key = openAiKey.trim();
    try {
      const response = await apiClient.put<Integrations>('/auth/integrations', payload);
      setIntegrations(response.data);
      setGithubToken('');
      setOpenAiKey('');
      setRemoveGithub(false);
      setRemoveOpenAi(false);
      toast.success('Integration settings saved.');
    } catch (err) {
      setError(mapApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const dirty = Boolean(githubToken.trim() || openAiKey.trim() || removeGithub || removeOpenAi);

  return (
    <div className="space-y-5 max-w-[760px]">
      <div>
        <h1 className="text-[22px] font-semibold text-sentinel-text-primary tracking-tight">Settings</h1>
        <p className="text-[13px] text-sentinel-text-secondary mt-0.5">
          Manage appearance, encrypted credentials, GitHub webhooks, and notification preferences.
        </p>
      </div>

      {/* Appearance */}
      <section className="bg-sentinel-panel border border-sentinel-border rounded-lg p-5 space-y-3">
        <div>
          <h2 className="text-[15px] font-semibold text-sentinel-text-primary">Appearance</h2>
          <p className="text-[12px] text-sentinel-text-secondary mt-0.5">
            Choose between SentinelAI dark and light workbench themes.
          </p>
        </div>
        <div className="inline-flex rounded-md border border-sentinel-border bg-sentinel-inset p-0.5" role="group" aria-label="Theme preference">
          <button
            type="button"
            aria-pressed={theme === 'dark'}
            onClick={() => theme !== 'dark' && toggleTheme()}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent',
              theme === 'dark' ? 'bg-sentinel-panel text-sentinel-text-primary border border-sentinel-border' : 'text-sentinel-text-secondary hover:text-sentinel-text-primary'
            )}
          >
            <Moon className="w-3.5 h-3.5" aria-hidden="true" /> Dark
          </button>
          <button
            type="button"
            aria-pressed={theme === 'light'}
            onClick={() => theme !== 'light' && toggleTheme()}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent',
              theme === 'light' ? 'bg-sentinel-panel text-sentinel-text-primary border border-sentinel-border' : 'text-sentinel-text-secondary hover:text-sentinel-text-primary'
            )}
          >
            <Sun className="w-3.5 h-3.5" aria-hidden="true" /> Light
          </button>
        </div>
      </section>

      {/* API Integrations */}
      <section className="bg-sentinel-panel border border-sentinel-border rounded-lg p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="text-[15px] font-semibold text-sentinel-text-primary">API integrations</h2>
          <p className="text-[12px] text-sentinel-text-secondary inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Encrypted at rest. Credentials are never returned to the browser; leave blank to keep current values.
          </p>
        </div>
        {error && <ErrorState description={error} onRetry={load} />}
        {!integrations ? (
          <p className="text-[13px] text-sentinel-text-secondary">Loading integration status…</p>
        ) : (
          <form onSubmit={save} className="space-y-5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="github-token" className="text-[13px] font-medium text-sentinel-text-primary">
                  GitHub personal access token
                </label>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-sentinel-inset border border-sentinel-border-muted text-sentinel-text-secondary">
                  {integrations.has_github_token ? 'Saved' : 'Not configured'}
                </span>
              </div>
              <Input
                id="github-token"
                type="password"
                autoComplete="new-password"
                placeholder="Enter a new token"
                value={githubToken}
                onChange={(e) => setGithubToken(e.target.value)}
                disabled={busy || removeGithub}
                fullWidth
              />
              <p className="text-[12px] text-sentinel-text-secondary">
                Used for private repositories and draft patch PRs. Grant access only to repositories you intend to scan.
              </p>
              {integrations.has_github_token && (
                <label className="flex items-center gap-2 text-[12px] text-sentinel-text-secondary">
                  <input
                    type="checkbox"
                    checked={removeGithub}
                    onChange={(e) => setRemoveGithub(e.target.checked)}
                    disabled={busy}
                  />
                  Remove saved GitHub token
                </label>
              )}
            </div>

            <div className="space-y-2 pt-3 border-t border-sentinel-border-muted">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="openai-key" className="text-[13px] font-medium text-sentinel-text-primary">
                  OpenAI API key
                </label>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-sentinel-inset border border-sentinel-border-muted text-sentinel-text-secondary">
                  {integrations.has_openai_key ? 'Saved' : 'No user key configured'}
                </span>
              </div>
              <Input
                id="openai-key"
                type="password"
                autoComplete="new-password"
                placeholder="Enter a new API key"
                value={openAiKey}
                onChange={(e) => setOpenAiKey(e.target.value)}
                disabled={busy || removeOpenAi}
                fullWidth
              />
              <p className="text-[12px] text-sentinel-text-secondary">
                The worker uses your saved key when present, otherwise the server key if configured. Source context is sent to the AI provider for analysis.
              </p>
              {integrations.has_openai_key && (
                <label className="flex items-center gap-2 text-[12px] text-sentinel-text-secondary">
                  <input
                    type="checkbox"
                    checked={removeOpenAi}
                    onChange={(e) => setRemoveOpenAi(e.target.checked)}
                    disabled={busy}
                  />
                  Remove saved OpenAI key
                </label>
              )}
            </div>

            <Button type="submit" loading={busy} disabled={!dirty}>
              Save integrations
            </Button>
          </form>
        )}
      </section>

      <GitHubConnections callbackStatus={callbackStatus} />
      <NotificationSettings />
    </div>
  );
}
