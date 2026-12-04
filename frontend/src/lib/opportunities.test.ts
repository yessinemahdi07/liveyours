import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { OPPORTUNITY_CATEGORIES, candidateTitleForReview, candidateStatusLabel } from "./opportunities.ts";

const frontendRoot = new URL("../../", import.meta.url);

test("opportunity categories expose the eight stable section keys and labels", () => {
  assert.deepEqual(OPPORTUNITY_CATEGORIES, [
    { id: "internships", label: "Internships" },
    { id: "fellowships", label: "Fellowships" },
    { id: "phd", label: "PhD" },
    { id: "masters", label: "Master's" },
    { id: "work", label: "Work" },
    { id: "cdi", label: "CDI" },
    { id: "free_online_courses", label: "Free online courses" },
    { id: "scholarships", label: "Scholarships" },
  ]);
});

test("unknown candidate fields remain clearly marked for human review", () => {
  assert.equal(candidateTitleForReview(null), "Untitled opportunity — review needed");
  assert.equal(candidateStatusLabel("needs_review"), "Pending review");
  assert.equal(candidateStatusLabel("failed"), "Processing failed · try again");
});

test("review statuses clearly distinguish approval, rejection, duplicate merge, and promotion", () => {
  assert.equal(candidateStatusLabel("processed"), "Processed · review needed");
  assert.equal(candidateStatusLabel("approved"), "Approved · ready to promote");
  assert.equal(candidateStatusLabel("rejected"), "Rejected");
  assert.equal(candidateStatusLabel("duplicate"), "Merged duplicate");
  assert.equal(candidateStatusLabel("promoted"), "Added to opportunities");
});

test("opportunities page and API keep paste intake accessible and non-fetching", async () => {
  const page = await readFile(new URL("src/pages/Opportunities.tsx", frontendRoot), "utf8");
  const api = await readFile(new URL("./api.ts", import.meta.url), "utf8");
  assert.match(page, /aria-label="Paste opportunity announcements"/);
  assert.match(page, /aria-live="polite"/);
  assert.match(page, /role="alert"/);
  assert.match(page, /getOpportunityCategories/);
  assert.match(page, /createOpportunityIngestionBatch/);
  assert.match(page, /index < 10 && hasMore/);
  assert.match(page, /result\.has_more && result\.processed_count > 0/);
  assert.match(page, /Process candidates/);
  assert.match(page, /Show original pasted excerpt/);
  assert.match(page, /Edit details/);
  assert.match(page, /Add to opportunities/);
  assert.match(api, /merge-duplicate/);
  assert.match(api, /promoteOpportunityItem/);
  assert.match(api, /Idempotency-Key/);
  assert.doesNotMatch(page, /<a\b[^>]*href=\{url\}/i);
});

test("source registry lives inside the established Opportunities page and keeps manual links un-fetched", async () => {
  const page = await readFile(new URL("src/pages/Opportunities.tsx", frontendRoot), "utf8");
  const api = await readFile(new URL("./api.ts", import.meta.url), "utf8");
  assert.match(page, /Source registry/);
  assert.match(page, /Public RSS feed/);
  assert.match(page, /Public Atom feed/);
  assert.match(page, /Manual link or pasted source/);
  assert.match(page, /Paste content/);
  assert.match(page, /Check feed/);
  assert.match(page, /Scheduled refresh/);
  assert.match(page, /Every 6 hours/);
  assert.match(page, /refresh_interval_minutes/);
  assert.match(page, /Cloudflare Worker to be deployed/);
  assert.match(page, /History/);
  assert.match(page, /text-violet-700/);
  assert.match(page, /border-\[#EAE5F2\]/);
  assert.match(page, /getOpportunitySourceRuns/);
  assert.match(page, /Assess readiness/);
  const candidate = await readFile(new URL("src/pages/Candidate.tsx", frontendRoot), "utf8");
  assert.match(candidate, /opportunity_id/);
  assert.match(page, /candidate\?opportunity_id=/);
  assert.match(api, /opportunity-sources/);
  assert.match(api, /ingestOpportunitySource/);
  assert.doesNotMatch(page, /fetch\(/);
  assert.doesNotMatch(page, /scrape/i);
});

test("curated worldwide sources sync idempotently into the authenticated registry on first visit", async () => {
  const page = await readFile(new URL("src/pages/Opportunities.tsx", frontendRoot), "utf8");
  const api = await readFile(new URL("src/lib/api.ts", frontendRoot), "utf8");
  assert.match(page, /findUnregisteredOpportunitySources\(GLOBAL_OPPORTUNITY_SOURCES, sourceResult\.sources\)/);
  assert.match(page, /chunkCuratedOpportunitySources\(missingSources\.map\(toRegistryPayload\)\)/);
  assert.match(page, /Manual links are references and are never fetched/);
  assert.match(api, /"\/api\/opportunity-sources\/import-curated"/);
});

test("worldwide explorer is integrated with canonical opportunities and the source registry", async () => {
  const page = await readFile(new URL("src/pages/Opportunities.tsx", frontendRoot), "utf8");
  const explorer = await readFile(new URL("src/components/GlobalOpportunityExplorer.tsx", frontendRoot), "utf8");
  assert.match(page, /<GlobalOpportunityExplorer opportunities=\{opportunities\} registeredSources=\{sources\}/);
  assert.match(page, /api\.createOpportunitySource\(toRegistryPayload\(resource\)\)/);
  assert.match(explorer, /world-atlas\/countries-110m\.json/);
  assert.match(explorer, /<ZoomableGroup/);
  assert.match(explorer, /Reviewed postings geocoded to a city/);
  assert.match(explorer, /Reference links are listed below and never create map pins/);
  assert.match(explorer, /Not pinned · city not confirmed/);
  assert.match(explorer, /buildCityPoints\(filteredOpportunities\)/);
  assert.doesNotMatch(explorer, /destinationCountries/);
  assert.match(explorer, /Save reference/);
  assert.doesNotMatch(explorer, /fetch\(/);
});
