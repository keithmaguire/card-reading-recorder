import { readFile, mkdir, writeFile, realpath, stat } from 'node:fs/promises';
import { resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moduleDependencies } from './runtime-modules.mjs';
export function validateBase(base) {
  if (!/^\/(?:[a-zA-Z0-9_-]+\/)*$/.test(base)) throw new Error('Unsafe deployment base');
  return base;
}
export function resolveEdge(edge, importer) {
  if (!edge || /[\\%\u0000-\u0020]/.test(edge) || edge.split(/[/?#]/).includes('..') || /^[a-z]+:/i.test(edge) || edge.startsWith('//')) throw new Error(`Unsafe runtime edge: ${edge}`);
  const url = new URL(edge, `https://artifact.invalid/${importer}`);
  if (url.search) throw new Error(`Unsupported runtime query: ${edge}`);
  return url.pathname.slice(1);
}
// Validate only authoritative published entries, never discover unpublished decks.
// Unlike discoverDecks (which owns generation), this must not scan directories.
async function publishedDeckFiles(root) {
  const files = new Map();
  const canonicalRoot = await realpath(root);
  function safePath(value) {
    if (typeof value !== 'string' || !/^\/decks\//.test(value)
        || /[\\%:?#\p{Cc}\s]/u.test(value)
        || value.split('/').slice(1).some(part => !part || part === '.' || part === '..')) {
      throw new Error('Unsafe published deck path');
    }
    return value.slice(1);
  }
  async function include(path, boundary) {
    const actual = await realpath(resolve(root, path));
    if (!actual.startsWith(boundary + '/') || !(await stat(actual)).isFile()) {
      throw new Error('Published deck file escapes its directory or is not a file');
    }
    const bytes = await readFile(actual);
    files.set(path, bytes);
    return bytes;
  }
  const catalogBytes = await include('decks/catalog.json', canonicalRoot + '/decks');
  const catalog = JSON.parse(catalogBytes);
  if (!Array.isArray(catalog)) throw new Error('Expected published catalog array');
  const ids = new Set();
  for (const deck of catalog) {
    if (!deck || typeof deck.id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(deck.id) || ids.has(deck.id)) {
      throw new Error('Invalid or duplicate published deck ID');
    }
    ids.add(deck.id);
    const directory = `decks/${deck.id}`;
    if (safePath(deck.basePath) !== directory) throw new Error('Published deck base does not match ID');
    const boundary = canonicalRoot + '/' + directory;
    // Do not permit symlinked deck directories, including aliases inside web.
    if (await realpath(resolve(root, directory)) !== boundary) throw new Error('Symlinked published deck directory');
    const paths = ['manifestPath', 'cardback'].map(key => {
      const path = safePath(deck[key]);
      if (!path.startsWith(directory + '/')) throw new Error('Published file outside deck');
      return path;
    });
    const manifest = JSON.parse(await include(paths[0], boundary));
    await include(paths[1], boundary);
    const cards = Array.isArray(manifest) ? manifest : manifest?.cards;
    if (!Array.isArray(cards)) throw new Error('Expected published cards array');
    for (const card of cards) {
      const name = card?.filename;
      // Match the generator's literal filename contract; no URL decoding.
      if (typeof name !== 'string' || !name.trim() || name !== name.trim() || name === '.' || name === '..'
          || /[/\\:?#%\p{Cc}]/u.test(name)) throw new Error('Unsafe published card filename');
      await include(`${directory}/${name}`, boundary);
    }
  }
  return { files, catalog };
}
export async function buildPages({ base = '/card-reading-recorder/', output = 'dist/pages', root = resolve('web') } = {}) {
  validateBase(base);
  output = resolve(output); root = await realpath(resolve(root));
  // Never overwrite a source directory or an existing output/user directory.
  if (output === root || root.startsWith(output + '/') || output.startsWith(root + '/')) throw new Error('Unsafe output');
  try { await stat(output); throw new Error('Output already exists'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const files = new Map();
  const canonicalDeckDirectory = await realpath(resolve(root, 'decks'));
  async function visit(path) {
    if (path === 'decks' || path.startsWith('decks/')) throw new Error('Deck assets must be owned by the published catalog');
    if (files.has(path)) return;
    // Check the resolved target before reading: a non-deck graph path may be
    // a file or directory symlink into private decks or outside the source.
    const actual = await realpath(resolve(root, path));
    if (!actual.startsWith(root + '/') || actual === canonicalDeckDirectory
        || actual.startsWith(canonicalDeckDirectory + '/')) {
      throw new Error('Unsafe runtime graph target');
    }
    const bytes = await readFile(actual); files.set(path, bytes);
    const source = bytes.toString();
    let edges = [];
    if (extname(path) === '.js') edges = moduleDependencies(source);
    if (extname(path) === '.html') {
      // Inline executable content has no supported graph owner. Fail closed,
      // including module imports, rather than publishing an incomplete shell.
      for (const script of source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
        if (script[2].trim()) throw new Error('Unsupported inline script runtime graph');
      }
      // Tokenize attributes within tags, not arbitrary text. Accept HTML's
      // whitespace around '=' and unquoted values; do not guess entity decoding.
      for (const tag of source.matchAll(/<([a-z][\w:-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi)) {
        if (tag[1].toLowerCase() === 'base') continue;
        const attrs = tag[2].replace(/\/\s*$/, '');
        const attribute = /\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gy;
        let position = 0;
        const seen = new Set();
        while (position < attrs.length && attrs.slice(position).trim()) {
          attribute.lastIndex = position;
          const match = attribute.exec(attrs);
          if (!match) throw new Error('Unsupported HTML attribute syntax');
          position = attribute.lastIndex;
          const name = match[1].toLowerCase();
          if (name === 'srcset' || /^on/i.test(name)) throw new Error(`Unsupported HTML runtime attribute: ${name}`);
          if (name !== 'src' && name !== 'href') continue;
          if (seen.has(name)) throw new Error('Unsupported duplicate HTML runtime attribute');
          seen.add(name);
          const value = match[2] ?? match[3] ?? match[4];
          if (!value || value.includes('&')) throw new Error('Unsupported HTML runtime attribute value');
          edges.push(value);
        }
      }
    }
    if (extname(path) === '.css') {
      // CSS escapes can hide URL delimiters, whitespace and even the url/import
      // keywords. No escape decoder is supported: reject before token matching.
      if (source.includes('\\')) throw new Error('Unsupported CSS escape syntax');
      const clean = source.replace(/\/\*[\s\S]*?\*\//g, '');
      edges = [...clean.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)'";]+))\s*\)|@import\s+["']([^"']+)["']/gi)].map(m => m[1] ?? m[2] ?? m[3] ?? m[4]);
      // resolveEdge explicitly rejects whitespace URLs, including quoted forms.
    }
    if (path === 'manifest.webmanifest') edges = JSON.parse(source).icons.map(i => i.src);
    for (const edge of edges) await visit(resolveEdge(edge, path));
  }
  await visit('index.html');
  // Runtime-only artwork is explicitly owned here, not inferred from source strings.
  await visit('icons/cancelled-svgrepo-com.svg');
  await visit('sw.js'); await visit('worker-config.js');
  const shell = [base, ...[...files.keys()].filter(p => p !== 'index.html').map(p => base + p)].sort();
  const { files: deckFiles, catalog } = await publishedDeckFiles(root);
  const rootDeckIds = catalog.map(deck => deck.id);
  files.set('deployment-config.js', Buffer.from(`export const BASE = ${JSON.stringify(base)};\nexport const ROOT_DECK_IDS = ${JSON.stringify(rootDeckIds)};\n`));
  files.set('worker-config.js', Buffer.from(`self.DEPLOYMENT_BASE = ${JSON.stringify(base)};\nself.DEPLOYMENT_SHELL = ${JSON.stringify(shell)};\n`));
  files.set('index.html', Buffer.from(files.get('index.html').toString().replace('<base href="/">', `<base href="${base}">`)));
  const manifest = JSON.parse(files.get('manifest.webmanifest'));
  manifest.start_url = base; manifest.scope = base;
  for (const icon of manifest.icons) icon.src = base + icon.src.replace(/^(?:\.\/|\/)/, '');
  files.set('manifest.webmanifest', Buffer.from(JSON.stringify(manifest, null, 2) + '\n'));
  // Catalog paths alone are structured deployment data; saved data is never rewritten.
  for (const deck of catalog) for (const key of ['manifestPath', 'basePath', 'cardback']) deck[key] = base + deck[key].replace(/^\//, '');
  await mkdir(output, { recursive: true });
  for (const [path, bytes] of files) { await mkdir(dirname(resolve(output, path)), { recursive: true }); await writeFile(resolve(output, path), bytes); }
  for (const [path, bytes] of deckFiles) { await mkdir(dirname(resolve(output, path)), { recursive: true }); await writeFile(resolve(output, path), bytes); }
  await writeFile(resolve(output, 'decks/catalog.json'), JSON.stringify(catalog, null, 2) + '\n');
  await writeFile(resolve(output, '.nojekyll'), '');
  return { output, shell };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(await buildPages({ output: process.argv[2] || 'dist/pages' }));
