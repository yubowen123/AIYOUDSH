import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createLayaSearchController } from "../aiyou/lib/laya-search.mjs";

test("idle snapshots never launch Laya or crawl a disabled history index", async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "aiyou-idle-search-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const statePath = path.join(dir, "settings.json");
  await writeFile(statePath, JSON.stringify({enabled:false}));
  let starts = 0, scans = 0;
  const runtime = {ready:false, start: async () => { starts++; runtime.ready=true; }, stop(){}};
  const index = {ready:false, documents:[], profiles:new Map(), refresh:async () => { scans++; index.ready=true; }};
  const c = createLayaSearchController({runtime, index, statePath});
  c.snapshot();
  await c.check();
  assert.equal(c.snapshot().canEnable, true);
  assert.deepEqual([starts, scans], [0,0]);
  assert.equal((await c.request({action:"toggle",enabled:true})).status.enabled, true);
  assert.deepEqual([starts, scans], [1,1]);
  await c.request({action:"toggle",enabled:false});
  for (let n=0;n<10;n++) c.snapshot();
  assert.deepEqual([starts, scans], [1,1]);
  await c.request({action:"refresh"});
  assert.deepEqual([starts, scans], [2,2]);
  assert.equal(c.snapshot().enabled,false);
});
