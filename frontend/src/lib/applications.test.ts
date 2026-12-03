import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const root = new URL("../../", import.meta.url);

test("application workspace links canonical opportunities to tracked statuses and deadlines", async () => {
  const page = await readFile(new URL("src/pages/Applications.tsx", root), "utf8");
  const app = await readFile(new URL("src/App.tsx", root), "utf8");
  const layout = await readFile(new URL("src/components/layout/Layout.tsx", root), "utf8");
  assert.match(page, /api\.getApplications/);
  assert.match(page, /api\.getOpportunities/);
  assert.match(page, /api\.createApplication/);
  assert.match(page, /api\.updateApplication/);
  assert.match(page, /api\.addApplicationEvent/);
  assert.match(page, /application_deadline/);
  assert.match(page, /required_documents/);
  assert.match(page, /violet-/);
  assert.match(app, /path="\/applications"/);
  assert.match(layout, /Applications/);
});

test("application submission is only tracked as a user-entered state, never sent externally", async () => {
  const page = await readFile(new URL("src/pages/Applications.tsx", root), "utf8");
  const api = await readFile(new URL("./api.ts", import.meta.url), "utf8");
  assert.match(page, /Mark as submitted/);
  assert.doesNotMatch(api, /submitApplication|fetch\(.*application_url/);
});
