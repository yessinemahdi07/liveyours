import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import type { OpportunityExtractedData } from "./contracts.ts";
import { OPPORTUNITY_CATEGORIES, candidateTitleForReview, candidateStatusLabel, normalizeOpportunityExtractedData, safeExternalOpportunityUrl } from "./opportunities.ts";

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

test("website buttons accept only credential-free HTTP or HTTPS links", () => {
  assert.equal(safeExternalOpportunityUrl("https://jobs.example.org/apply"), "https://jobs.example.org/apply");
  assert.equal(safeExternalOpportunityUrl("http://jobs.example.org/role"), "http://jobs.example.org/role");
  assert.equal(safeExternalOpportunityUrl("javascript:alert(1)"), null);
  assert.equal(safeExternalOpportunityUrl("https://user:pass@example.org/"), null);
  assert.equal(safeExternalOpportunityUrl(null), null);
});

test("legacy sparse extraction payloads normalize missing arrays for safe listing rendering", () => {
  const sparse = normalizeOpportunityExtractedData({ schema_version: "1.0" } as OpportunityExtractedData);
  assert.deepEqual(sparse.requirements, []);
  assert.deepEqual(sparse.language_requirements, []);
  assert.deepEqual(sparse.missing_fields, []);
  assert.deepEqual(sparse.deadlines, []);

  const partialDeadline = normalizeOpportunityExtractedData({
    schema_version: "1.0",
    deadlines: [{ original_text: "Apply by 6 January" }],
  } as unknown as OpportunityExtractedData);
  assert.equal(partialDeadline.deadlines[0]?.deadline_type, "other");
  assert.equal(partialDeadline.deadlines[0]?.verification_status, "unverified");
});

test("opportunities page and API keep paste intake accessible and non-fetching", async () => {
  const page = await readFile(new URL("src/pages/Opportunities.tsx", frontendRoot), "utf8");
  const api = await readFile(new URL("./api.ts", import.meta.url), "utf8");
  assert.match(page, /aria-label="Paste opportunity announcements"/);
  assert.match(page, /aria-live="polite"/);
  assert.match(page, /role="alert"/);
  assert.match(page, /getOpportunityCategories/);
  assert.match(page, /createOpportunityIngestionBatch/);
  assert.match(page, /Extract listing details/);
  assert.match(api, /processOpportunityItem/);
  assert.match(page, /Show original pasted excerpt/);
  assert.match(page, /Edit details/);
  assert.match(page, /Add to opportunities/);
  assert.match(page, /Open opportunity website/);
  assert.match(api, /merge-duplicate/);
  assert.match(api, /promoteOpportunityItem/);
  assert.match(api, /Idempotency-Key/);
  assert.doesNotMatch(page, /<a\b[^>]*href=\{url\}/i);
});

test("saved intake candidates appear as listings with details, source links, and review actions without batch selection", async () => {
  const page = await readFile(new URL("src/pages/Opportunities.tsx", frontendRoot), "utf8");
  assert.match(page, /Opportunity listings/);
  assert.match(page, /savedCandidates/);
  assert.match(page, /candidate_description/);
  assert.match(page, /opportunity_type/);
  assert.match(page, /data\.city/);
  assert.match(page, /Location not confirmed/);
  assert.match(page, /label="Eligibility"/);
  assert.match(page, /Open opportunity website/);
  assert.match(page, /safeExternalOpportunityUrl/);
  assert.match(page, /\["promoted", "rejected", "duplicate"\]/);
  assert.doesNotMatch(page, /Saved batch|Choose a batch|review-heading/);
  assert.match(page, /api\.approveOpportunityItem/);
  assert.match(page, /api\.promoteOpportunityItem/);
  assert.match(page, /safeExternalOpportunityUrl\(opportunity\.application_url\)/);
  assert.match(page, /target="_blank" rel="noopener noreferrer"/);
});

test("shared app shell keeps LiveYours violet-blue styling with reduced-motion support", async () => {
  const layout = await readFile(new URL("src/components/layout/Layout.tsx", frontendRoot), "utf8");
  const styles = await readFile(new URL("src/index.css", frontendRoot), "utf8");
  assert.match(layout, /ly-app-shell/);
  assert.match(layout, /ly-nav-link-active/);
  assert.match(styles, /--ly-violet:/);
  assert.match(styles, /--ly-blue:/);
  assert.match(styles, /--ly-brand-gradient:/);
  assert.match(styles, /prefers-reduced-motion: reduce/);
});

