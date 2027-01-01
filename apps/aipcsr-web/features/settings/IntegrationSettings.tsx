'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { GitBranch, AlertTriangle, Copy, Check } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { apiClient } from '../../lib/api-client';
import { mapApiError } from '../../lib/error-mapper';
import { Repository } from '../../types';
import { usePolling } from '../../hooks/usePolling';
import { cn } from '../../lib/utils';

interface Connection {
  id: string;
  repository_id: string;
  active: boolean;
  webhook_url: string;
}
interface CreatedConnection extends Connection {
  webhook_secret: string;
  instructions: string;
}
interface Preferences {
  email_enabled: boolean;
  high_severity_only: boolean;
  delivery_available: boolean;
}
interface Delivery {
  id: string;
  event_type: string;
  status: string;
  attempts: number;
  error_message?: string | null;
  created_at: string;
}

export function GitHubConnections({ callbackStatus }: { callbackStatus?: string }) {
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [created, setCreated] = useState<CreatedConnection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'url' | 'secret' | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const copyValue = async (value: string, field: 'url' | 'secret') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedField(null), 1800);
    } catch {
      setError('Could not copy to clipboard.');
    }
  };

  const load = useCallback(async () => {
    try {
      const [repos, configured] = await Promise.all([
        apiClient.get<Repository[]>('/repository/list'),
        apiClient.get<Connection[]>('/integrations/github/repositories'),
      ]);
      setRepositories(repos.data);
      setConnections(configured.data);
      setError(null);
    } catch (err) {
      setError(mapApiError(err));
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const connectAccount = async () => {
    setBusy('oauth');
    setError(null);
    try {
      const { data } = await apiClient.get<{ authorization_url: string }>('/integrations/github/oauth/start');
      const target = new URL(data.authorization_url);
      if (target.protocol !== 'https:' || target.hostname !== 'github.com') {
        throw new Error('The server returned an invalid GitHub authorization URL.');
      }
      window.location.assign(target.href);
    } catch (err) {
      setError(mapApiError(err));
      setBusy(null);
    }
  };

  const configure = async (id: string, active: boolean) => {
    setBusy(id);
    setError(null);
    setCreated(null);
    try {
      if (active) {
        await apiClient.delete('/integrations/github/repositories/' + encodeURIComponent(id));
      } else {
        const { data } = await apiClient.post<CreatedConnection>('/integrations/github/repositories/' + encodeURIComponent(id));
        setCreated(data);
      }
      await load();
    } catch (err) {
      setError(mapApiError(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="bg-sentinel-panel border border-sentinel-border rounded-lg p-5 space-y-4">
      <div className="space-y-1">
        <h2 className="text-[15px] font-semibold text-sentinel-text-primary">Continuous GitHub review</h2>
        <p className="text-[12px] text-sentinel-text-secondary">
          Authorize GitHub through the configured OAuth app, or use your saved personal access token. Repository admin access is required for signed webhooks.
        </p>
      </div>
      {callbackStatus && (
        <p role="status" className="text-[13px] px-3 py-2 rounded-md border border-sentinel-border bg-sentinel-inset">
          {callbackStatus === 'connected'
            ? 'GitHub account connected.'
            : callbackStatus === 'denied'
              ? 'GitHub authorization was cancelled.'
              : 'GitHub authorization failed. Please reconnect.'}
        </p>
      )}
      <Button variant="secondary" onClick={connectAccount} loading={busy === 'oauth'} disabled={!!busy}>
        Connect GitHub account
      </Button>
      {error && <ErrorState description={error} onRetry={load} />}
      {created && (
        <div className="border border-sentinel-accent bg-sentinel-inset rounded-md p-4 space-y-3">
          <p className="text-[13px] font-medium text-sentinel-text-primary">Add this webhook in your GitHub repository settings</p>
          <p className="text-[12px] text-sentinel-text-secondary">
            The secret is shown once. Keep it private and select application/json with push and pull request events. Fork pull requests are not scanned automatically.
          </p>
          <label className="block text-[12px] text-sentinel-text-secondary">
            Payload URL
            <div className="mt-1 flex gap-2">
              <input
                readOnly
                value={created.webhook_url}
                className="flex-1 min-w-0 bg-sentinel-panel border border-sentinel-border rounded-md p-2 text-[12px] font-mono text-sentinel-text-primary"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                aria-label="Copy webhook payload URL"
                onClick={() => copyValue(created.webhook_url, 'url')}
                leftIcon={copiedField === 'url' ? <Check className="w-3.5 h-3.5 text-sentinel-clean" /> : <Copy className="w-3.5 h-3.5" />}
              >
                {copiedField === 'url' ? 'Copied' : 'Copy'}
              </Button>
            </div>
          </label>
          <label className="block text-[12px] text-sentinel-text-secondary">
            Webhook secret
            <div className="mt-1 flex gap-2">
              <input
                readOnly
                value={created.webhook_secret}
                className="flex-1 min-w-0 bg-sentinel-panel border border-sentinel-border rounded-md p-2 text-[12px] font-mono text-sentinel-text-primary"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                aria-label="Copy webhook secret"
                onClick={() => copyValue(created.webhook_secret, 'secret')}
                leftIcon={copiedField === 'secret' ? <Check className="w-3.5 h-3.5 text-sentinel-clean" /> : <Copy className="w-3.5 h-3.5" />}
              >
                {copiedField === 'secret' ? 'Copied' : 'Copy'}
              </Button>
            </div>
          </label>
          <Button size="sm" variant="ghost" onClick={() => setCreated(null)}>
            Hide secret
          </Button>
        </div>
      )}
      {repositories.length === 0 ? (
        <p className="text-[13px] text-sentinel-text-secondary">Connect a repository first to enable automatic reviews.</p>
      ) : (
        <ul className="divide-y divide-sentinel-border-muted border border-sentinel-border-muted rounded-md bg-sentinel-inset">
          {repositories.map((repo) => {
            const connection = connections.find((item) => item.repository_id === repo.id && item.active);
            return (
              <li key={repo.id} className="px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <GitBranch className="w-3.5 h-3.5 text-sentinel-text-tertiary shrink-0" aria-hidden="true" />
                    <p className="text-[13px] font-mono font-medium text-sentinel-text-primary truncate">{repo.name}</p>
                    <span
                      className={cn(
                        'text-[11px] px-2 py-0.5 rounded-md border',
                        connection
                          ? 'bg-sentinel-passed-subtle border-sentinel-completed/35 text-sentinel-completed'
                          : 'bg-sentinel-elevated border-sentinel-border text-sentinel-text-secondary'
                      )}
                    >
                      {connection ? 'Active' : 'Not configured'}
                    </span>
                  </div>
                  <p className="text-[11px] text-sentinel-text-secondary ml-5">
                    {connection ? 'Signed event receiver enabled; configure the webhook in GitHub.' : 'Manual scans only'}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={connection ? 'ghost' : 'secondary'}
                  loading={busy === repo.id}
                  disabled={!!busy}
                  onClick={() => configure(repo.id, !!connection)}
                >
                  {connection ? 'Disable receiver' : 'Configure webhook'}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-[11px] text-sentinel-text-tertiary">
        Disabling a receiver stops event processing here. Remove its webhook in GitHub separately.
      </p>
    </section>
  );
}

export function NotificationSettings() {
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRetry, setConfirmRetry] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    try {
      const [prefs, outbox] = await Promise.all([
        apiClient.get<Preferences>('/notifications/preferences'),
        apiClient.get<Delivery[]>('/notifications/outbox?limit=20'),
      ]);
      setPreferences(prefs.data);
      setDeliveries(outbox.data);
      setError(null);
    } catch (err) {
      setError(mapApiError(err));
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  usePolling(load, 10000, !!preferences?.delivery_available && deliveries.some((item) => ['pending', 'sending'].includes(item.status)));

  const save = async () => {
    if (!preferences) return;
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      const { data } = await apiClient.put<Preferences>('/notifications/preferences', {
        email_enabled: preferences.email_enabled,
        high_severity_only: preferences.high_severity_only,
      });
      setPreferences(data);
      setSaved(true);
    } catch (err) {
      setError(mapApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const retry = async (item: Delivery) => {
    if (item.status === 'unknown' && confirmRetry !== item.id) {
      setConfirmRetry(item.id);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiClient.post('/notifications/outbox/' + encodeURIComponent(item.id) + '/retry', {
        confirm_duplicate_risk: item.status === 'unknown',
      });
      setConfirmRetry(null);
      await load();
    } catch (err) {
      setError(mapApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="bg-sentinel-panel border border-sentinel-border rounded-lg p-5 space-y-4">
      <h2 className="text-[15px] font-semibold text-sentinel-text-primary">Email notifications</h2>
      {error && <ErrorState description={error} onRetry={load} />}
      {!preferences ? (
        <p className="text-[13px] text-sentinel-text-secondary">Loading notification settings…</p>
      ) : (
        <>
          <div
            className={cn(
              'flex items-start gap-2 text-[12px] rounded-md border px-3 py-2.5',
              preferences.delivery_available
                ? 'bg-sentinel-passed-subtle border-sentinel-completed/35 text-sentinel-completed'
                : 'bg-sentinel-warning-subtle border-sentinel-warning/40 text-sentinel-warning'
            )}
          >
            {!preferences.delivery_available && (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <p>
              {preferences.delivery_available
                ? 'Email delivery is configured. Notifications are sent to your account email.'
                : 'Server email delivery (SMTP) is not configured on this instance. Your preferences are saved, and eligible events remain queued until the provider is configured.'}
            </p>
          </div>
          <label className="flex items-center gap-2.5 text-[13px] text-sentinel-text-primary">
            <input
              type="checkbox"
              checked={preferences.email_enabled}
              disabled={busy}
              onChange={(e) => {
                setSaved(false);
                setPreferences({ ...preferences, email_enabled: e.target.checked });
              }}
            />
            Email me when scans complete
          </label>
          <label className="flex items-center gap-2.5 text-[13px] text-sentinel-text-primary">
            <input
              type="checkbox"
              checked={preferences.high_severity_only}
              disabled={busy || !preferences.email_enabled}
              onChange={(e) => {
                setSaved(false);
                setPreferences({ ...preferences, high_severity_only: e.target.checked });
              }}
            />
            Only scans with high or critical findings
          </label>
          <div className="flex items-center gap-3">
            <Button onClick={save} loading={busy}>
              Save notification preferences
            </Button>
            {saved && <p role="status" className="text-[12px] text-sentinel-clean">Preferences saved.</p>}
          </div>
        </>
      )}
      {deliveries.length > 0 && (
        <div className="space-y-2 pt-3 border-t border-sentinel-border-muted">
          <h3 className="text-[13px] font-semibold text-sentinel-text-primary">Recent delivery attempts</h3>
          <ul className="divide-y divide-sentinel-border-muted">
            {deliveries.map((item) => (
              <li key={item.id} className="py-2.5 space-y-1.5">
                <p className="text-[12px] tabular-nums text-sentinel-text-primary">
                  {item.event_type ? item.event_type.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : 'Notification'} · {item.status} · {item.attempts} attempt(s)
                </p>
                {item.error_message && <p className="text-[11px] text-sentinel-text-secondary">{item.error_message}</p>}
                {item.status === 'unknown' && confirmRetry === item.id && (
                  <p role="alert" className="text-[11px] text-sentinel-high">
                    Delivery may already have succeeded. Retrying may send another email. Check your provider first.
                  </p>
                )}
                {['failed', 'unknown'].includes(item.status) && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy || !preferences?.delivery_available}
                    onClick={() => retry(item)}
                  >
                    {confirmRetry === item.id ? 'Confirm resend despite duplicate risk' : 'Retry delivery'}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
