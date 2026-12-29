/**
 * Zero-dependency unit and integration tests for dev-workflow scripts
 * (uses Node.js built-in `node:test` and `node:assert/strict`).
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  computeRepoSlug,
  parseSimpleYaml,
  validateIcmRoot,
} from '../skills/dev-workflow/scripts/lib/config.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RESOLVE_SCRIPT = path.join(REPO_ROOT, 'skills/dev-workflow/scripts/resolve-context.mjs');
const ICM_SCRIPT = path.join(REPO_ROOT, 'skills/dev-workflow/scripts/icm.mjs');

/**
 * Run a test body with an isolated temporary directory that is always removed afterward.
 */
function withTempDir(fn) {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-workflow-test-'));
  try {
    return fn(tempRoot);
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

/**
 * Execute a CLI script and return parsed JSON stdout + exit status.
 */
function runCli(scriptPath, args) {
  try {
    const stdout = execFileSync(process.execPath, [scriptPath, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout, stderr: '', json: JSON.parse(stdout) };
  } catch (err) {
    const stdout = err.stdout ? String(err.stdout) : '';
    const stderr = err.stderr ? String(err.stderr) : '';
    let json = null;
    try {
      json = stdout ? JSON.parse(stdout) : null;
    } catch {
      json = null;
    }
    return { status: err.status ?? 1, stdout, stderr, json };
  }
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

describe('config helpers', () => {
  it('normalizes repo slugs and falls back to "workspace"', () => {
    assert.equal(computeRepoSlug('/tmp/My_Repo.API!!'), 'my-repo-api');
    assert.equal(computeRepoSlug('/tmp/---'), 'workspace');
  });

  it('parses simple YAML with quotes, inline comments, and unknown keys', () => {
    const parsed = parseSimpleYaml([
      '# comment line',
      'mode: "icm" # inline comment',
      "icm_root: '.agents/icm'",
      'extra_key: foo',
    ].join('\n'));
    assert.deepEqual(parsed.data, { mode: 'icm', icm_root: '.agents/icm' });
    assert.deepEqual(parsed.unknownKeys, ['extra_key']);
    assert.deepEqual(parsed.parseErrors, []);
  });
});

describe('validateIcmRoot security guard', () => {
  it('accepts safe relative subdirectories inside repo root', () => {
    withTempDir((tmp) => {
      const repo = path.join(tmp, 'repo');
      fs.mkdirSync(repo);

      const defaultRes = validateIcmRoot(repo, '.icm');
      assert.equal(defaultRes.valid, true);
      assert.equal(defaultRes.relative, '.icm');

      const nestedRes = validateIcmRoot(repo, '.agents/icm');
      assert.equal(nestedRes.valid, true);
      assert.equal(nestedRes.relative, '.agents/icm');
    });
  });

  it('rejects absolute, drive-prefixed, traversal, root, .git, and null-byte paths', () => {
    withTempDir((tmp) => {
      const repo = path.join(tmp, 'repo');
      fs.mkdirSync(repo);

      const dangerous = [
        '',
        '   ',
        '.',
        './',
        '/tmp/icm',
        '\\Windows\\icm',
        'C:\\temp\\icm',
        '\\\\server\\share\\icm',
        '../escape',
        'a/../../escape',
        '.git',
        '.git/hooks',
        '.GIT/info',
        '.icm\0evil',
      ];

      for (const value of dangerous) {
        const res = validateIcmRoot(repo, value);
        assert.equal(res.valid, false, `Expected "${value}" to be rejected`);
        assert.equal(res.relative, '.icm');
        assert.ok(res.warning);
      }
    });
  });

  it('rejects symlinks/junctions escaping repo root', (t) => {
    withTempDir((tmp) => {
      const repo = path.join(tmp, 'repo');
      const outside = path.join(tmp, 'outside');
      fs.mkdirSync(repo);
      fs.mkdirSync(outside);

      const linkPath = path.join(repo, 'escape-link');
      try {
        fs.symlinkSync(outside, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
      } catch (err) {
        if (err && (err.code === 'EPERM' || err.code === 'EACCES')) {
          t.skip(`OS denied symlink/junction creation: ${err.code}`);
          return;
        }
        throw err;
      }

      const res = validateIcmRoot(repo, 'escape-link/sub');
      assert.equal(res.valid, false);
      assert.equal(res.relative, '.icm');
      assert.match(res.warning, /symlink|junction/i);
    });
  });
});

describe('resolve-context CLI', () => {
  it('enforces priority prompt > project > global > default and lists external rule files', () => {
    withTempDir((tmp) => {
      const repo = path.join(tmp, 'MyApp');
      const home = path.join(tmp, 'home');
      fs.mkdirSync(repo);
      fs.mkdirSync(home);

      writeFile(path.join(home, '.agents/dev-workflow.yaml'), 'mode: icm\nicm_root: ".global-icm"\n');
      writeFile(path.join(repo, '.agents/dev-workflow.yaml'), 'mode: chat\nicm_root: "../evil"\n');
      writeFile(path.join(repo, '.agents/project-decisions.md'), '# project\n');
      writeFile(path.join(home, '.agents/projects/myapp/project-decisions.md'), '# user-project\n');
      writeFile(path.join(home, '.agents/project-decisions.md'), '# legacy\n');
      writeFile(path.join(home, '.agents/review-rules.md'), '# global review\n');

      // Project mode overrides global, invalid icm_root warns and falls back to .icm
      const res1 = runCli(RESOLVE_SCRIPT, ['--repo', repo, '--home', home]);
      assert.equal(res1.status, 0);
      assert.equal(res1.json.repoSlug, 'myapp');
      assert.equal(res1.json.mode, 'chat');
      assert.equal(res1.json.modeSource, 'project');
      assert.equal(res1.json.icmRoot, '.icm');
      assert.ok(res1.json.icmRootWarning);
      assert.equal(res1.json.decisionFiles.length, 3);
      assert.equal(res1.json.reviewRuleFiles.length, 1);

      // Explicit --mode overrides project config
      const res2 = runCli(RESOLVE_SCRIPT, ['--repo', repo, '--home', home, '--mode', 'icm']);
      assert.equal(res2.status, 0);
      assert.equal(res2.json.mode, 'icm');
      assert.equal(res2.json.modeSource, 'prompt');
    });
  });

  it('falls back silently when global and project configs are missing', () => {
    withTempDir((tmp) => {
      const repo = path.join(tmp, 'empty-repo');
      const missingHome = path.join(tmp, 'no-such-home');
      fs.mkdirSync(repo);

      const res = runCli(RESOLVE_SCRIPT, ['--repo', repo, '--home', missingHome]);
      assert.equal(res.status, 0);
      assert.equal(res.json.mode, 'chat');
      assert.equal(res.json.modeSource, 'default');
      assert.equal(res.json.icmRoot, '.icm');
      assert.equal(res.json.configSources.global.status, 'missing');
      assert.equal(res.json.configSources.project.status, 'missing');
    });
  });
});

describe('icm CLI lifecycle', () => {
  it('supports new, collisions, approve, status, check, and archive safely', () => {
    withTempDir((tmp) => {
      const repo = path.join(tmp, 'demo-repo');
      const home = path.join(tmp, 'home');
      fs.mkdirSync(repo);
      fs.mkdirSync(home);

      // Reject unsafe slugs
      assert.equal(runCli(ICM_SCRIPT, ['new', '../evil', '--repo', repo, '--home', home]).status, 1);
      assert.equal(runCli(ICM_SCRIPT, ['new', 'a/b', '--repo', repo, '--home', home]).status, 1);
      assert.equal(runCli(ICM_SCRIPT, ['new', '---', '--repo', repo, '--home', home]).status, 1);

      // First workspace creation bootstraps root files without creating _config or touching .git
      const first = runCli(ICM_SCRIPT, ['new', 'Export CSV', '--repo', repo, '--home', home, '--date', '20261229']);
      assert.equal(first.status, 0);
      assert.equal(first.json.workspaceId, '20261229-export-csv');
      assert.equal(first.json.gitExcludeConfigured, false);
      assert.equal(fs.existsSync(path.join(repo, '.icm/IDENTITY.md')), true);
      assert.equal(fs.existsSync(path.join(repo, '.icm/_config')), false);
      assert.equal(fs.existsSync(path.join(repo, '.git')), false);

      // Same-day collision appends -02
      writeFile(path.join(repo, '.gitignore'), '.icm/\n');
      const second = runCli(ICM_SCRIPT, ['new', 'export-csv', '--repo', repo, '--home', home, '--date', '20261229']);
      assert.equal(second.status, 0);
      assert.equal(second.json.workspaceId, '20261229-export-csv-02');
      assert.equal(second.json.gitExcludeConfigured, true);

      // Populate ledger with one pending-approval row, one post-approval-minor row,
      // and a description containing the literal phrase "pending-approval"
      const wsDir = first.json.workspaceDir;
      const ledgerPath = path.join(wsDir, 'implicit-decisions.md');
      writeFile(
        ledgerPath,
        [
          '# Implicit Decisions Ledger',
          '',
          '| Detail | Rule & Example | Stage | Approval | Location |',
          '| :--- | :--- | :--- | :--- | :--- |',
          '| Export name | `{m}_{date}.csv`, e.g., `orders_20261229.csv` | 01-design | pending-approval | `src/export.ts` |',
          '| Trim header | Keep note about pending-approval wording | 02-implement | post-approval-minor | `src/export.ts` |',
        ].join('\n'),
      );

      // Approve promotes only the Approval column (index 3) and keeps post-approval-minor
      const approved = runCli(ICM_SCRIPT, ['approve', '20261229-export-csv', '--repo', repo, '--home', home]);
      assert.equal(approved.status, 0);
      assert.equal(approved.json.promotedRows, 1);
      const updatedLedger = fs.readFileSync(ledgerPath, 'utf8');
      assert.match(updatedLedger, /\| 01-design \| approved-in-design \|/);
      assert.match(updatedLedger, /\| 02-implement \| post-approval-minor \|/);
      assert.match(updatedLedger, /Keep note about pending-approval wording/);

      // Reject nonexistent --repo directory
      const badRepo = runCli(ICM_SCRIPT, ['new', 'bad-repo', '--repo', path.join(tmp, 'does-not-exist'), '--home', home]);
      assert.equal(badRepo.status, 1);

      // Check fails when required outputs are missing
      const checkMissing = runCli(ICM_SCRIPT, ['check', '20261229-export-csv', '--repo', repo, '--home', home]);
      assert.equal(checkMissing.status, 1);
      assert.equal(checkMissing.json.ok, false);

      // Create required outputs and transition through implemented -> reviewed
      writeFile(path.join(wsDir, '01-design/outputs/plan.md'), '# Plan\n');
      writeFile(path.join(wsDir, '02-implement/outputs/change-log.md'), '# Changes\n');
      writeFile(path.join(wsDir, '03-review/outputs/review.md'), '# Review\n');

      assert.equal(runCli(ICM_SCRIPT, ['status', '20261229-export-csv', 'invalid-state', '--repo', repo, '--home', home]).status, 1);
      assert.equal(runCli(ICM_SCRIPT, ['status', '20261229-export-csv', 'implemented', '--repo', repo, '--home', home]).status, 0);

      // Archive rejects implemented status
      assert.equal(runCli(ICM_SCRIPT, ['archive', '20261229-export-csv', '--repo', repo, '--home', home]).status, 1);

      assert.equal(runCli(ICM_SCRIPT, ['status', '20261229-export-csv', 'reviewed', '--stage', '03-review', '--repo', repo, '--home', home]).status, 0);
      const checkOk = runCli(ICM_SCRIPT, ['check', '20261229-export-csv', '--repo', repo, '--home', home]);
      assert.equal(checkOk.status, 0);
      assert.equal(checkOk.json.ok, true);

      // Archive succeeds on reviewed status and reserves ID against future collisions
      const archived = runCli(ICM_SCRIPT, ['archive', '20261229-export-csv', '--repo', repo, '--home', home]);
      assert.equal(archived.status, 0);
      assert.equal(archived.json.status, 'archived');
      assert.equal(fs.existsSync(path.join(repo, '.icm/workspaces/_archive/20261229-export-csv/CONTEXT.md')), true);
      assert.match(fs.readFileSync(path.join(repo, '.icm/CONTEXT.md'), 'utf8'), /`archived`/);

      const third = runCli(ICM_SCRIPT, ['new', 'export-csv', '--repo', repo, '--home', home, '--date', '20261229']);
      assert.equal(third.status, 0);
      assert.equal(third.json.workspaceId, '20261229-export-csv-03');
    });
  });

  it('check catches pending-approval left in approved ledger and accepts explicit None ledger', () => {
    withTempDir((tmp) => {
      const repo = path.join(tmp, 'check-repo');
      const home = path.join(tmp, 'home');
      fs.mkdirSync(repo);
      fs.mkdirSync(home);

      const ws = runCli(ICM_SCRIPT, ['new', 'none-ledger', '--repo', repo, '--home', home, '--date', '20261229']);
      assert.equal(ws.status, 0);
      const wsDir = ws.json.workspaceDir;
      writeFile(path.join(wsDir, '01-design/outputs/plan.md'), '# Plan\n');
      writeFile(path.join(wsDir, 'implicit-decisions.md'), '# Implicit Decisions Ledger\n\nNone\n');
      assert.equal(runCli(ICM_SCRIPT, ['approve', ws.json.workspaceId, '--repo', repo, '--home', home]).status, 0);

      const okNone = runCli(ICM_SCRIPT, ['check', ws.json.workspaceId, '--repo', repo, '--home', home]);
      assert.equal(okNone.status, 0);
      assert.equal(okNone.json.ok, true);

      // Re-inject pending-approval into approved ledger -> check must fail
      writeFile(
        path.join(wsDir, 'implicit-decisions.md'),
        [
          '# Implicit Decisions Ledger',
          '',
          '| Detail | Rule & Example | Stage | Approval | Location |',
          '| :--- | :--- | :--- | :--- | :--- |',
          '| Foo | Bar | 01-design | pending-approval | `src/foo.ts` |',
        ].join('\n'),
      );
      const failPending = runCli(ICM_SCRIPT, ['check', ws.json.workspaceId, '--repo', repo, '--home', home]);
      assert.equal(failPending.status, 1);
      assert.match(failPending.json.errors[0], /pending-approval/);
    });
  });
});