test("source registry has a separate route and keeps manual links un-fetched", async () => {
  const page = await readFile(new URL("src/pages/Opportunities.tsx", frontendRoot), "utf8");
  const sources = await readFile(new URL("src/pages/Sources.tsx", frontendRoot), "utf8");
  const app = await readFile(new URL("src/App.tsx", frontendRoot), "utf8");
  const api = await readFile(new URL("./api.ts", import.meta.url), "utf8");
  assert.match(sources, /Registered sources/);
  assert.match(sources, /Public RSS feed/);
  assert.match(sources, /Public Atom feed/);
  assert.match(sources, /Manual link or pasted source/);
  assert.match(sources, /Paste content/);
  assert.match(sources, /Check feed/);
  assert.match(sources, /Scheduled refresh/);
  assert.match(sources, /Every 6 hours/);
  assert.match(sources, /refresh_interval_minutes/);
  assert.match(sources, /source registry/);
  assert.match(sources, /History/);
  assert.match(sources, /text-violet-700/);
  assert.match(sources, /border-\[#EAE5F2\]/);
  assert.match(sources, /getOpportunitySourceRuns/);
  assert.match(page, /to="\/sources"/);
  assert.match(sources, /new URLSearchParams\(\{ source_url: source\.source_url \}\)/);
  assert.match(app, /path="\/sources"/);
  assert.doesNotMatch(page, /getOpportunitySources/);
  assert.match(page, /new URLSearchParams\(window\.location\.search\)\.get\("source_url"\)/);
  assert.match(page, /Assess readiness/);
  const candidate = await readFile(new URL("src/pages/Candidate.tsx", frontendRoot), "utf8");
  assert.match(candidate, /opportunity_id/);
  assert.match(page, /candidate\?opportunity_id=/);
  assert.match(api, /opportunity-sources/);
  assert.match(api, /ingestOpportunitySource/);
  assert.doesNotMatch(page, /fetch\(/);
  assert.doesNotMatch(page, /scrape/i);
});

test("curated worldwide sources sync idempotently when the Sources page is opened", async () => {
  const page = await readFile(new URL("src/pages/Sources.tsx", frontendRoot), "utf8");
  const api = await readFile(new URL("src/lib/api.ts", frontendRoot), "utf8");
  assert.match(page, /findUnregisteredOpportunitySources\(GLOBAL_OPPORTUNITY_SOURCES, result\.sources\)/);
  assert.match(page, /chunkCuratedOpportunitySources\(missing\.map\(toRegistryPayload\)\)/);
  assert.match(page, /Manual links remain references and are never fetched/);
  assert.match(api, /"\/api\/opportunity-sources\/import-curated"/);
});

test("worldwide explorer stays on Opportunities while source management is separate", async () => {
  const page = await readFile(new URL("src/pages/Opportunities.tsx", frontendRoot), "utf8");
  const explorer = await readFile(new URL("src/components/GlobalOpportunityExplorer.tsx", frontendRoot), "utf8");
  assert.match(page, /<GlobalOpportunityExplorer opportunities=\{opportunities\}/);
  assert.doesNotMatch(page, /toRegistryPayload|createOpportunitySource/);
  assert.doesNotMatch(explorer, /GLOBAL_OPPORTUNITY_SOURCES|Curated source directory/);
  assert.match(explorer, /world-atlas\/countries-110m\.json/);
  assert.match(explorer, /<ZoomableGroup/);
  assert.match(explorer, /Reviewed postings geocoded to a city/);
  assert.match(explorer, /Not pinned · city not confirmed/);
  assert.match(explorer, /buildCityPoints\(kindFilteredOpportunities\)/);
  assert.doesNotMatch(explorer, /destinationCountries/);
  assert.doesNotMatch(explorer, /GLOBAL_OPPORTUNITY_SOURCES|Curated source directory/);
  assert.doesNotMatch(explorer, /fetch\(/);
});

test("world map exposes opportunity-kind checkboxes and filters pins by selected kinds", async () => {
  const explorer = await readFile(new URL("src/components/GlobalOpportunityExplorer.tsx", frontendRoot), "utf8");
  assert.match(explorer, /Choose opportunity types/);
  assert.match(explorer, /type="checkbox"/);
  assert.match(explorer, /selectedKinds/);
  assert.match(explorer, /buildCityPoints\(kindFilteredOpportunities\)/);
});

test("source registry has quick search and type filters for its long list", async () => {
  const page = await readFile(new URL("src/pages/Sources.tsx", frontendRoot), "utf8");
  assert.match(page, /aria-label="Search registered sources"/);
  assert.match(page, /All sources/);
  assert.match(page, /Feeds/);
  assert.match(page, /Manual links/);
  assert.match(page, /filteredSources/);
});
