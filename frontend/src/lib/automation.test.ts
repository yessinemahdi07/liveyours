import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const root = new URL("../../", import.meta.url);

test("notification center reads persistent reminders and marks them read", async () => {
  const page = await readFile(new URL("src/pages/Notifications.tsx", root), "utf8");
  const api = await readFile(new URL("./api.ts", import.meta.url), "utf8");
  assert.match(page, /api\.getNotifications/);
  assert.match(page, /api\.markNotificationRead/);
  assert.match(page, /api\.markAllNotificationsRead/);
  assert.match(page, /item\.target_path/);
  assert.match(page, /Deadline and follow-up reminders/);
  assert.match(page, /Send test message/);
  assert.match(page, /telegram_delivery_status/);
  assert.match(api, /\/api\/notifications/);
  assert.match(api, /sendTelegramTestNotification/);
});

test("automation page displays persisted job outcomes and supports dead-job recovery", async () => {
  const page = await readFile(new URL("src/pages/Automation.tsx", root), "utf8");
  const app = await readFile(new URL("src/App.tsx", root), "utf8");
  const layout = await readFile(new URL("src/components/layout/Layout.tsx", root), "utf8");
  assert.match(page, /api\.getBackgroundJobs/);
  assert.match(page, /api\.retryBackgroundJob/);
  assert.match(page, /Telegram reminder/);
  assert.match(page, /Supabase Cron checks the durable queue every minute/i);
  assert.match(page, /summary\.succeeded_last_24h/);
  assert.match(page, /summary\.queued/);
  assert.match(page, /Needs attention/);
  assert.match(app, /path="\/automation"/);
  assert.match(app, /path="\/notifications"/);
  assert.match(layout, /"Notifications", "Automation"/);
  assert.match(layout, /max-h-\[70dvh\]/);
  assert.match(layout, /overflow-y-auto/);
});
