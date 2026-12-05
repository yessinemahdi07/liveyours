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
import { buildCityPoints } from "./opportunity-map.ts";

test("global source directory covers career, academic, and government programmes", () => {
  assert.ok(GLOBAL_OPPORTUNITY_SOURCES.some((source) => source.id === "euraxess"));
  assert.ok(GLOBAL_OPPORTUNITY_SOURCES.some((source) => source.id === "eiffel-2027"));
  assert.ok(GLOBAL_OPPORTUNITY_SOURCES.some((source) => source.id === "mext-2027"));
  assert.ok(GLOBAL_OPPORTUNITY_SOURCES.some((source) => source.id === "daad-kospie"));
  assert.ok(GLOBAL_OPPORTUNITY_SOURCES.every((source) => source.url.startsWith("https://")));
  assert.equal(new Set(GLOBAL_OPPORTUNITY_SOURCES.map((source) => source.id)).size, GLOBAL_OPPORTUNITY_SOURCES.length);
});

test("official scholarship directory includes NPU and Türkiye government routes", () => {
  const npu = GLOBAL_OPPORTUNITY_SOURCES.find((source) => source.id === "npu-president-scholarship");
  const turkiye = GLOBAL_OPPORTUNITY_SOURCES.find((source) => source.id === "turkiye-scholarships");
  assert.ok(npu && turkiye);
  assert.equal(npu.feedUrl, undefined);
  assert.ok(npu.url.includes("nwpu.edu.cn"));
  assert.equal(turkiye.feedUrl, undefined);
  assert.ok(turkiye.url.includes("turkiyeburslari.gov.tr"));
  assert.ok(turkiye.destinationCountries?.includes("Türkiye"));
});

test("South African scholarship references reflect Tunisian eligibility and closed calls", () => {
  const sources = new Map(GLOBAL_OPPORTUNITY_SOURCES.map((source) => [source.id, source]));
  const mandelaRhodes = sources.get("mandela-rhodes-2028");
  const nrf = sources.get("south-africa-nrf-postgraduate");
  const mastercard = sources.get("uct-mastercard-scholars");
  assert.ok(mandelaRhodes && nrf && mastercard);
  assert.equal(mandelaRhodes.deadline, "2027-04-14");
  assert.match(mandelaRhodes.eligibilityNote, /citizenship of an African country/i);
  assert.match(mandelaRhodes.eligibilityNote, /19.{0,2}29/i);
  assert.equal(nrf.deadline, "2026-09-04");
  assert.match(nrf.eligibilityNote, /As a Tunisian, you may apply/i);
  assert.match(nrf.eligibilityNote, /65%/);
  assert.equal(mastercard.deadline, "2026-10-31");
  assert.match(mastercard.eligibilityNote, /Tunisian citizenship meets the African-country nationality criterion/i);
  assert.match(mastercard.eligibilityNote, /coursework master/i);
  assert.ok([mandelaRhodes, nrf, mastercard].every((source) => !source.feedUrl));
});

