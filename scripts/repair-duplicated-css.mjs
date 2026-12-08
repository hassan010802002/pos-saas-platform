/**
 * Repairs stylesheets that an earlier run of the token normaliser duplicated.
 *
 * The normaliser splits a stylesheet into "before :root", ":root block" and
 * "after :root". For a stylesheet without a :root block it initially
 * returned the whole file as both the head and the tail, which produced two
 * identical copies of the file. The script detects that shape (the content is
 * exactly two identical halves) and keeps one copy.
 *
 * Safe to run repeatedly: once a file is repaired the halves no longer match.
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = 'C:/Users/Hassan.Saeed/Documents/My Projects/pos-saas-platform/apps/web/src';

function collectCssFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) files.push(...collectCssFiles(full));
    else if (entry.endsWith('.css')) files.push(full);
  }
  return files;
}

for (const file of collectCssFiles(root)) {
  const source = readFileSync(file, 'utf8');
  if (source.length % 2 !== 0) continue;
  const half = source.length / 2;
  const first = source.slice(0, half);
  const second = source.slice(half);
  if (first !== second) continue;
  if (!first.trim().endsWith('}')) continue;

  writeFileSync(file, first, 'utf8');
  console.log(`repaired ${relative(root, file)} (removed duplicated copy)`);
}
