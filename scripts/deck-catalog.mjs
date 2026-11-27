import { readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const defaultDeckRoot = fileURLToPath(new URL('../web/decks/', import.meta.url));

// These names become literal URL path segments, not paths or encoded URLs.
function validateFilename(value, context) {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim() || value === '.' || value === '..'
      || /[/\\:?#%\p{Cc}]/u.test(value)) {
    throw new Error(`${context}: unsafe filename ${JSON.stringify(value)}`);
  }
}

export function humanizeDeckLabel(id) {
  return id ? id.split('-').map(part => part ? part[0].toUpperCase() + part.slice(1) : '').join(' ') : 'Untitled Deck';
}

async function requireFile(filename, deckDirectory) {
  try {
    const resolved = await realpath(filename);
    const relative = path.relative(deckDirectory, resolved);
    if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new Error('symlink escapes the deck directory');
    }
    if (!(await stat(resolved)).isFile()) throw new Error('not a regular file');
    return resolved;
  } catch (error) {
    throw new Error(`${filename}: required deck file unavailable (${error.message})`);
  }
}

export async function discoverDecks(deckRoot = defaultDeckRoot) {
  const root = await realpath(deckRoot);
  const entries = await readdir(root, { withFileTypes: true });
  const definitions = [];
  for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const directory = path.join(root, entry.name);
    if (entry.isSymbolicLink()) {
      try {
        if (!(await stat(directory)).isDirectory()) continue;
      } catch (error) {
        if (error.code === 'ENOENT') continue;
        throw error;
      }
    }
    const names = await readdir(directory);
    const manifestName = `${entry.name}.json`;
    if (!names.includes(manifestName) && !names.includes('cardback.jpg')) continue;
    // A deck-like directory symlink must never publish an external tree.
    if (entry.isSymbolicLink()) {
      throw new Error(`${directory}: symlinked deck directories are not supported; use a directory inside ${root}`);
    }
    validateFilename(entry.name, directory);
    const manifestFile = await requireFile(path.join(directory, manifestName), directory);
    await requireFile(path.join(directory, 'cardback.jpg'), directory);
    let manifest;
    try {
      manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
    } catch (error) {
      throw new Error(`${manifestFile}: invalid JSON (${error.message})`);
    }
    const cards = Array.isArray(manifest) ? manifest : manifest?.cards;
    if (!Array.isArray(cards)) throw new Error(`${manifestFile}: expected an array or an object with a cards array`);
    for (const [index, card] of cards.entries()) {
      validateFilename(card?.filename, `${manifestFile}: cards[${index}].filename`);
      await requireFile(path.join(directory, card.filename), directory);
    }
    const basePath = `/decks/${entry.name}`;
    definitions.push({
      id: entry.name,
      label: humanizeDeckLabel(entry.name),
      manifestPath: `${basePath}/${manifestName}`,
      basePath,
      cardback: `${basePath}/cardback.jpg`,
    });
  }
  return definitions;
}

export async function generateCatalog({ deckRoot = defaultDeckRoot, output = path.join(deckRoot, 'catalog.json'), check = false } = {}) {
  const definitions = await discoverDecks(deckRoot);
  const content = `${JSON.stringify(definitions, null, 2)}\n`;
  if (check) {
    let existing;
    try {
      existing = await readFile(output, 'utf8');
    } catch (error) {
      throw new Error(`${output}: cannot read catalog (${error.message}); run node scripts/deck-catalog.mjs to generate it`);
    }
    if (existing !== content) throw new Error(`${output}: stale catalog; run node scripts/deck-catalog.mjs to regenerate it`);
  } else {
    await writeFile(output, content);
  }
  return definitions;
}

export async function main(args = process.argv.slice(2)) {
  const options = {};
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--check') options.check = true;
    else if (arg === '--root' || arg === '--output') {
      const value = args[++index];
      if (!value || value.startsWith('--')) throw new Error(`${arg} requires a path`);
      options[arg === '--root' ? 'deckRoot' : 'output'] = path.resolve(value);
    } else throw new Error(`Unknown argument ${arg}. Usage: node scripts/deck-catalog.mjs [--check] [--root PATH] [--output PATH]`);
  }
  const definitions = await generateCatalog(options);
  console.log(`Deck catalog ${options.check ? 'checked' : 'generated'}: ${definitions.length} deck(s)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(`Deck catalog: ${error.message}`);
    process.exitCode = 1;
  });
}
