import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, rmdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gameClip } from '../game/src/narration.js';
import { selectTheme } from '../game/src/themes.js';

test('两套剧情全部 800 关的每句课程台词均能解析到随包 MP3', async t => {
  const game = new URL('../game/', import.meta.url);
  const dir = await mkdtemp(join(tmpdir(), 'course-audio-test-'));
  const script = join(dir, 'script.json');
  t.after(async () => { await rm(script, { force: true }); await rmdir(dir); });
  execFileSync(process.execPath, [fileURLToPath(new URL('../tools/recording_script.mjs', import.meta.url)), script]);
  const [table, data, art] = await Promise.all([script, new URL('assets/levels.json', game), new URL('assets/art-index.json', game)]
    .map(async path => JSON.parse(await readFile(path, 'utf8'))));
  const catalogs = Object.keys(data.theme_packs).map(id => selectTheme({ data, art }, id));
  const clips = new Set();
  for (const catalog of catalogs) {
    const levels = new Set();
    for (const row of table.game.filter(row => row.theme.split('、').includes(catalog.style.label))) {
      row.levelIds.forEach(id => levels.add(id));
      const url = gameClip(catalog, row.lang, row.text, row.voice);
      assert.ok(url, `${catalog.style.label} ${row.source} ${row.slot} ${row.text}`);
      clips.add(url);
    }
    assert.equal(levels.size, 800);
  }
  for (const clip of clips) {
    assert.match(clip, /^\.\/assets\/voice\/.+\.mp3$/);
    assert.ok((await stat(new URL(clip, game))).size > 300, clip);
  }
});
