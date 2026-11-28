import { readFile, readdir } from 'node:fs/promises';
import { join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkBrand } from './design-brand.mjs';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const producers = JSON.parse(readFileSync(new URL('./fixtures/inline-producers.json', import.meta.url), 'utf8'));
export function inlineViolations(source, path = '') {
  const allowed = 'style="--draw-card-count:${count}"';
  // Fail closed: only one complete, reviewed top-level producer at its exact path.
  // A copied expression (or altered producer body) cannot inherit this exemption.
  let clean = source;
  const digest = createHash('sha256').update(source).digest('hex');
  for (const producer of producers.filter(entry => entry.path === path && entry.fileSha256 === digest)) {
    const text = producer.source;
    const start = clean.indexOf(text);
    if (start < 0 || clean.indexOf(text, start + 1) >= 0 || (start > 0 && clean[start - 1] !== '\n')) continue;
    // The whole-file digest pins lexical context too; any edit requires review
    // and an explicit fixture refresh, rather than guessing JavaScript scope.
    const sanitized = text.replace(allowed, '')
      .replace('el.style.setProperty("--entrance-index", String(i));', '')
      .replace('container.style.setProperty(options.widthVar, `${layout.itemWidth}px`);', '')
      .replace('container.style.setProperty(options.overlapVar, `${layout.overlap}px`);', '')
      .replace('container.style.setProperty(options.gapVar, `${layout.gap}px`);', '');
    clean = clean.slice(0, start) + sanitized + clean.slice(start + text.length);
  }
  return [...clean.matchAll(/\bstyle\s*=\s*["']|\.style\./g)].map(m => m[0]);
}
export function dependencies(source, url) {
  const refs = [];
  if (url.endsWith('.html')) source = source.replace(/<base\b[^>]*>/gi, '');
  if (url.endsWith('.webmanifest')) return JSON.parse(source).icons.map(icon => icon.src);
  const patterns = url.endsWith('.js') ? [/\b(?:import|export)\s+(?:[^;]*?\s+from\s*)?["']([^"']+)["']/g, /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g]
    : url.endsWith('.css') ? [/@import\s+["']([^"']+)["']/g, /url\(\s*["']?([^\s"')]+)["']?\s*\)/g]
    : [/\b(?:src|href)=["']([^"']+)["']/g];
  for (const pattern of patterns) for (const match of source.matchAll(pattern)) {
    const ref = match[1];
    if (/^(data:|https?:|#)/.test(ref)) continue;
    refs.push(ref.startsWith('/') ? ref : posix.join(posix.dirname(url), ref));
  }
  return refs;
}
export async function designErrors(root) {
  const errors = [];
  async function applicationFiles(directory = '') {
    const files = [];
    for (const entry of await readdir(join(root, 'web', directory), { withFileTypes: true })) {
      const name = posix.join(directory, entry.name);
      // Central sources, content, generated artwork, and test fixtures are not application authorship.
      if (entry.isDirectory()) {
        if (!['design', 'decks', 'icons', 'tests', 'test', 'fixtures', '__tests__'].includes(entry.name)) files.push(...await applicationFiles(name));
      } else if (/\.(js|html|css)$/.test(name) && !/\.(test|browser)\./.test(name)) files.push(name);
    }
    return files;
  }
  for (const name of await applicationFiles()) {
    const source = await readFile(join(root, 'web', name), 'utf8');
    if (inlineViolations(source, name).length) errors.push(`Inline presentation: ${name}`);
    if (name.endsWith('.css') && source.trim() !== '/* Compatibility URL; authoritative browser rules live under design/. */\n@import url("./design/styles.css");') errors.push(`Noncentral stylesheet: ${name}`);
    if (name.endsWith('.js') && /\b(?:maxItemWidth|minItemWidth|maxOverlapRatio|maxGap)\s*[:=]\s*(?:[1-9]|0\.\d*[1-9])/.test(source)) errors.push(`Noncentral layout policy: ${name}`);
  }
  const sw = await readFile(join(root, 'web/sw.js'), 'utf8');
  const cached = new Set([...sw.match(/const SHELL_FILES = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]));
  const pending = ['/index.html', '/styles.css'];
  const seen = new Set();
  while (pending.length) {
    const url = pending.pop();
    if (seen.has(url)) continue;
    seen.add(url);
    if (url !== '/index.html' && !cached.has(url)) errors.push(`Not precached: ${url}`);
    const source = await readFile(join(root, 'web', url.slice(1)), 'utf8');
    if (/\.(js|css|html|webmanifest)$/.test(url)) pending.push(...dependencies(source, url));
  }
  errors.push(...(await checkBrand(root)).map(path => `Brand drift: ${path}`));
  return errors;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = await designErrors(process.cwd());
  if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
}
