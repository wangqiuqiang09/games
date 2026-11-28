import test from 'node:test';
import assert from 'node:assert/strict';
import {
  configureHost,
  loadProgress,
  saveProgress,
  connectControls,
} from '../game/src/platform.js';

const old = {
  version: 1,
  sound: false,
  track: 'math',
  records: {
    'T-001': {
      best: 'transfer',
      cleared: true,
      lastTier: 'A',
      lastBlocks: 1,
      lastMastery: 'prompted',
    },
  },
  futureField: 1,
};
function local(value) {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem(key) {
        assert.equal(key, 'bay-guardian.v1');
        return value;
      },
      setItem(key, data) {
        assert.equal(key, 'bay-guardian.v1');
        value = data;
      },
    },
  });
}
test('浏览器及原生读取 v1、保留未知字段，缺失原生记录时回读浏览器', async () => {
  local(JSON.stringify(old));
  configureHost({ read: async () => null });
  assert.deepEqual(await loadProgress(), old);
  local('{');
  configureHost({ read: async () => JSON.stringify(old) });
  assert.deepEqual(await loadProgress(), old);
  configureHost({});
  assert.deepEqual((await loadProgress()).records, {});
  assert.equal(await saveProgress(old), true);
  assert.deepEqual(await loadProgress(), old);
});
test('快速写入保存各自快照，前一次失败不阻塞后续写入', async () => {
  const saved = [];
  let release;
  const barrier = new Promise((resolve) => {
    release = resolve;
  });
  configureHost({
    write: async (key, value) => {
      assert.equal(key, 'bay-guardian.v1');
      saved.push(JSON.parse(value).track);
      if (saved.length === 1) {
        await barrier;
        throw Error('unavailable');
      }
    },
  });
  const data = structuredClone(old);
  const first = saveProgress(data);
  data.track = 'english';
  const second = saveProgress(data);
  await Promise.resolve();
  assert.deepEqual(saved, ['math']);
  release();
  assert.deepEqual(await Promise.all([first, second]), [false, true]);
  assert.deepEqual(saved, ['math', 'english']);
});
test('系统返回与 Escape 共用处理，后台或不可见时仅暂停一次', () => {
  const doc = new EventTarget();
  doc.hidden = false;
  globalThis.document = doc;
  const changes = [];
  let active,
    back,
    backs = 0;
  configureHost({
    onActive: (fn) => {
      active = fn;
    },
    onBack: (fn) => {
      back = fn;
    },
  });
  connectControls({
    back: () => ++backs > 0,
    activeChanged: (value) => changes.push(value),
  });
  active(false);
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  active(true);
  doc.hidden = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(changes, [false, true]);
  const key = new Event('keydown', { cancelable: true });
  key.key = 'Escape';
  doc.dispatchEvent(key);
  assert.equal(key.defaultPrevented, true);
  assert.ok(back());
  assert.equal(backs, 2);
});

test('v1 中单条损坏数据可恢复，其他记录和偏好保留', async () => {
  configureHost({});
  local(JSON.stringify({ ...old, records: { ...old.records, 'T-002': null } }));
  assert.deepEqual(await loadProgress(), old);
  local(JSON.stringify({ ...old, records: [] }));
  assert.deepEqual((await loadProgress()).records, {});
});
