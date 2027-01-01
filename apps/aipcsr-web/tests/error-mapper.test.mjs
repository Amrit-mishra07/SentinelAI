import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const axios = require('axios');

const source = readFileSync(new URL('../lib/error-mapper.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
const mod = { exports: {} };
new Function('require', 'exports', 'module', outputText)(
  (id) => (id === 'axios' ? axios : require(id)),
  mod.exports,
  mod
);
const { mapApiError, mapApiErrorAsync } = mod.exports;

test('mapApiError extracts FastAPI string and array details', () => {
  const stringErr = new axios.AxiosError('Bad Request', 'ERR_BAD_REQUEST', {}, {}, { status: 400, data: { detail: 'Invalid branch' } });
  assert.equal(mapApiError(stringErr), 'Invalid branch');

  const listErr = new axios.AxiosError('Unprocessable', 'ERR_BAD_REQUEST', {}, {}, { status: 422, data: { detail: [{ msg: 'Field required' }, { msg: 'Invalid URL' }] } });
  assert.equal(mapApiError(listErr), 'Field required; Invalid URL');
});

test('mapApiErrorAsync extracts detail from JSON Blob responses', async () => {
  const blob = new Blob([JSON.stringify({ detail: 'PDF report is still being generated' })], { type: 'application/json' });
  const blobErr = new axios.AxiosError('Conflict', 'ERR_BAD_REQUEST', {}, {}, { status: 409, data: blob });
  assert.equal(await mapApiErrorAsync(blobErr), 'PDF report is still being generated');
});
