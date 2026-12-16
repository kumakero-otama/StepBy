(function initRoadInfoQueue(global) {
  "use strict";
  if (!global.StepByRecordQueue) return;
  const storage = global.StepByRecordQueue.createIndexedDbStorage("stepby-ui0-road-info-queue-v1", "jobs");
  const authFetch = global.AuthToken && typeof global.AuthToken.authFetch === "function"
    ? global.AuthToken.authFetch : global.fetch.bind(global);
  const ownerId = (value) => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
  function failure(reason, status, retryable = false, message = reason) {
    return Object.assign(new Error(message), { reason, httpStatus: status || null, retryable });
  }
  function httpFailure(response, prefix) {
    const status = response.status;
    const error = failure(status === 401 ? "auth_required" : `${prefix}_http_${status}`, status,
      [408, 425, 429].includes(status) || status >= 500, `${prefix}_failed:${status}`);
    const header = response.headers && response.headers.get("Retry-After");
    if (header) {
      const seconds = Number(header);
      const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
      if (Number.isFinite(delay) && delay > 0) error.retryAfterMs = delay;
    }
    return error;
  }
  async function currentOwner() {
    const response = await authFetch("/auth/me", { cache: "no-store" });
    if (!response.ok) throw httpFailure(response, "road_info_auth");
    const payload = await response.json();
    const id = ownerId(payload && payload.user && payload.user.userId);
    if (!id) throw failure("auth_required");
    return id;
  }
  function cachedOwner() {
    try {
      const user = JSON.parse(global.localStorage.getItem("cached_profile_user.v1"));
      return ownerId(user && user.userId);
    } catch (_) { return null; }
  }
  const queue = new global.StepByRecordQueue.RecordQueue({
    storage,
    handler: async (payload, { job, checkpoint }) => {
      if ((job.completedStages || []).includes("road_info_saved")) return;
      if (!ownerId(payload.ownerUserId)) throw failure("legacy_owner_confirmation_required");
      if (await currentOwner() !== ownerId(payload.ownerUserId)) throw failure("owner_mismatch");
      const response = await authFetch("/api/road-info", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": payload.id },
        body: payload.body,
      });
      if (!response.ok) throw httpFailure(response, "road_info_save");
      if(global.APP_CONFIG?.ENVIRONMENT==="alpha"){
        let shareRequested=false;
        try {shareRequested=Boolean(JSON.parse(payload.body).sharePeerId);} catch {}
        if(shareRequested){
          const result=await response.json().catch(()=>null);
          job.shareOutcome=result?.shared===true?"shared"
            :result?.shareError==="recipient_unavailable"||(result?.shared===false&&!result.shareError)
              ?"recipient_unavailable":"sharing_failed";
        }
      }
      await checkpoint("road_info_saved");
    },
    onChange(event) {
      const error = event.error;
      const detail = { jobId: event.job && event.job.id, status: event.type,
        ownerUserId:event.job?.payload?.ownerUserId,
        reason: error && (error.reason || "network_error"), message: error && error.message,
        httpStatus: error && error.httpStatus || null,
        shareOutcome:event.job?.shareOutcome,
        nextAttemptAt: event.job && event.job.nextAttemptAt };
      try {
        if(event.type==="completed"&&["recipient_unavailable","sharing_failed"].includes(detail.shareOutcome)){
          const key="roadInfoShareOutcomes.v1."+detail.ownerUserId;
          const previous=JSON.parse(global.sessionStorage.getItem(key)||"[]");
          global.sessionStorage.setItem(key,JSON.stringify([...previous,detail.shareOutcome].slice(-10)));
        }
        if (event.type === "completed") global.sessionStorage.setItem("roadInfoPostCompleted.v1", "1");
        if (event.type === "retry") global.sessionStorage.setItem("roadInfoPostRetry.v1", "1");
      } catch (_) {}
      global.dispatchEvent(new global.CustomEvent("stepby:road-info-queue", { detail }));
    },
  });
  // RecordQueue awaits handler failures before persisting the job; attach durable metadata there.
  const handler = queue.handler;
  queue.setHandler(async (payload, context) => {
    try { await handler(payload, context); }
    catch (error) {
      context.job.failureReason = error.reason || "network_error";
      context.job.httpStatus = error.httpStatus || null;
      throw error;
    }
  });
  let flushing = null;
  async function flush() {
    if (flushing) return flushing;
    flushing = (async () => {
      const waiting = (await storage.getAll()).filter((job) => job.status === "blocked" &&
        ["auth_required", "owner_mismatch"].includes(job.failureReason) && ownerId(job.payload && job.payload.ownerUserId));
      if (waiting.length) {
        let id;
        try { id = await currentOwner(); } catch (_) { id = null; }
        for (const job of waiting) {
          if (ownerId(job.payload.ownerUserId) !== id) continue;
          job.status = "pending";
          job.nextAttemptAt = Date.now();
          await storage.put(job);
        }
      }
      await queue.flush();
    })();
    try { await flushing; } finally { flushing = null; }
  }
  global.StepByRoadInfoQueue = {
    async enqueue(body, id, ownerUserId) {
      const owner = ownerId(ownerUserId) || cachedOwner() || await currentOwner();
      return queue.enqueue({ id, body, ownerUserId: owner });
    },
    flush,
    async pending() { return (await storage.getAll()).filter((job) => job.status !== "completed"); },
    async recover(jobId, options = {}) {
      const job = (await storage.getAll()).find((entry) => entry.id === jobId);
      if (!job || job.status === "completed") return false;
      if (job.status !== "blocked" || queue.running) throw failure("job_not_recoverable");
      const id = await currentOwner();
      const latest = (await storage.getAll()).find((entry) => entry.id === jobId);
      if (queue.running || !latest || latest.status !== "blocked" || latest.updatedAt !== job.updatedAt) {
        throw failure("job_not_recoverable");
      }
      if (!ownerId(job.payload && job.payload.ownerUserId)) {
        if (options.confirmLegacyOwner !== true) throw failure("legacy_owner_confirmation_required");
        job.payload.ownerUserId = id;
      }
      if (ownerId(job.payload.ownerUserId) !== id) throw failure("owner_mismatch");
      job.status = "pending";
      job.nextAttemptAt = Date.now();
      job.updatedAt = Date.now();
      await storage.put(job);
      await flush();
      return true;
    },
  };
  const resume = () => { void flush().catch(() => {}); };
  global.addEventListener("online", resume);
  global.addEventListener("pageshow", resume);
  resume();
})(window);