test("funded leadership and new-graduate sources cover Canada and worldwide mobility with eligibility caveats", () => {
  const sources = new Map(GLOBAL_OPPORTUNITY_SOURCES.map((source) => [source.id, source]));
  const mccall = sources.get("mccall-macbain-2028");
  const schwarzman = sources.get("schwarzman-scholars-2028");
  const kaust = sources.get("kaust-vsrp-cybersecurity");
  const telus = sources.get("telus-graduate-tech-leadership");
  const bell = sources.get("bell-technology-graduates");
  const aalto = sources.get("aalto-secure-systems-msc-2027");
  const helsinki = sources.get("helsinki-computer-science-msc-2027");
  const haic = sources.get("haic-cybersecurity-scholarships");
  assert.ok(mccall && schwarzman && kaust && telus && bell && aalto && helsinki && haic);
  assert.deepEqual(mccall.destinationCountries, ["Canada"]);
  assert.match(mccall.description, /full scholarship/i);
  assert.match(mccall.eligibilityNote, /international applicants/i);
  assert.equal(mccall.feedUrl, undefined);
  assert.match(schwarzman.description, /fully funded/i);
  assert.match(schwarzman.cycleLabel, /April.*September 2027/i);
  assert.match(schwarzman.eligibilityNote, /finish their undergraduate degree by that date/i);
  assert.match(kaust.description, /fully funded/i);
  assert.match(kaust.eligibilityNote, /GPA/i);
  assert.match(telus.description, /rotations/i);
  assert.match(telus.description, /Cybersecurity/i);
  assert.match(telus.eligibilityNote, /work authorization/i);
  assert.match(bell.description, /graduate.*cybersecurity/i);
  assert.match(bell.eligibilityNote, /work authorization/i);
  assert.equal(bell.cycle, "check");
  assert.equal(aalto.deadline, "2027-01-05");
  assert.match(aalto.cycleLabel, /applications 7 December 2026/i);
  assert.match(aalto.eligibilityNote, /do not cover living costs/i);
  assert.equal(helsinki.deadline, "2027-01-19");
  assert.match(helsinki.cycleLabel, /applications 5–19 January 2027/i);
  assert.match(helsinki.eligibilityNote, /does not fund living expenses/i);
  assert.match(haic.eligibilityNote, /number and type of awards vary each year/i);
  assert.ok([mccall, schwarzman, kaust, telus, bell, aalto, helsinki, haic].every((source) => !source.feedUrl));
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

test("curated regional opportunities include verified Europe and Asia routes with fit caveats", () => {
  const sources = new Map(GLOBAL_OPPORTUNITY_SOURCES.map((source) => [source.id, source]));
  const expectedIds = [
    "austria-grants-at", "ait-cybersecurity-careers", "ista-funded-phd-2027",
    "france-travail-it-jobs", "france-excellence-eiffel-2027", "daad-tunisia-scholarship-germany",
    "make-it-in-germany-tech-jobs", "italy-invest-your-talent", "polimi-it-phd-scholarships",
    "switzerland-young-professionals-tunisia", "eth-zisc-information-security-phd", "swiss-jobs-cybersecurity",
    "luxembourg-university-cybersecurity-careers", "luxembourg-guillaume-dupaix-masters",
    "china-government-scholarship-tunisia", "singapore-astar-graduate-research", "malaysia-mtcp-scholarship",
    "malaysia-mis-scholarship", "philippines-public-jobs-cybersecurity", "philippines-ched-scholarships",
    "seoul-gks-university-list", "taiwan-moe-scholarship", "taiwanjobs-cybersecurity",
    "hong-kong-phd-fellowship-2027", "hong-kong-cybersecurity-careers",
    "oxford-clarendon-graduate-scholarships", "oxford-cyber-ai-research-careers",
    "oxford-research-vacancies", "uk-government-cybersecurity-jobs", "stanford-cs-funded-phd",
    "cybersure-2027", "australia-research-training-program", "ireland-goi-international-scholarship",
    "liu-cybersecurity-privacy-phd-2027", "kth-cryptographic-protocols-phd-2027",
    "uia-cybersecurity-management-phd-2027", "sweden-kth-vacancies", "sweden-linkoping-vacancies",
    "sweden-ericsson-early-career", "sweden-saab-student-graduate", "sweden-platsbanken-tech-jobs",
    "norway-ntnu-cybersecurity-careers", "norway-jobbnorge-vacancies", "norway-telenor-trainee",
    "norway-kongsberg-careers", "finland-workinfinland-jobs", "finland-nokia-students-graduates",
    "finland-aalto-doctoral-vacancies", "finland-helsinki-cyber-research", "denmark-workindenmark-jobs",
    "denmark-dtu-digital-security", "denmark-dtu-vacancies", "denmark-systematic-students-graduates",
  ];
  for (const id of expectedIds) assert.ok(sources.has(id), `missing regional source ${id}`);

  for (const id of expectedIds) {
    const source = sources.get(id)!;
    assert.equal(source.feedUrl, undefined, `${id} is a curated reference, not an assumed safe feed`);
    assert.ok(source.url.startsWith("https://"));
    assert.ok(source.destinationCountries?.length, `${id} must map to destination countries`);
  }

  assert.match(sources.get("switzerland-young-professionals-tunisia")!.eligibilityNote, /Tunisia|Tunisian/i);
  assert.match(sources.get("france-excellence-eiffel-2027")!.eligibilityNote, /tuition/i);
  assert.match(sources.get("italy-invest-your-talent")!.eligibilityNote, /partial|travel|degree/i);
  assert.match(sources.get("malaysia-mtcp-scholarship")!.eligibilityNote, /Tunisia|Tunisian/i);
  assert.match(sources.get("malaysia-mis-scholarship")!.eligibilityNote, /partial|Tunisia|Tunisian/i);
  assert.match(sources.get("hong-kong-phd-fellowship-2027")!.eligibilityNote, /1 Dec|closed|passed/i);
  assert.match(sources.get("taiwan-moe-scholarship")!.eligibilityNote, /partial|tuition|living/i);
  assert.ok(sources.get("ista-funded-phd-2027")!.deadline);
  assert.match(sources.get("stanford-cs-funded-phd")!.eligibilityNote, /Master's students/i);
  assert.match(sources.get("oxford-clarendon-graduate-scholarships")!.eligibilityNote, /nationalities/i);
  assert.match(sources.get("cybersure-2027")!.eligibilityNote, /non-EU|degree documents/i);
  assert.match(sources.get("cybersure-2027")!.cycleLabel, /4 January 2027/i);
  assert.match(sources.get("ireland-goi-international-scholarship")!.eligibilityNote, /partial/i);
  assert.equal(sources.get("liu-cybersecurity-privacy-phd-2027")!.deadline, "2027-01-06");
  assert.equal(sources.get("kth-cryptographic-protocols-phd-2027")!.deadline, "2027-01-29");
  assert.equal(sources.get("uia-cybersecurity-management-phd-2027")!.deadline, "2027-01-20");
  assert.match(sources.get("norway-telenor-trainee")!.eligibilityNote, /Schengen|Scandinavian/i);
  assert.match(sources.get("denmark-systematic-students-graduates")!.eligibilityNote, /7 years|EU|NATO/i);
  assert.match(sources.get("finland-aalto-doctoral-vacancies")!.eligibilityNote, /funding|funded/i);
  assert.match(sources.get("denmark-dtu-digital-security")!.eligibilityNote, /no.*vacanc|check.*vacanc/i);
});

test("Nordic early-career and Finnish cybersecurity pathways show current dates and funding limits", () => {
  const sources = new Map(GLOBAL_OPPORTUNITY_SOURCES.map((source) => [source.id, source]));
  const nordea = sources.get("nordea-graduate-programme-2027");
  const ericsson = sources.get("sweden-ericsson-early-career");
  const aalto = sources.get("aalto-secure-systems-msc-2027");
  const helsinki = sources.get("helsinki-computer-science-msc-2027");
  const haic = sources.get("haic-cybersecurity-scholarships");
  assert.ok(nordea && ericsson && aalto && helsinki && haic);
  assert.equal(nordea.deadline, "2027-02-14");
  assert.match(nordea.cycleLabel, /1–14 February 2027/i);
  assert.match(nordea.description, /paid full-time/i);
  assert.match(nordea.eligibilityNote, /Master's degree before joining/i);
  assert.match(nordea.eligibilityNote, /less than two years/i);
  assert.equal(getOpportunitySourceCycle(nordea, new Date("2027-02-10T00:00:00Z")).status, "annual");
  assert.match(ericsson.description, /18-month/i);
  assert.match(ericsson.eligibilityNote, /work permits/i);
  assert.match(ericsson.eligibilityNote, /August 2027/i);
  assert.equal(aalto.deadline, "2027-01-05");
  assert.equal(helsinki.deadline, "2027-01-19");
  assert.match(haic.eligibilityNote, /guaranteed full funding/i);
  assert.ok([nordea, ericsson, aalto, helsinki, haic].every((source) => !source.feedUrl));
});

test("MENA cybersecurity and employer sources separate international routes from national-only graduate programs", () => {
  const sources = new Map(GLOBAL_OPPORTUNITY_SOURCES.map((source) => [source.id, source]));
  const hbku = sources.get("hbku-cybersecurity-msc-2027");
  const aramco = sources.get("aramco-international-careers");
  const qatarEnergy = sources.get("qatarenergy-global-talent");
  const emirates = sources.get("emirates-group-it-careers");
  const g42 = sources.get("g42-global-careers");
  const ocp = sources.get("ocp-graduate-industrial-tech-careers");
  const orangeMea = sources.get("orange-mea-cyber-cloud-careers");
  const eAnd = sources.get("eand-technology-careers");
  const batelco = sources.get("batelco-technology-careers");
  assert.ok(hbku && aramco && qatarEnergy && emirates && g42 && ocp && orangeMea && eAnd && batelco);
  assert.deepEqual(hbku.destinationCountries, ["Qatar"]);
  assert.equal(hbku.deadline, "2027-02-01");
  assert.match(hbku.description, /cybersecurity/i);
  assert.match(hbku.eligibilityNote, /GPA 3\.0/i);
  assert.match(hbku.eligibilityNote, /IELTS 6\.5/i);
  assert.match(hbku.eligibilityNote, /not guaranteed/i);
  assert.match(aramco.eligibilityNote, /5 to 10 years/i);
  assert.match(aramco.eligibilityNote, /Saudi nationals/i);
  assert.match(qatarEnergy.description, /expatriate/i);
  assert.match(qatarEnergy.eligibilityNote, /experience/i);
  assert.match(emirates.eligibilityNote, /UAE Nationals/i);
  assert.match(g42.eligibilityNote, /no verified graduate programme/i);
  assert.match(ocp.description, /Industrial Tech & Digital/i);
  assert.match(ocp.eligibilityNote, /no current vacancies/i);
  assert.match(orangeMea.description, /Egypt.*Morocco.*Tunisia/i);
  assert.match(orangeMea.eligibilityNote, /posting-specific/i);
  assert.match(eAnd.description, /cybersecurity/i);
  assert.match(eAnd.eligibilityNote, /Emirati graduates/i);
  assert.match(batelco.eligibilityNote, /Bahraini nationality/i);
  assert.ok([hbku, aramco, qatarEnergy, emirates, g42, ocp, orangeMea, eAnd, batelco].every((source) => !source.feedUrl));
});

test("ML Scientist is listed only as a public manual reference, not its paid private feed", () => {
  const source = GLOBAL_OPPORTUNITY_SOURCES.find((item) => item.id === "mlscientist-public-phd-board");
  assert.ok(source);
  assert.equal(source.sourceCategory, "research");
  assert.deepEqual(source.opportunityCategories, ["phd", "fellowships", "work"]);
  assert.match(source.url, /mlscientist\.com\/category\/phd-positions/);
  assert.equal(source.feedUrl, undefined);
  assert.match(source.eligibilityNote, /paid access pass/i);
});

test("Nordic early-career hiring sources are public manual references with clear eligibility caveats", () => {
  const sources = new Map(GLOBAL_OPPORTUNITY_SOURCES.map((source) => [source.id, source]));
  const softwareOne = sources.get("softwareone-global-careers");
  const dnv = sources.get("dnv-cyber-careers");
  const dnvJunior = sources.get("dnv-junior-grc-stockholm-2026");
  const netsecurity = sources.get("netsecurity-nordic-careers");
  const accenture = sources.get("accenture-finland-cyber-internship-2027");
  assert.ok(softwareOne && dnv && dnvJunior && netsecurity && accenture);
  for (const source of [softwareOne, dnv, dnvJunior, netsecurity, accenture]) {
    assert.equal(source.feedUrl, undefined);
    assert.equal(toRegistryPayload(source).source_type, "manual");
    assert.ok(source.url.startsWith("https://"));
  }
  assert.deepEqual(softwareOne.destinationCountries, ["Denmark", "Finland", "Norway", "Sweden"]);
  assert.equal(dnvJunior.deadline, "2026-12-22");
  assert.match(dnvJunior.eligibilityNote, /Swedish/i);
  assert.match(netsecurity.description, /student|recent graduate/i);
  assert.equal(accenture.deadline, "2026-12-10");
  assert.match(accenture.eligibilityNote, /work permit.*permanent address/i);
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

test("map pins only opportunities with an explicit city and valid city coordinates", () => {
  const points = buildCityPoints([
    { id: 1, title: "Paris role", country: "France", official_source_url: "https://official.example/jobs/1", location_city: "Paris", location_latitude: 48.8566, location_longitude: 2.3522 },
    { id: 2, title: "Remote role", country: "France", official_source_url: "https://official.example/jobs/2", location_city: null, location_latitude: null, location_longitude: null },
    { id: 3, title: "Unverified city", country: "France", official_source_url: "https://official.example/jobs/3", location_city: "Lyon", location_latitude: null, location_longitude: null },
    { id: 4, title: "Invalid coordinates", country: "France", official_source_url: "https://official.example/jobs/4", location_city: "Lille", location_latitude: 200, location_longitude: 3 },
    { id: 5, title: "Untraceable post", country: "France", official_source_url: null, location_city: "Marseille", location_latitude: 43.2965, location_longitude: 5.3698 },
  ] as never);

  assert.equal(points.length, 1);
  assert.equal(points[0].city, "Paris");
  assert.equal(points[0].country, "France");
  assert.deepEqual(points[0].coordinates, [2.3522, 48.8566]);
  assert.deepEqual(points[0].opportunities.map((item) => item.id), [1]);
});
