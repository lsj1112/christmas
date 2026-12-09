import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { build } from 'esbuild';
const root = resolve(import.meta.dirname, '..');
const output = resolve(root, 'dist');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of ['index.html', 'styles.css', 'assets']) {
  await cp(resolve(root, file), resolve(output, file), { recursive: true });
}
await build({
  entryPoints: [resolve(root, 'app.js')],
  outfile: resolve(output, 'app.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  legalComments: 'eof',
});

// Each changed asset gets a fresh URL, so older sample data cannot linger in cache.
const pagePath = resolve(output, 'index.html');
let html = await readFile(pagePath, 'utf8');
for (const name of ['styles.css', 'app.js']) {
  const content = await readFile(resolve(output, name));
  const revision = createHash('sha256').update(content).digest('hex').slice(0, 12);
  html = html.replaceAll('./' + name, './' + name + '?v=' + revision);
}
await writeFile(pagePath, html);
console.log('Static site built in dist/. Ready for GitHub Pages.');
