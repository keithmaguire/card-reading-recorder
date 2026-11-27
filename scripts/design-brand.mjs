import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
export async function brandOutputs(root) {
  const source = await readFile(join(root, 'web/design/brand.json'), 'utf8');
  const brand = JSON.parse(source);
  const { eyebrow, subtitle, ...manifest } = brand;
  const outputs = new Map([['web/manifest.webmanifest', JSON.stringify(manifest, null, 2) + '\n']]);
  let html = await readFile(join(root, 'web/index.html'), 'utf8');
  // Count semantic candidates independently of canonical spelling/order. An
  // unfamiliar duplicate must not disappear from the canonical-match count.
  const tags = [...html.matchAll(/<\s*([a-z][\w:-]*)\b([^<>]*)>/gi)];
  const candidates = { title: 0, h1: 0, theme: 0, eyebrow: 0, subtitle: 0 };
  for (const [, rawTag, attributes] of tags) {
    const tag = rawTag.toLowerCase();
    if (tag === 'title' || tag === 'h1') candidates[tag]++;
    const attrs = [...attributes.matchAll(/([^\s=/'">]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)];
    for (const [, rawName, double, single, bare] of attrs) {
      const name = rawName.toLowerCase();
      const value = (double ?? single ?? bare).toLowerCase();
      if (tag === 'meta' && name === 'name' && value === 'theme-color') candidates.theme++;
      if (tag === 'p' && name === 'class') {
        for (const token of value.split(/\s+/)) if (token === 'eyebrow' || token === 'subtitle') candidates[token]++;
      }
    }
  }
  if (Object.values(candidates).some(count => count !== 1)) throw new Error('Unrecognized generated brand region: ambiguous candidates');
  // Recognize every generated region exactly once before deriving any output.
  // Attribute order is intentionally strict: unfamiliar markup must fail closed.
  for (const pattern of [/<title>[^<]*<\/title>/g, /<meta name="theme-color" content="[^"]*">/g, /<h1>[^<]*<\/h1>/g, /<p class="eyebrow">[^<]*<\/p>/g, /<p class="subtitle">[^<]*<\/p>/g]) {
    if ([...html.matchAll(pattern)].length !== 1) throw new Error(`Unrecognized generated brand region: ${pattern}`);
  }
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${brand.name}</title>`)
    .replace(/(<meta name="theme-color" content=")[^"]*(">)/, `$1${brand.theme_color}$2`)
    .replace(/<h1>[^<]*<\/h1>/, `<h1>${brand.name}</h1>`)
    .replace(/<p class="eyebrow">[^<]*<\/p>/, `<p class="eyebrow">${eyebrow}</p>`)
    .replace(/<p class="subtitle">[^<]*<\/p>/, `<p class="subtitle">${subtitle}</p>`);
  outputs.set('web/index.html', html);
  for (const name of await readdir(join(root, 'web/design/icons'))) {
    outputs.set(`web/icons/${name}`, await readFile(join(root, 'web/design/icons', name), 'utf8'));
  }
  return outputs;
}
export async function checkBrand(root, check = true) {
  const drift = [];
  for (const [path, expected] of await brandOutputs(root)) {
    if (check) {
      if (await readFile(join(root, path), 'utf8').catch(() => null) !== expected) drift.push(path);
    } else await writeFile(join(root, path), expected);
  }
  return drift;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const drift = await checkBrand(process.cwd(), process.argv.includes('--check'));
  if (drift.length) { console.error('Brand drift:', drift.join(', ')); process.exitCode = 1; }
}
