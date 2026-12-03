const REQUEST_TIMEOUT_MS = 25_000;
const MAX_TICKS_PER_CRON = 20;

export async function sendSchedulerTick(env, fetchImpl = fetch) {
  const origin = typeof env.LIVEYOURS_API_ORIGIN === "string" ? env.LIVEYOURS_API_ORIGIN.trim() : "";
  const secret = typeof env.SCHEDULER_SHARED_SECRET === "string" ? env.SCHEDULER_SHARED_SECRET : "";
  if (secret.length < 32) throw new Error("scheduler_configuration_invalid");

  let target;
  try {
    target = new URL("/api/internal/scheduler/tick", origin);
  } catch {
    throw new Error("scheduler_configuration_invalid");
  }
  if (target.protocol !== "https:" || target.username || target.password || target.search || target.hash) {
    throw new Error("scheduler_configuration_invalid");
  }

  let response;
  try {
    response = await fetchImpl(target, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      body: "{}",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new Error("scheduler_api_unavailable");
  }
  if (!response.ok) throw new Error("scheduler_api_unavailable");
  return response.json();
}

export async function drainSchedulerQueue(env, fetchImpl = fetch) {
  const outcomes = [];
  for (let index = 0; index < MAX_TICKS_PER_CRON; index += 1) {
    const outcome = await sendSchedulerTick(env, fetchImpl);
    outcomes.push(outcome);
    if (outcome.processed !== true) break;
  }
  return { ticks: outcomes.length, processed: outcomes.filter((outcome) => outcome.processed === true).length };
}

export default {
  scheduled(_controller, env, context) {
    context.waitUntil(drainSchedulerQueue(env).catch((error) => {
      console.error(JSON.stringify({ event: "scheduler_tick_failed", category: error.message }));
    }));
  },
};
