import test from 'node:test';
import assert from 'node:assert/strict';
import { guardContext } from '../aiyou/runtime.mjs';

function fixture(connection) {
  let route;
  const ctx = { connection, webServer: { register(row) { route = row; } } };
  guardContext(ctx).webServer.register({
    kind: 'prefix', path: '/aiyoucodex-dsh', auth: 'anonymous',
    handler(_req, res) { res.writeHead(200); res.end(); }
  });
  assert.equal(route.auth, 'required');
  return async (peer, method = 'GET', type = '') => {
    let result;
    await route.handler({ method, headers: { 'content-type': type } },
      { writeHead(status) { result = status; }, end() {} }, peer);
    return result;
  };
}

test('0.3 accepts only a live owner admitted by the native WebServer and retains write checks', async () => {
  const send = fixture({ admit() { throw new Error('webServer has already authenticated this request'); } });
  const owner = { principal: { kind: 'owner' }, signal: new AbortController().signal };
  assert.equal(await send(), 401);
  assert.equal(await send({ ...owner, signal: AbortSignal.abort() }), 401);
  assert.equal(await send({ principal: { kind: 'guest' } }), 403);
  assert.equal(await send({}), 403);
  assert.equal(await send(owner), 200);
  assert.equal(await send(owner, 'POST', 'text/plain'), 415);
  assert.equal(await send(owner, 'POST', 'application/json'), 200);
});

test('prior hosts still enforce native requestRejection and an unknown host fails closed', async () => {
  const owner = { principal: { kind: 'owner' } };
  assert.equal(await fixture({})(owner), 503);
  assert.equal(await fixture({ requestRejection: () => 403 })(owner), 403);
  assert.equal(await fixture({ requestRejection: () => 401 })(undefined), 401);
  assert.equal(await fixture({ requestRejection: () => undefined })(undefined), 200);
});
