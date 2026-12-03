import test from "node:test";
import assert from "node:assert/strict";
import { drainSchedulerQueue, sendSchedulerTick } from "./index.mjs";

test("scheduler sends a bounded authenticated HTTPS tick to the LiveYours endpoint", async () => {
  const calls = [];
  const result = await sendSchedulerTick({
    LIVEYOURS_API_ORIGIN: "https://liveyours.example",
    SCHEDULER_SHARED_SECRET: "s".repeat(48),
  }, async (url, options) => {
    calls.push({ url: String(url), options });
    return new Response(JSON.stringify({ processed: 1 }), { status: 200 });
  });

  assert.deepEqual(result, { processed: 1 });
  assert.equal(calls[0].url, "https://liveyours.example/api/internal/scheduler/tick");
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.headers.Authorization, `Bearer ${"s".repeat(48)}`);
  assert.equal(calls[0].options.body, "{}");
});

test("scheduler refuses insecure or credential-bearing origins before a network request", async () => {
  let called = false;
  await assert.rejects(
    sendSchedulerTick({
      LIVEYOURS_API_ORIGIN: "http://user:pass@internal.example",
      SCHEDULER_SHARED_SECRET: "s".repeat(48),
    }, async () => { called = true; }),
    { message: "scheduler_configuration_invalid" },
  );
  assert.equal(called, false);
});

test("scheduler does not expose API response bodies in errors", async () => {
  await assert.rejects(
    sendSchedulerTick({
      LIVEYOURS_API_ORIGIN: "https://liveyours.example",
      SCHEDULER_SHARED_SECRET: "sensitive-token-not-logged".padEnd(48, "x"),
    }, async () => new Response("private upstream detail", { status: 503 })),
    (error) => error.message === "scheduler_api_unavailable"
      && !error.message.includes("private") && !error.message.includes("sensitive"),
  );
});

test("scheduler rejects missing or short shared secrets without calling the API", async () => {
  let called = false;
  await assert.rejects(
    sendSchedulerTick({ LIVEYOURS_API_ORIGIN: "https://liveyours.example", SCHEDULER_SHARED_SECRET: "short" }, async () => { called = true; }),
    { message: "scheduler_configuration_invalid" },
  );
  assert.equal(called, false);
});

test("scheduled invocation drains queued jobs and stops when the queue is empty", async () => {
  let calls = 0;
  const result = await drainSchedulerQueue({
    LIVEYOURS_API_ORIGIN: "https://liveyours.example",
    SCHEDULER_SHARED_SECRET: "s".repeat(48),
  }, async () => {
    calls += 1;
    return new Response(JSON.stringify({ processed: calls <= 3 }), { status: 200 });
  });

  assert.deepEqual(result, { ticks: 4, processed: 3 });
  assert.equal(calls, 4);
});

test("scheduled invocation has a fixed maximum work budget", async () => {
  let calls = 0;
  const result = await drainSchedulerQueue({
    LIVEYOURS_API_ORIGIN: "https://liveyours.example",
    SCHEDULER_SHARED_SECRET: "s".repeat(48),
  }, async () => {
    calls += 1;
    return new Response(JSON.stringify({ processed: true }), { status: 200 });
  });

  assert.deepEqual(result, { ticks: 20, processed: 20 });
  assert.equal(calls, 20);
});
