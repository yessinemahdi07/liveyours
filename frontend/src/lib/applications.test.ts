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
  for (const lifecycleStatus of ["ready_to_apply", "under_review", "interview", "assessment", "offer", "withdrawn", "expired", "archived"]) {
    assert.match(page, new RegExp(lifecycleStatus));
  }
  assert.match(page, /Create draft scaffold/);
  assert.match(page, /Save as new version/);
  assert.match(page, /Restore as new version/);
  assert.match(page, /Approve saved version/);
  assert.match(page, /verified/);
  assert.match(page, /Download \.txt/);
  assert.match(page, /Download \.docx/);
  assert.match(page, /Download \.pdf/);
  assert.match(page, /current\.id/);
  assert.match(page, /draft !== current\.content/);
  const api = await readFile(new URL("./api.ts", import.meta.url), "utf8");
  assert.match(api, /downloadApplicationDocument/);
  assert.match(api, /format: "docx" \| "pdf"/);
  assert.match(api, /export\.\$\{format\}/);
  assert.match(page, /violet-/);
  assert.match(app, /path="\/applications"/);
  assert.match(layout, /Applications/);
});

test("application submission is only tracked as a user-entered state, never sent externally", async () => {
  const page = await readFile(new URL("src/pages/Applications.tsx", root), "utf8");
  const api = await readFile(new URL("./api.ts", import.meta.url), "utf8");
  assert.match(page, /Mark as submitted/);
  assert.match(page, /\["saved", "interested", "preparing", "ready_to_apply"\]\.includes\(item\.status\)/);
  assert.doesNotMatch(api, /submitApplication|fetch\(.*application_url/);
});
