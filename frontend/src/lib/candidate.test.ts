import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("candidate page exposes profile, evidence, tri-state eligibility and distinct alignment", async () => {
  const [page, editor] = await Promise.all([
    readFile(new URL("../pages/Candidate.tsx", import.meta.url), "utf8"),
    readFile(new URL("../components/ProfileRecordsEditor.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(editor, /Evidence portfolio/);
  assert.match(page, /Eligibility breakdown/);
  assert.match(page, /Competitiveness alignment/);
  assert.match(page, /not an admission or hiring probability/);
  assert.match(page, /Save profile version/);
  assert.match(page, /focus:border-violet-500 focus:ring-2 focus:ring-violet-100/);
  assert.match(page, /bg-violet-700/);
  assert.doesNotMatch(page, /focus:border-\[#376B59\]|focus:ring-\[#D4E7DE\]/);
});

test("candidate page and APIs keep the experience responsive and authenticated", async () => {
  const [page, api, app] = await Promise.all([
    readFile(new URL("../pages/Candidate.tsx", import.meta.url), "utf8"),
    readFile(new URL("./api.ts", import.meta.url), "utf8"),
    readFile(new URL("../App.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(page, /sm:grid-cols-2/);
  assert.match(page, /pb-28 sm:px-6 md:py-8 md:pb-10/);
  assert.match(api, /credentials: "same-origin"/);
  assert.match(api, /getCandidateProfile/);
  assert.match(api, /assessOpportunity/);
  assert.match(app, /path="\/candidate"/);
});

test("candidate profile edits records with readable fields instead of raw JSON", async () => {
  const page = await readFile(new URL("../pages/Candidate.tsx", import.meta.url), "utf8");
  const editor = await readFile(new URL("../components/ProfileRecordsEditor.tsx", import.meta.url), "utf8").catch(() => "");
  assert.match(page, /ProfileRecordsEditor/);
  assert.match(editor, /const templates:/);
  assert.match(editor, /Add \{labels\[field\]/);
  assert.match(editor, /Remove/);
  assert.doesNotMatch(page, /JSON array of records|JSON\.parse\(listDrafts/);
});
