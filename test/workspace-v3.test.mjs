import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const pkg = new URL('../packages/dsh-client-ui-workspace/', import.meta.url);
const read = file => readFile(new URL(file, pkg), 'utf8');
const retention = await read('src/aiyou-recent-views.js');
const navigation = await read('src-recovered/lib/client_js/0008-lib-types-client-navigation.js.js');

function store(initial) {
  const listeners = new Set();
  let state = initial;
  return {
    getSnapshot: () => state,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    set(next = state) { state = next; for (const fn of listeners) fn(); },
    listeners,
  };
}

function fixture(limit = 1, modern = true) {
  const effects = [], active = new Set(), retried = [], issues = [], forks = [], placed = [];
  const byId = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'blank', 'child', 'gone'].map(id =>
    [id, { id, blank: id === 'blank', retainedBy: {} }]));
  const list = store({ phase: 'ready', byId, ids: Object.keys(byId) });
  const workspaces = { list: store({ phase: 'ready', items: [], pinnedSessionIds: [], archivedSessionIds: [] }) };
  const statuses = store(new Map());
  const config = store(limit);
  const sessions = {
    list,
    subagentAddress: id => id === 'child' ? { id, parent: 'a' } : undefined,
    retain(target, {source}) {
      const id = target.id ?? target;
      if (source === 'recentViews') {
        if (id === 'gone') {
          retried.push(id);
          list.set();
          throw new Error('no longer accessible');
        }
        if (id === 'child') assert.equal(target.parent, 'a');
        assert.equal(active.has(id), false);
        active.add(id);
      } else {
        assert.equal(source, 'mainView');
        byId[id].retainedBy.mainView = 1;
      }
      list.set();
      return {sessionId: id, release() {
        if (source === 'recentViews') assert.ok(active.delete(id));
        else byId[id].retainedBy.mainView = 0;
        list.set();
      }};
    },
    fork(input) { forks.push(input); input.onCreated?.('child'); return 'child'; },
  };
  const context = {
    AbortController, AbortSignal, console: { warn: (...args) => issues.push(args) },
    _deepseek_ai_cordis: { Service: class { constructor(ctx) { this.ctx = ctx; } } },
    _deepseek_ai_dsh_client_store: { createSnapshotStore: store },
    pinOrderAccounts: () => ['group'], pinOrderSource: () => ({}),
  };
  const Service = vm.runInNewContext((modern ? retention : '') + '\n' + navigation + '\nUiWorkspaceService', context);
  const ctx = {
    layout: { selectPanel() {} },
    effect(fn) { effects.push(fn); },
    ...(modern ? { uiSession: { sessionStatus: statuses } } : {}),
  };
  const service = new Service(ctx, {}, workspaces, sessions, { placeForkOrder: (...args) => placed.push(args) }, () => {}, config);
  service.watchNavigation = () => () => {};
  const cleanup = effects.map(fn => fn());
  return { active, list, byId, workspace: workspaces.list, statuses, config, service, retried, issues, forks, placed,
    show: (...ids) => ids.forEach(id => service.openSession(id)),
    stop: () => cleanup.forEach(stop => stop()) };
}

test('recent views honor pin priority, then MRU, live zero and teardown, without filtering the session list', () => {
  const f = fixture(2);
  f.workspace.set({ ...f.workspace.getSnapshot(), pinnedSessionIds: ['a', 'e'] });
  f.show('a', 'b', 'c', 'd');
  assert.deepEqual(f.active, new Set(['a', 'c']));
  f.show('a');
  assert.deepEqual(f.active, new Set(['c', 'd']));
  f.config.set(1);
  assert.deepEqual([...f.active], ['d']);
  f.config.set(0);
  assert.equal(f.active.size, 0);
  assert.equal(f.list.getSnapshot().ids.length, 8);
  f.stop();
  for (const source of [f.list, f.statuses, f.config, f.workspace]) assert.equal(source.listeners.size, 0);
});

test('busy, unread and waiting views do not spend idle slots and archives release immediately', () => {
  const f = fixture(0);
  f.byId.a.running = true;
  f.statuses.set(new Map([['b', { completionUnread: true }], ['child', { pendingInteraction: {} }], ['c', { running: true }]]));
  f.show('a', 'b', 'child', 'c', 'blank', 'd');
  assert.deepEqual(f.active, new Set(['a', 'b', 'child', 'c']));
  f.workspace.set({ ...f.workspace.getSnapshot(), archivedSessionIds: ['c'] });
  assert.equal(f.active.has('c'), false);
  f.statuses.set(new Map());
  assert.deepEqual([...f.active], ['a']);
  f.stop();
  assert.equal(f.active.size, 0);
});

test('retain rejection does not spin, interrupt navigation or leak a subscription', () => {
  const f = fixture(3);
  f.show('a', 'gone', 'b', 'c');
  assert.deepEqual(f.retried, ['gone']);
  assert.equal(f.issues.length, 1);
  assert.equal(f.service.selection.getSnapshot().sessionId, 'c');
  assert.deepEqual(f.active, new Set(['a', 'b']));
  f.stop();
  assert.equal(f.active.size, 0);
});

test('0.3 forwards the exact fork position and retains placement, while 0.2 requests no new services', async () => {
  for (const modern of [true, false]) {
    const f = fixture(3, modern);
    f.show('a', 'b');
    assert.equal(f.active.size, modern ? 1 : 0);
    let forwarded;
    await f.service.forkSession('a', id => { forwarded = id; }, { atSeq: 0 });
    assert.equal(forwarded, 'child');
    assert.equal(f.forks[0].atSeq, modern ? 0 : undefined);
    assert.equal(f.placed.length, modern ? 1 : 0);
    f.stop();
  }
});
