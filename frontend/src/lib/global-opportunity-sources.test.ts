import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CYBERSECURITY_SPECIALTIES,
  GLOBAL_OPPORTUNITY_SOURCES,
  filterOpportunitySources,
  filterOpportunitiesBySpecialty,
  chunkCuratedOpportunitySources,
  findUnregisteredOpportunitySources,
  getOpportunitySourceCycle,
  normalizeCountryName,
  toRegistryPayload,
} from "./global-opportunity-sources.ts";

test("global source directory covers career, academic, and government programmes", () => {
  assert.ok(GLOBAL_OPPORTUNITY_SOURCES.some((source) => source.id === "euraxess"));
  assert.ok(GLOBAL_OPPORTUNITY_SOURCES.some((source) => source.id === "eiffel-2027"));
  assert.ok(GLOBAL_OPPORTUNITY_SOURCES.some((source) => source.id === "mext-2027"));
  assert.ok(GLOBAL_OPPORTUNITY_SOURCES.some((source) => source.id === "daad-kospie"));
  assert.ok(GLOBAL_OPPORTUNITY_SOURCES.every((source) => source.url.startsWith("https://")));
  assert.equal(new Set(GLOBAL_OPPORTUNITY_SOURCES.map((source) => source.id)).size, GLOBAL_OPPORTUNITY_SOURCES.length);
});

test("expanded worldwide directory includes verified early-career, scholarship, and cybersecurity sources", () => {
  const ids = new Set(GLOBAL_OPPORTUNITY_SOURCES.map((source) => source.id));
  for (const id of [
    "cyberjobs-cc", "cyberjobs-cloud-security-rss", "cyberjobs-threat-intelligence-rss",
    "remote-first-jobs-cybersecurity", "weworkremotely-devops",
    "cern-summer-students", "google-summer-of-code", "undp-careers", "iaea-internships",
    "stipendium-hungaricum-tunisia", "isdb-scholarships", "romania-mfa-scholarships",
    "gks-graduate-scholarship", "ares-belgium-scholarships", "palo-alto-early-careers",
    "crowdstrike-emerging-talent", "cloudflare-early-talent", "fortinet-early-talent",
    "snyk-careers", "check-point-careers", "orange-cyberdefense-careers",
    "undp-internships", "unicef-careers", "icrc-careers", "deloitte-cyber-careers",
    "accenture-cyber-careers", "pwc-cyber-careers", "kpmg-cyber-careers",
  ]) assert.ok(ids.has(id), `missing curated source ${id}`);

  for (const id of ["cyberjobs-cc", "remote-first-jobs-cybersecurity", "weworkremotely-devops"]) {
    const source = GLOBAL_OPPORTUNITY_SOURCES.find((item) => item.id === id);
    assert.ok(source);
    assert.equal(source.feedUrl, undefined, `${id} must remain a manual reference until its feed fits the safe fetch limits`);
    assert.equal(toRegistryPayload(source).source_type, "manual");
  }
  assert.equal(toRegistryPayload(GLOBAL_OPPORTUNITY_SOURCES.find((item) => item.id === "cyberjobs-cloud-security-rss")!).source_type, "rss");
  assert.equal(toRegistryPayload(GLOBAL_OPPORTUNITY_SOURCES.find((item) => item.id === "cyberjobs-threat-intelligence-rss")!).source_type, "rss");

  assert.ok(GLOBAL_OPPORTUNITY_SOURCES.some((source) => source.id === "erasmus-mundus"));
  assert.ok(GLOBAL_OPPORTUNITY_SOURCES.some((source) => source.id === "australia-awards-tunisia"));
  for (const id of [
    "mbzuai-msc-computer-science-2027", "squ-postgraduate-2027-28", "squ-cs-postgraduate-2027-28",
    "squ-postgraduate-scholarships", "gcet-msc-cybersecurity", "oman-ministry-universities-guide",
  ]) assert.ok(ids.has(id), `missing Oman or MBZUAI source ${id}`);
  const mbzuai = GLOBAL_OPPORTUNITY_SOURCES.find((source) => source.id === "mbzuai-msc-computer-science-2027");
  const squ = GLOBAL_OPPORTUNITY_SOURCES.find((source) => source.id === "squ-postgraduate-2027-28");
  assert.ok(mbzuai && squ);
  assert.equal(mbzuai.deadline, "2026-12-15");
  assert.equal(squ.deadline, "2027-01-14");
  assert.equal(getOpportunitySourceCycle(mbzuai, new Date("2026-12-03T00:00:00Z")).status, "open");
  assert.equal(getOpportunitySourceCycle(squ, new Date("2026-12-03T00:00:00Z")).status, "open");
  assert.ok(GLOBAL_OPPORTUNITY_SOURCES.every((source) => source.url.startsWith("https://")));
});

