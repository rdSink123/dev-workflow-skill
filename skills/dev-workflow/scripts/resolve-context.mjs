#!/usr/bin/env node
/**
 * CLI helper that prints resolved dev-workflow configuration and external rule
 * file discovery as JSON. Never writes or modifies any files.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ALLOWED_MODES } from './lib/constants.mjs';
import { resolveContext } from './lib/config.mjs';

const USAGE = `Usage: node resolve-context.mjs [--repo <dir>] [--mode <chat|icm>] [--home <dir>] [--help]

Outputs resolved dev-workflow mode, validated icm_root, repoSlug, and readable
external decision/review-rule file paths as JSON.
`;

function parseArgs(argv) {
  const options = {
    repoDir: process.cwd(),
    explicitMode: null,
    homeDir: os.homedir(),
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--repo' && i + 1 < argv.length) {
      options.repoDir = argv[++i];
    } else if (arg === '--mode' && i + 1 < argv.length) {
      options.explicitMode = argv[++i];
    } else if (arg === '--home' && i + 1 < argv.length) {
      options.homeDir = argv[++i];
    } else {
      throw new Error(`Unknown or incomplete option: ${arg}`);
    }
  }
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(USAGE);
    return;
  }

  const absRepo = path.resolve(options.repoDir);
  if (!fs.existsSync(absRepo) || !fs.statSync(absRepo).isDirectory()) {
    throw new Error(`Repository directory does not exist: ${absRepo}`);
  }

  if (options.explicitMode !== null) {
    const normalized = options.explicitMode.trim().toLowerCase();
    if (!ALLOWED_MODES.includes(normalized)) {
      throw new Error(`Invalid --mode "${options.explicitMode}". Allowed: ${ALLOWED_MODES.join(', ')}`);
    }
    options.explicitMode = normalized;
  }

  const context = resolveContext({
    repoDir: absRepo,
    explicitMode: options.explicitMode,
    homeDir: path.resolve(options.homeDir),
  });

  process.stdout.write(`${JSON.stringify(context, null, 2)}\n`);
}

try {
  main();
} catch (err) {
  process.stderr.write(`Error: ${err.message}\n`);
  process.exit(1);
}
