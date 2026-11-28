import { execFileSync } from 'node:child_process';
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('.', import.meta.url));
const game = resolve(root, '../game');
const dist = resolve(root, 'dist');
const platform = process.argv[2];
if (platform && !['android', 'ios'].includes(platform))
  throw Error('Expected android or ios');

// Generate from tracked inputs each time. A removed theme, image or code chunk
// cannot leak from a previous build or the developer's preview directory.
const temp = await mkdtemp(resolve(root, '.package-'));
const out = resolve(temp, 'dist');
const previous = resolve(temp, 'previous');
try {
  await mkdir(out);
  execFileSync(
    'python3',
    [
      resolve(root, '../tools/prepare_assets.py'),
      '--output',
      resolve(out, 'assets'),
    ],
    { stdio: 'inherit' },
  );
  const html = await readFile(resolve(game, 'index.html'), 'utf8');
  for (const [, file] of html.matchAll(/href="\.\/([^"?]+\.css)"/g))
    await cp(resolve(game, file), resolve(out, file));
  await cp(resolve(game, 'art'), resolve(out, 'art'), { recursive: true });
  await cp(
    resolve(game, 'vendor/three-LICENSE.txt'),
    resolve(out, 'three-LICENSE.txt'),
  );
  await build({
    entryPoints: [resolve(root, 'entry.js')],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    splitting: true,
    outdir: out,
    entryNames: 'app',
    chunkNames: 'chunks/[name]-[hash]',
  });
  await writeFile(
    resolve(out, 'index.html'),
    html.replace('./src/app.js', './app.js'),
  );
  if (existsSync(dist)) await rename(dist, previous);
  try {
    await rename(out, dist);
  } catch (error) {
    if (existsSync(previous) && !existsSync(dist)) await rename(previous, dist);
    throw error;
  }
} finally {
  // Preserve the recoverable copy if restoring the previous build itself failed.
  if (existsSync(dist) || !existsSync(previous))
    await rm(temp, { recursive: true, force: true });
}
if (platform) {
  const cli = resolve(root, 'node_modules/@capacitor/cli/bin/capacitor');
  const command = existsSync(resolve(root, platform)) ? 'sync' : 'add';
  execFileSync(process.execPath, [cli, command, platform], {
    cwd: root,
    stdio: 'inherit',
  });
}