test("graduate and early-career directory includes major technology, automotive, and bank employers", () => {
  const ids = new Set(GLOBAL_OPPORTUNITY_SOURCES.map((source) => source.id));
  for (const id of [
    "bmw-acceleration-graduates", "bmw-fastlane-cyber-masters", "mercedes-inspire-graduates",
    "siemens-trainee-it-germany", "airbus-global-graduate", "thales-young-techies-portugal",
    "bosch-graduate-pathways", "cisco-entry-level", "deutsche-bank-tech-graduate-bucharest",
    "ing-tech-international-talent", "bank-of-america-cyber-analyst-program", "hsbc-students-graduates",
    "jpmorgan-students-graduates", "hsbc-2027-xian-engineering-graduate",
  ]) assert.ok(ids.has(id), `missing major-employer early-career source ${id}`);

  const bmw = GLOBAL_OPPORTUNITY_SOURCES.find((source) => source.id === "bmw-acceleration-graduates");
  const mercedes = GLOBAL_OPPORTUNITY_SOURCES.find((source) => source.id === "mercedes-inspire-graduates");
  const siemens = GLOBAL_OPPORTUNITY_SOURCES.find((source) => source.id === "siemens-trainee-it-germany");
  const banks = GLOBAL_OPPORTUNITY_SOURCES.filter((source) => source.id.includes("bank-") || source.id.includes("jpmorgan") || source.id.includes("hsbc") || source.id.includes("ing-tech"));
  assert.ok(bmw?.eligibilityNote.includes("German"), "BMW language/location constraints should be visible");
  assert.ok(mercedes?.eligibilityNote.includes("Master"), "Mercedes graduate qualification should be visible");
  assert.ok(siemens?.eligibilityNote.includes("international"), "Siemens international applicant guidance should be visible");
  const hsbcRole = GLOBAL_OPPORTUNITY_SOURCES.find((source) => source.id === "hsbc-2027-xian-engineering-graduate");
  assert.ok(hsbcRole);
  assert.equal(hsbcRole.deadline, "2026-12-31");
  assert.match(hsbcRole.eligibilityNote, /without HSBC visa sponsorship/);
  assert.ok(banks.length >= 5, "include several real bank early-career portals");
  assert.ok([
    "bmw-acceleration-graduates", "bmw-fastlane-cyber-masters", "mercedes-inspire-graduates",
    "siemens-trainee-it-germany", "airbus-global-graduate", "thales-young-techies-portugal",
    "bosch-graduate-pathways", "cisco-entry-level", "deutsche-bank-tech-graduate-bucharest",
    "ing-tech-international-talent", "bank-of-america-cyber-analyst-program", "hsbc-students-graduates",
    "jpmorgan-students-graduates", "citi-technology-analyst-graduates", "barclays-technology-graduates",
    "goldman-sachs-early-careers-engineering",
  ].every((id) => {
    const source = GLOBAL_OPPORTUNITY_SOURCES.find((item) => item.id === id);
    return source && !source.feedUrl;
  }), "employer career portals are references, not assumed feeds");
});

