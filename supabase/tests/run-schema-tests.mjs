#!/usr/bin/env node
/**
 * Runs the Supabase schema/RLS verification scripts against the local
 * Supabase stack.
 *
 * Why this exists: `supabase/tests/*.test.sql` were written as assertion
 * blocks but no runner ever executed them, so the database contract was
 * unverified for the entire life of the repository. This script closes that
 * gap and is wired into CI (`.github/workflows/ci.yml`).
 *
 * Requirements:
 *   - Docker (the Supabase CLI runs the whole local stack in containers)
 *   - A running local Supabase stack: `supabase start`
 *
 * Usage:
 *   node supabase/tests/run-schema-tests.mjs
 *   DB_TEST_CONTAINER=supabase_db_pos-saas-platform node supabase/tests/run-schema-tests.mjs
 */

import { spawn } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

function run(command, args, { input } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
    if (input !== undefined) {
      child.stdin.end(input);
    }
  });
}

async function resolveContainer() {
  const override = process.env.DB_TEST_CONTAINER;
  if (override) return override;

  const { code, stdout } = await run('docker', [
    'ps',
    '--filter',
    'name=supabase_db_',
    '--format',
    '{{.Names}}',
  ]);
  if (code !== 0) {
    throw new Error(
      'Unable to list Docker containers. Is Docker running and is `supabase start` complete?',
    );
  }
  const containers = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (containers.length === 0) {
    throw new Error(
      'No local Supabase database container found. Run `supabase start` before the schema tests.',
    );
  }
  return containers[0];
}

async function main() {
  const container = await resolveContainer();
  const files = (await readdir(here)).filter((name) => name.endsWith('.test.sql')).sort();

  if (files.length === 0) {
    console.error('No *.test.sql files found in supabase/tests.');
    process.exit(1);
  }

  console.log(`Running ${files.length} schema test file(s) against ${container}\n`);

  let failures = 0;
  for (const file of files) {
    const sql = await readFile(join(here, file), 'utf8');
    const { code, stdout, stderr } = await run(
      'docker',
      [
        'exec',
        '-i',
        container,
        'psql',
        '-U',
        'postgres',
        '-d',
        'postgres',
        '-v',
        'ON_ERROR_STOP=1',
        '-q',
        '-f',
        '-',
      ],
      { input: sql },
    );

    const output = `${stdout}${stderr}`.trim();
    if (code === 0) {
      console.log(`PASS  ${file}`);
      if (output) console.log(`      ${output.replace(/\r?\n/g, '\n      ')}`);
    } else {
      failures += 1;
      console.error(`FAIL  ${file}`);
      console.error(`      ${output.replace(/\r?\n/g, '\n      ')}`);
    }
  }

  if (failures > 0) {
    console.error(`\n${failures} of ${files.length} schema test file(s) failed.`);
    process.exit(1);
  }

  console.log(`\nAll ${files.length} schema test file(s) passed.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
