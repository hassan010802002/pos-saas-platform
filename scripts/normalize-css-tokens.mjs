/**
 * Replaces hardcoded colour literals in the workspace stylesheets with the
 * nearest design token.
 *
 * The repository declared a token block but then wrote ~5,500 lines of CSS
 * against ~164 literal colours, many of them near-duplicates of each other
 * (`#edf1f5`, `#edf2f7`, `#eff5fb` were all "muted surface"; `#f0c8ca` and
 * `#f1cccc` were both "danger border"). The token system was therefore
 * bypassed everywhere and the palette could not be changed in one place.
 *
 * This script maps each literal to the perceptually nearest token so the
 * rendered result barely changes while the palette becomes centrally
 * controlled. Run it with:  node scripts/normalize-css-tokens.mjs
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = 'C:/Users/Hassan.Saeed/Documents/My Projects/pos-saas-platform/apps/web/src';

/** The canonical palette. Values are the ones already declared in :root. */
const TOKENS = {
  '--page': '#f4f7fb',
  '--surface': '#ffffff',
  '--surface-soft': '#f8fafc',
  '--surface-muted': '#edf2f7',
  '--surface-sunken': '#e4ebf3',
  '--surface-inverse': '#12243a',
  '--text': '#17263a',
  '--text-strong': '#102238',
  '--text-muted': '#66768b',
  '--text-subtle': '#8a99ab',
  '--text-inverse': '#ffffff',
  '--border': '#e1e8f0',
  '--border-strong': '#d2dce8',
  '--border-subtle': '#eef2f7',
  '--nav': '#12243a',
  '--nav-raised': '#1a304a',
  '--nav-hover': '#1f3a58',
  '--nav-border': '#294058',
  '--nav-text': '#b6c5d6',
  '--nav-muted': '#8095aa',
  '--nav-active-bg': '#173d43',
  '--nav-active-border': '#28605d',
  '--nav-active-text': '#a5eadb',
  '--primary': '#244a76',
  '--primary-hover': '#1b3d65',
  '--primary-active': '#16314f',
  '--primary-soft': '#e0eaf4',
  '--primary-border': '#c2d8ec',
  '--primary-text': '#ffffff',
  '--accent': '#168b7d',
  '--accent-strong': '#107366',
  '--accent-soft': '#e5f5f1',
  '--accent-border': '#c5e8df',
  '--accent-text': '#ffffff',
  '--success': '#19734f',
  '--success-soft': '#e9f6ef',
  '--success-border': '#cae8d7',
  '--warning': '#99651b',
  '--warning-soft': '#fff6e6',
  '--warning-border': '#f2dfb8',
  '--danger': '#a63c45',
  '--danger-soft': '#fff0f0',
  '--danger-border': '#f0c8ca',
  '--info': '#2b6ca3',
  '--info-soft': '#e8f1f9',
  '--info-border': '#c9dcec',
};

function hexToRgb(hex) {
  const value = hex.replace('#', '');
  const full =
    value.length === 3
      ? value
          .split('')
          .map((c) => c + c)
          .join('')
      : value.slice(0, 6);
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

/** Perceptual-ish distance: weighted RGB, the standard approximation. */
function distance(a, b) {
  const [r1, g1, b1] = a;
  const [r2, g2, b2] = b;
  const rm = (r1 + r2) / 2;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}

const tokenEntries = Object.entries(TOKENS).map(([name, hex]) => ({
  name,
  hex,
  rgb: hexToRgb(hex),
}));

function collectCssFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) files.push(...collectCssFiles(full));
    else if (entry.endsWith('.css')) files.push(full);
  }
  return files;
}

/** Splits the file so the :root token block is left untouched. */
function splitTokenBlock(source) {
  const start = source.indexOf(':root {');
  if (start === -1) return { head: source, tokens: '', tail: '' };
  const end = source.indexOf('\n}', start);
  return {
    head: source.slice(0, start),
    tokens: source.slice(start, end + 2),
    tail: source.slice(end + 2),
  };
}

const mapping = new Map();
let replaced = 0;
let filesChanged = 0;

const replaceColours = (source) =>
  source.replace(/#[0-9a-fA-F]{3,8}\b/g, (match) => {
    const hex = match.toLowerCase();
    if (hex.length === 9) return match; // #rrggbbaa is not used in this codebase
    let best = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const token of tokenEntries) {
      const d = distance(hexToRgb(hex), token.rgb);
      if (d < bestDistance) {
        bestDistance = d;
        best = token;
      }
    }
    if (!best) return match;
    mapping.set(hex, best.name);
    replaced += 1;
    return `var(${best.name})`;
  });

for (const file of collectCssFiles(root)) {
  const original = readFileSync(file, 'utf8');
  const { head, tokens, tail } = splitTokenBlock(original);

  // The token block itself declares the literal palette, so it is never
  // rewritten; only the component styles are normalised.
  const newHead = replaceColours(head);
  const newTail = replaceColours(tail);

  if (newHead !== head || newTail !== tail) {
    writeFileSync(file, newHead + tokens + newTail, 'utf8');
    filesChanged += 1;
    console.log(`updated ${relative(root, file)}`);
  }
}

console.log(`\n${replaced} colour literals across ${filesChanged} file(s) mapped to tokens.`);
console.log(`Distinct literals mapped: ${mapping.size}`);