test("curated source batches stay within the API limit and cover each source once", () => {
  const sources = Array.from({ length: 117 }, (_, index) => ({ id: index }));
  const batches = chunkCuratedOpportunitySources(sources, 50);
  assert.deepEqual(batches.map((batch) => batch.length), [50, 50, 17]);
  assert.deepEqual(batches.flat(), sources);
});

test("specialty directory spans defensive, offensive, governance, and emerging areas", () => {
  const ids = new Set<string>(CYBERSECURITY_SPECIALTIES.map((specialty) => specialty.id));
  for (const id of ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "threat-intel", "ot-ics", "ai-security", "research"]) {
    assert.ok(ids.has(id), `missing specialty ${id}`);
  }
});

test("source filtering matches specialty, category, and free-text query", () => {
  assert.ok(filterOpportunitySources(GLOBAL_OPPORTUNITY_SOURCES, { category: "government", specialty: "all", query: "Japan" })
    .some((source) => source.id === "mext-2027"));
  assert.ok(filterOpportunitySources(GLOBAL_OPPORTUNITY_SOURCES, { category: "all", specialty: "dfir", query: "" })
    .some((source) => source.id === "interpol-careers"));
});

test("opportunity specialty filter preserves all by default and uses explicit terms when selected", () => {
  const records = [
    { id: 1, title: "Security Operations Analyst", description: null, field: null, requirements: null },
    { id: 2, title: "Digital Forensics PhD", description: "Incident response research", field: "forensic analysis", requirements: null },
  ];
  assert.equal(filterOpportunitiesBySpecialty(records, "all").length, 2);
  assert.deepEqual(filterOpportunitiesBySpecialty(records, "dfir").map((record) => record.id), [2]);
});

test("country name normalization handles common country aliases and unknown worldwide values", () => {
  assert.equal(normalizeCountryName("U.S.A."), "united states");
  assert.equal(normalizeCountryName("Türkiye"), "turkey");
  assert.equal(normalizeCountryName("Worldwide / Remote"), null);
});

test("source directory saves ordinary links as references and only labels the known RSS endpoint as a feed", () => {
  const jobFeed = GLOBAL_OPPORTUNITY_SOURCES.find((source) => source.id === "cybersecurity-jobs-rss");
  const scholarship = GLOBAL_OPPORTUNITY_SOURCES.find((source) => source.id === "mext-2027");
  assert.ok(jobFeed && scholarship);
  assert.equal(toRegistryPayload(jobFeed).source_type, "rss");
  assert.equal(toRegistryPayload(jobFeed).source_url, "https://cybersecurityjobs.tech/feed.xml");
  assert.equal(toRegistryPayload(scholarship).source_type, "manual");
  assert.equal(toRegistryPayload(scholarship).source_url, scholarship.url);
});

test("auto-import selects only missing URLs and normalizes trailing slashes", () => {
  const existing = GLOBAL_OPPORTUNITY_SOURCES.find((source) => source.id === "cybersecurity-jobs-rss");
  assert.ok(existing);
  const missing = findUnregisteredOpportunitySources(GLOBAL_OPPORTUNITY_SOURCES, [
    { source_url: "https://cybersecurityjobs.tech/feed.xml/" },
  ]);
  assert.equal(new Set(missing.map((source) => source.feedUrl ?? source.url)).size, missing.length);
  assert.ok(missing.length < GLOBAL_OPPORTUNITY_SOURCES.length);
  assert.equal(missing.some((source) => source.id === existing.id), false);
});

test("time-limited programme labels switch to closed after their verified deadline", () => {
  const cybersure = GLOBAL_OPPORTUNITY_SOURCES.find((source) => source.id === "cybersure-2027");
  assert.ok(cybersure);
  assert.equal(getOpportunitySourceCycle(cybersure, new Date("2027-01-04T12:00:00Z")).status, "open");
  assert.equal(getOpportunitySourceCycle(cybersure, new Date("2027-01-05T00:00:00Z")).status, "closed");
  assert.equal(getOpportunitySourceCycle(cybersure, new Date("2027-01-05T00:00:00Z")).label, "2027 call closed · watch next intake");
});
