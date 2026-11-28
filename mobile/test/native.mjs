import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
const config = JSON.parse(await readFile(new URL('capacitor.config.json', root)));
const release = JSON.parse(await readFile(resolve(fileURLToPath(root), '..', process.env.GAME_RELEASE || 'content/release.json')));
assert.deepEqual(config, { ...release.application, webDir: 'dist' });
const files = (await readdir(dist, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile());
for (const directory of ['android/app/src/main/assets/', 'ios/App/App/']) {
  const native = new URL(directory, root);
  const embedded = JSON.parse(await readFile(new URL('capacitor.config.json', native)));
  assert.equal(embedded.appId, config.appId);
  assert.equal(embedded.appName, config.appName);
  for (const entry of files) {
    const source = join(entry.parentPath, entry.name);
    const name = relative(fileURLToPath(dist), source);
    const bundled = join(fileURLToPath(native), 'public', name);
    assert.ok((await readFile(source)).equals(await readFile(bundled)), `${directory}${name}`);
  }
  console.log(`${directory} 与 ${files.length} 个离线包文件一致`);
}
