import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { createScreenshotLauncher } from '../aiyou/lib/desktop-screenshot.mjs';
import { apply } from '../aiyou/modules/core/index.js';

test('Windows screenshot opens a fixed system command and unsupported hosts produce a clear error', async () => {
  const calls = [];
  const launch = createScreenshotLauncher({
    platform: 'win32', systemRoot: 'D:\\Windows',
    run: async (...args) => { calls.push(args); },
  });
  await launch();
  assert.equal(calls.length, 1);
  const [exe, args, options] = calls[0];
  assert.equal(exe, 'D:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.match(args.at(-1), /ms-screenclip:/);
  assert.match(args.at(-1), /System32\\SnippingTool\.exe/);
  assert.equal(options.windowsHide, true);
  await assert.rejects(createScreenshotLauncher({ platform: 'linux' })(), { status: 501 });
});

test('Mac screenshot awaits launch and ignores overlapping overlay requests', async () => {
  const calls = [];
  const launch = createScreenshotLauncher({
    platform: 'darwin',
    start: (exe, args) => {
      const child = new EventEmitter();
      calls.push({ exe, args, child });
      queueMicrotask(() => child.emit('spawn'));
      return child;
    },
  });
  await Promise.all([launch(), launch()]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].exe, '/usr/sbin/screencapture');
  assert.deepEqual(calls[0].args, ['-i', '-U', '-c', '-x', '-d']);
  calls[0].child.emit('close');
  await launch();
  assert.equal(calls.length, 2);
});

test('DSH accepts screenshot invocation only through the authenticated JSON POST route', async () => {
  const routes = new Map();
  const ctx = {
    connection: { requestRejection: req => req.headers.fixture === 'trusted' ? undefined : 401 },
    inject: (_names, callback) => callback(ctx),
    effect: (callback, name) => { if (!name.endsWith(':lifecycle')) callback(); },
    webServer: { register: value => routes.set(value.path, value.handler) },
  };
  apply(ctx);
  const path = '/aiyoucodex-dsh/screenshot';
  const request = async (method, headers) => {
    let status;
    await routes.get(path)({ url: path, method, headers }, {
      writeHead: value => { status = value; },
      end() {},
    });
    return status;
  };
  assert.equal(await request('POST', { 'content-type': 'application/json' }), 401);
  assert.equal(await request('GET', { fixture: 'trusted' }), 405);
  assert.equal(await request('POST', { fixture: 'trusted' }), 415);
});

test('DSH screenshot button starts one capture on click and reports unavailable system tools', async () => {
  const source = await readFile(new URL('../packages/dsh-client-ui-sidebar/src/aiyou-header.js', import.meta.url), 'utf8');
  const changes = [];
  const requests = [];
  const load = vm.runInNewContext(`(() => { ${source}; return AiyouScreenshotButton; })()`, {
    react: {
      Fragment: 'fragment',
      createElement: (tag, props, ...children) => ({ tag, props, children }),
      useState: initial => [initial, value => changes.push(value)],
    },
    AiyouShortcutIcon() {},
    fetch: async (path, options) => {
      requests.push({ path, method: options.method, body: options.body });
      return { ok: false, json: async () => ({ error: '截图工具不可用' }) };
    },
  });
  const [button] = load().children;
  assert.equal(button.props['aria-label'], '截图');
  assert.equal(requests.length, 0);
  await button.props.onClick();
  assert.deepEqual(requests, [{ path: '/aiyoucodex-dsh/screenshot', method: 'POST', body: '{}' }]);
  assert.deepEqual(changes, ['', true, '截图工具不可用', false]);
});

test('the native DSH editor can assign the screenshot command and invoke the existing capture route', async () => {
  const source = await readFile(new URL('../packages/dsh-client-ui-sidebar/src/aiyou-header.js', import.meta.url), 'utf8');
  const requests = [];
  const installShortcut = vm.runInNewContext(`(() => { ${source}; return installAiyouScreenshotShortcut; })()`, {
    fetch: async (path, options) => {
      requests.push([path, options.method]);
      return { ok: true, json: async () => ({ ok: true }) };
    },
  });
  let command;
  installShortcut({
    effect: callback => callback(),
    shortcuts: { register: feature => { command = feature; } },
  });
  assert.equal(command.id, 'aiyou.screenshot');
  assert.equal(command.label(), '截图并复制');
  assert.deepEqual(Object.keys(command.defaults), []);
  assert.deepEqual(requests, []);
  const action = command.resolve();
  assert.equal(action.status, 'handled');
  await action.run();
  assert.deepEqual(requests, [['/aiyoucodex-dsh/screenshot', 'POST']]);
});
