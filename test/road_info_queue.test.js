const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const clone = (value) => JSON.parse(JSON.stringify(value));
const tick = async () => { for (let i = 0; i < 80; i++) await Promise.resolve(); };
function setup(initial = [], options = {}) {
  const records = new Map(initial.map((job) => [job.id, clone(job)]));
  const calls = [], events = [];
  const state = { owner: 7, status: 200, retryAfter: null, offline: false };
  const storage = { getAll: async () => [...records.values()].map(clone),
    put: async (job) => records.set(job.id, clone(job)), delete: async (id) => records.delete(id) };
  const window = { APP_CONFIG:options.alpha?{ENVIRONMENT:"alpha"}:null,navigator: { onLine: true }, setTimeout: () => 1, clearTimeout() {},
    localStorage: { getItem: () => options.cached ? JSON.stringify({ userId: options.cached }) : null },
    sessionStorage: { setItem() {} }, addEventListener() {},
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
    dispatchEvent: (event) => events.push(event.detail),
    AuthToken: { authFetch: async (url, init) => {
      calls.push({ url, init });
      if (state.offline) throw new TypeError("offline");
      if (url === "/auth/me") return { ok: true, json: async () => ({ user: { userId: state.owner } }) };
      return { ok: state.status < 400, status: state.status, headers: { get: () => state.retryAfter },json:async()=>options.response };
    } } };
  vm.runInNewContext(fs.readFileSync("UI0/map/async-record-queue.js", "utf8"), { window });
  window.StepByRecordQueue.createIndexedDbStorage = () => storage;
  vm.runInNewContext(fs.readFileSync("UI0/road-info-queue.js", "utf8"), { window });
  return { records, calls, events, state, api: window.StepByRoadInfoQueue };
}
function job(id, owner) {
  return { id, payload: { id, body: '{"tag_id":4}', ...(owner ? { ownerUserId: owner } : {}) },
    completedStages: [], status: "retry", attempts: 2, nextAttemptAt: 0, createdAt: 1, updatedAt: 1 };
}
(async () => {
  const legacy = setup([job("legacy")]);
  await tick();
  assert.equal(legacy.records.get("legacy").status, "blocked");
  assert.equal(legacy.records.get("legacy").failureReason, "legacy_owner_confirmation_required");
  assert.equal(legacy.calls.length, 0);
  await assert.rejects(legacy.api.recover("legacy"), /legacy_owner_confirmation_required/);
  await legacy.api.recover("legacy", { confirmLegacyOwner: true });
  assert.equal(legacy.records.get("legacy").status, "completed");
  assert.equal(legacy.calls.find((call) => call.url === "/api/road-info").init.body, '{"tag_id":4}');

  const wrongOwner = setup([job("scoped", 8)]);
  await tick();
  assert.equal(wrongOwner.records.get("scoped").failureReason, "owner_mismatch");
  assert.equal(wrongOwner.calls.filter((call) => call.url === "/api/road-info").length, 0);
  wrongOwner.state.owner = 8;
  await wrongOwner.api.flush();
  assert.equal(wrongOwner.records.get("scoped").status, "completed");

  for (const status of [400, 401, 403, 404, 409, 422, 408, 425, 429, 500, 503]) {
    const env = setup();
    await tick();
    env.state.status = status;
    env.state.retryAfter = "120";
    await env.api.enqueue("body", `http-${status}`, 7);
    await tick();
    const saved = env.records.get(`http-${status}`);
    const transient = [408, 425, 429, 500, 503].includes(status);
    assert.equal(saved.status, transient ? "retry" : "blocked", `status ${status}`);
    assert.equal(saved.httpStatus, status);
    assert.equal(saved.payload.body, "body");
    assert.equal((await env.api.pending()).length, 1);
    assert.equal(env.events.at(-1).httpStatus, status);
    if (transient) assert.ok(saved.nextAttemptAt >= Date.now() + 119000);
    if (status === 403) {
      await env.api.flush();
      assert.equal(env.calls.filter((call) => call.url === "/api/road-info").length, 1);
    }
  }
  const offline = setup([], { cached: 7 });
  await tick();
  offline.state.offline = true;
  await offline.api.enqueue("offline body", "offline");
  await tick();
  assert.equal(offline.records.get("offline").payload.ownerUserId, 7);
  assert.equal(offline.records.get("offline").status, "retry");
  for(const shareError of ["sharing_failed","recipient_unavailable"]){
    const env=setup([],{alpha:true,response:{shared:false,shareError}});
    await env.api.enqueue('{"sharePeerId":"42"}',shareError,7);
    await tick();
    assert.equal(env.records.get(shareError).status,"completed");
    assert.equal(env.events.at(-1).shareOutcome,shareError);
    assert.equal(env.calls.filter(call=>call.url==="/api/road-info").length,1);
  }
  console.log("road-info queue preserves failures, classifies HTTP retries and requires owner confirmation");
})().catch((error) => { console.error(error); process.exitCode = 1; });
