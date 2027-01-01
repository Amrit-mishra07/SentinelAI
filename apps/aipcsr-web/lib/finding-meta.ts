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

export function isValidGitHubPrUrl(url?: string | null): url is string {
  return Boolean(url && /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+$/.test(url));
}
