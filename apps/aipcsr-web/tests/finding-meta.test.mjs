import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../lib/finding-meta.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2020 } });
const { isValidGitHubPrUrl, isValidGitHubRepoUrl, getDraftPrEligibility } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputText).toString('base64')
);

test('isValidGitHubPrUrl matches backend contract strictly', () => {
  assert.equal(isValidGitHubPrUrl('https://github.com/org-1/my_repo.js/pull/42'), true);
  assert.equal(isValidGitHubPrUrl('https://github.com/org/repo/pull/0'), false);
  assert.equal(isValidGitHubPrUrl('http://github.com/org/repo/pull/1'), false);
  assert.equal(isValidGitHubPrUrl('https://github.com/org name/repo/pull/1'), false);
  assert.equal(isValidGitHubPrUrl('https://evil.example/org/repo/pull/1'), false);
});

test('isValidGitHubRepoUrl requires HTTPS github.com owner/repo without creds or query', () => {
  assert.equal(isValidGitHubRepoUrl('https://github.com/octocat/hello-world'), true);
  assert.equal(isValidGitHubRepoUrl('https://github.com/octocat/hello-world.git'), true);
  assert.equal(isValidGitHubRepoUrl('http://github.com/octocat/hello-world'), false);
  assert.equal(isValidGitHubRepoUrl('github.com/octocat/hello-world'), false);
  assert.equal(isValidGitHubRepoUrl('https://user:pass@github.com/octocat/hello-world'), false);
  assert.equal(isValidGitHubRepoUrl('https://github.com/octocat/hello-world?x=1'), false);
  assert.equal(isValidGitHubRepoUrl('https://github.com/octocat/..'), false);
  assert.equal(isValidGitHubRepoUrl('javascript:alert(1)'), false);
});

test('getDraftPrEligibility mirrors backend rules', () => {
  const base = {
    patch_status: 'pending',
    ai_patch: '--- a/app.py\n+++ b/app.py\n@@ -1 +1 @@\n-a\n+b',
    ai_status: 'generated',
    file_path: 'src/app.py',
    source_sha: 'abc123',
  };
  assert.equal(getDraftPrEligibility(base, { status: 'completed', commit_hash: 'abc123' }).eligible, true);
  assert.equal(getDraftPrEligibility({ ...base, file_path: 'src/app.ts' }, { status: 'completed', commit_hash: 'abc123' }).eligible, false);
  assert.equal(getDraftPrEligibility({ ...base, ai_status: 'unavailable' }, { status: 'completed', commit_hash: 'abc123' }).eligible, false);
  assert.equal(getDraftPrEligibility({ ...base, source_sha: 'other' }, { status: 'completed', commit_hash: 'abc123' }).eligible, false);
  assert.equal(getDraftPrEligibility(base, { status: 'scanning', commit_hash: 'abc123' }).eligible, false);
  assert.equal(getDraftPrEligibility({ ...base, source_sha: null }).eligible, false);
});
