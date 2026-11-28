import { execFileSync } from 'node:child_process';
import {
  cp,
  mkdir,
  readFile,
  readdir,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('.', import.meta.url));
const game = resolve(root, '../game');
const out = resolve(root, 'dist');
const platform = process.argv[2];
if (platform && !['android', 'ios'].includes(platform))
  throw new Error('Expected android or ios');
execFileSync('python3', [resolve(root, '../tools/prepare_assets.py')], {
  stdio: 'inherit',
});
await mkdir(out, { recursive: true });
for (const file of ['assets', 'art', 'style.css', 'map.css', 'touch.css']) {
  await cp(resolve(game, file), resolve(out, file), { recursive: true });
}
const bundle = await build({
  entryPoints: [resolve(root, 'entry.js')],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  splitting: true,
  metafile: true,
  outdir: out,
  entryNames: 'app',
  chunkNames: 'chunks/[name]-[hash]',
});
const built = new Set(
  Object.keys(bundle.metafile.outputs).map((path) => resolve(path)),
);
const chunks = resolve(out, 'chunks');
for (const file of await readdir(chunks)) {
  const path = resolve(chunks, file);
  if (file.endsWith('.js') && !built.has(path)) await unlink(path);
}
await cp(
  resolve(game, 'vendor/three-LICENSE.txt'),
  resolve(out, 'three-LICENSE.txt'),
);
const html = await readFile(resolve(game, 'index.html'), 'utf8');
await writeFile(
  resolve(out, 'index.html'),
  html.replace('./src/app.js', './app.js'),
);
if (platform) {
  const cli = resolve(root, 'node_modules/@capacitor/cli/bin/capacitor');
  const command = existsSync(resolve(root, platform)) ? 'sync' : 'add';
  execFileSync(process.execPath, [cli, command, platform], {
    cwd: root,
    stdio: 'inherit',
  });
}
