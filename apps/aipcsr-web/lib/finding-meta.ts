import { Vulnerability } from '../types';

export interface DiffStats {
  added: number;
  removed: number;
  files: number;
}

export interface AutomatedCheckInfo {
  label: string;
  tone: 'passed' | 'failed' | 'manual' | 'none';
  checks: string[];
  error?: string;
}

export interface SecurityReviewInfo {
  label: string;
  tone: 'review' | 'pr' | 'dismissed' | 'validating' | 'legacy';
}

export function getScannerEngine(ruleId: string): string {
  const normalized = ruleId.toLowerCase();
  if (normalized.startsWith('bandit') || /^b\d{3}\b/.test(normalized)) return 'Bandit';
  if (normalized.startsWith('semgrep')) return 'Semgrep';
  if (normalized.startsWith('eslint')) return 'ESLint';
  return 'Scanner';
}

export function getBoundaryTag(vuln: Pick<Vulnerability, 'rule_id' | 'message'>): string | null {
  const text = `${vuln.rule_id} ${vuln.message}`.toLowerCase();
  if (text.includes('sql') || text.includes('b608')) return 'SQL';
  if (text.includes('secret') || text.includes('token') || text.includes('password') || text.includes('api_key') || text.includes('api key')) return 'Secret';
  if (text.includes('eval') || text.includes('exec') || text.includes('subprocess') || text.includes('shell')) return 'Code Exec';
  if (text.includes('auth') || text.includes('jwt') || text.includes('csrf') || text.includes('cors')) return 'Auth';
  if (text.includes('path traversal') || text.includes('ssrf') || text.includes('redirect')) return 'Boundary';
  return null;
}

export function getDiffStats(patch?: string | null): DiffStats | null {
  if (!patch) return null;
  let added = 0;
  let removed = 0;
  let files = 0;
  for (const line of patch.split('\n')) {
    if (line.startsWith('+++ ')) {
      files += 1;
    } else if (line.startsWith('+') && !line.startsWith('+++')) {
      added += 1;
    } else if (line.startsWith('-') && !line.startsWith('---')) {
      removed += 1;
    }
  }
  if (added === 0 && removed === 0) return null;
  return { added, removed, files: Math.max(files, 1) };
}

export function getAutomatedCheck(vuln: Pick<Vulnerability, 'validation' | 'file_path' | 'ai_patch'>): AutomatedCheckInfo {
  const validation = vuln.validation && typeof vuln.validation === 'object'
    ? (vuln.validation as { status?: unknown; checks?: unknown; error?: unknown })
    : null;
  const status = typeof validation?.status === 'string' ? validation.status : null;
  const checks = Array.isArray(validation?.checks)
    ? validation.checks.filter((item): item is string => typeof item === 'string')
    : [];
  const error = typeof validation?.error === 'string' ? validation.error : undefined;

  if (status === 'passed') {
    const label = checks.includes('python_ast')
      ? 'Diff + Python AST passed'
      : 'Diff checks passed';
    return { label, tone: 'passed', checks, error };
  }
  if (status === 'failed') {
    return { label: 'Validation failed', tone: 'failed', checks, error };
  }
  if (status === 'not_run' && vuln.file_path && !vuln.file_path.endsWith('.py')) {
    return { label: 'Manual review only (non-Python)', tone: 'manual', checks, error };
  }
  if (vuln.ai_patch && vuln.file_path && !vuln.file_path.endsWith('.py')) {
    return { label: 'Manual review only (non-Python)', tone: 'manual', checks, error };
  }
  return { label: 'Validation not run', tone: 'none', checks, error };
}

export function getSecurityReview(vuln: Pick<Vulnerability, 'patch_status'>): SecurityReviewInfo {
  switch (vuln.patch_status) {
    case 'pr_opened':
      return { label: 'Draft PR opened · unmerged', tone: 'pr' };
    case 'validating':
      return { label: 'Validating patch', tone: 'validating' };
    case 'rejected':
      return { label: 'Dismissed', tone: 'dismissed' };
    case 'applied':
      return { label: 'Legacy applied', tone: 'legacy' };
    default:
      return { label: 'Human review required', tone: 'review' };
  }
}

export interface DraftPrEligibility {
  eligible: boolean;
  reason: string | null;
}

export function isValidGitHubPrUrl(url?: string | null): url is string {
  return Boolean(url && /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+\/pull\/[1-9][0-9]*$/.test(url));
}

export function isValidGitHubRepoUrl(url?: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'github.com' || parsed.username || parsed.password || parsed.port || parsed.search || parsed.hash) {
      return false;
    }
    const parts = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/');
    if (parts.length !== 2) return false;
    const [owner, rawRepo] = parts;
    const repo = rawRepo.endsWith('.git') ? rawRepo.slice(0, -4) : rawRepo;
    return (
      /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(owner) &&
      /^[A-Za-z0-9_.-]{1,100}$/.test(repo) &&
      repo !== '.' &&
      repo !== '..'
    );
  } catch {
    return false;
  }
}

export function getDraftPrEligibility(
  vuln: Pick<Vulnerability, 'patch_status' | 'ai_patch' | 'ai_status' | 'file_path' | 'source_sha'>,
  scan?: { status?: string; commit_hash?: string | null }
): DraftPrEligibility {
  const activeState = !vuln.patch_status || vuln.patch_status === 'pending' || vuln.patch_status === 'failed';
  if (!activeState) {
    return { eligible: false, reason: null };
  }
  if (!vuln.ai_patch || vuln.ai_status === 'unavailable' || vuln.ai_status === 'failed') {
    return { eligible: false, reason: 'A usable AI patch is not available for this finding.' };
  }
  const baseName = vuln.file_path.split('/').pop() || vuln.file_path;
  if (!baseName.endsWith('.py') || baseName === '.py') {
    return { eligible: false, reason: 'Validated draft PRs currently support Python (.py) files only.' };
  }
  if (scan) {
    if (scan.status && scan.status !== 'completed') {
      return { eligible: false, reason: 'Wait for the scan to complete before opening a draft PR.' };
    }
    if (!scan.commit_hash || !vuln.source_sha || vuln.source_sha !== scan.commit_hash) {
      return { eligible: false, reason: 'Matching source snapshot for this scan commit is required.' };
    }
  } else if (vuln.source_sha === null || vuln.source_sha === '') {
    return { eligible: false, reason: 'Matching source snapshot is unavailable for this finding.' };
  }
  return { eligible: true, reason: null };
}
