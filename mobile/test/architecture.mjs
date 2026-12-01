import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// Use the bundler's resolved graph, including lazy chunks and re-exports.
const root = fileURLToPath(new URL('../../', import.meta.url));
const src = new URL('../../game/src/', import.meta.url);
const { metafile } = await build({
  absWorkingDir: root,
  entryPoints: ['mobile/entry.js'],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  write: false,
  metafile: true,
});
const domain = ['course', 'tasks', 'battle', 'session', 'progress', 'practice', 'tones', 'books', 'minigame', 'recognition'];
const view = ['ui', 'map-view', 'reports-view', 'play-view', 'beam', 'practice-board', 'books-view', 'scene-view', 'charge-view', 'mini-view'];
const services = ['platform', 'input', 'catalog', 'tracing'];
const groups = {
  domain,
  story: ['themes', 'narration'],
  view,
  services,
  arena: ['arena'],
  app: ['app', 'book-library'],
};
const permits = {
  domain: ['domain'],
  story: ['domain', 'story'],
  view: ['domain', 'story', 'view'],
  services: ['domain'],
  arena: ['story', 'domain'],
  app: Object.keys(groups),
};
const owner = new Map(
  Object.entries(groups).flatMap(([group, modules]) =>
    modules.map((m) => [`game/src/${m}.js`, group]),
  ),
);
const files = (await readdir(src, { recursive: true })).filter((f) =>
  /\.[cm]?js$/.test(f),
);
assert.deepEqual(
  new Set(files.map((f) => `game/src/${f}`)),
  new Set(owner.keys()),
  '每个运行时模块应有明确职责',
);
const visited = new Set();
function visit(path, ancestors) {
  assert.ok(
    !ancestors.includes(path),
    `循环依赖 ${[...ancestors, path].join(' → ')}`,
  );
  if (visited.has(path)) return;
  const file = metafile.inputs[path];
  assert.ok(file, `入口未使用 ${path}`);
  for (const edge of file.imports) {
    if (!owner.has(edge.path)) {
      assert.ok(
        owner.get(path) === 'arena' &&
          edge.path === 'game/vendor/three-r180.js',
        `${path} 越过主机或第三方边界 ${edge.path}`,
      );
      continue;
    }
    assert.ok(
      permits[owner.get(path)].includes(owner.get(edge.path)),
      `${path} 不应依赖 ${edge.path}`,
    );
    if (owner.get(edge.path) === 'arena')
      assert.equal(edge.kind, 'dynamic-import', 'Three.js 必须延迟载入');
    visit(edge.path, [...ancestors, path]);
  }
  visited.add(path);
}
for (const path of owner.keys()) visit(path, []);
for (const file of files) {
  const source = await readFile(new URL(file, src), 'utf8');
  assert.doesNotMatch(
    source,
    /\b(?:ultraman_bay_v1|forest_squad_v1)\b/,
    `${file} 硬编码了剧情包`,
  );
  if (domain.includes(file.replace('.js', ''))) {
    assert.doesNotMatch(
      source,
      /\b(?:document|localStorage|window|fetch|Capacitor)\b/,
      `${file} 领域规则引用了环境服务`,
    );
    assert.doesNotMatch(
      source,
      /['"](?:TR|T|Z|G)-\d{3}['"]/,
      `${file} 硬编码了关卡 ID`,
    );
  }
}
console.log(
  `${visited.size} 个运行时模块均从入口可达，依赖方向、动态加载和循环检查通过`,
);
