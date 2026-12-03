import type { CanonicalOpportunity, RegisteredOpportunitySource } from "./contracts.ts";
import type { OpportunityCategoryId } from "./opportunities.ts";

export type OpportunitySourceGroup = "jobs" | "academic" | "government" | "cybersecurity";
export type OpportunitySourceCycle = "open" | "closed" | "annual" | "check";

export interface GlobalOpportunitySource {
  id: string;
  name: string;
  url: string;
  region: string;
  group: OpportunitySourceGroup;
  sourceCategory: RegisteredOpportunitySource["source_category"];
  opportunityCategories: OpportunityCategoryId[];
  specialties: string[];
  description: string;
  cycle: OpportunitySourceCycle;
  cycleLabel: string;
  deadline?: string;
  deadlinePassedLabel?: string;
  eligibilityNote: string;
  destinationCountries?: string[];
  feedUrl?: string;
}

export const CYBERSECURITY_SPECIALTIES = [
  { id: "all", label: "All cybersecurity" },
  { id: "soc-ir", label: "SOC, blue team & incident response", terms: ["soc", "security operations", "blue team", "incident response", "siem", "detection engineer"] },
  { id: "dfir", label: "Digital forensics & DFIR", terms: ["digital forensics", "forensic", "dfir", "incident response", "memory forensics"] },
  { id: "grc", label: "GRC, audit & risk", terms: ["grc", "governance", "risk", "compliance", "audit", "iso 27001", "security policy"] },
  { id: "vulnerability", label: "Vulnerability management & research", terms: ["vulnerability", "vuln", "penetration test", "pentest", "bug bounty", "red team", "offensive security"] },
  { id: "appsec", label: "Application security & DevSecOps", terms: ["appsec", "application security", "devsecops", "secure software", "product security", "software security"] },
  { id: "cloud", label: "Cloud security", terms: ["cloud security", "aws security", "azure security", "gcp security", "kubernetes security"] },
  { id: "iam", label: "Identity & access management", terms: ["iam", "identity security", "access management", "authentication", "zero trust"] },
  { id: "threat-intel", label: "Threat intelligence", terms: ["threat intelligence", "threat research", "osint", "threat hunting", "cti"] },
  { id: "malware", label: "Malware & reverse engineering", terms: ["malware", "reverse engineering", "binary analysis", "malware analysis"] },
  { id: "ot-ics", label: "OT, ICS & critical infrastructure", terms: ["ot security", "ics", "scada", "industrial control", "critical infrastructure"] },
  { id: "network", label: "Network & infrastructure security", terms: ["network security", "infrastructure security", "firewall", "network defense"] },
  { id: "ai-security", label: "AI security, privacy & cryptography", terms: ["ai security", "machine learning security", "privacy engineering", "cryptography", "post-quantum"] },
  { id: "security-engineering", label: "Security engineering & architecture", terms: ["security engineer", "security architecture", "security architect", "security platform"] },
  { id: "research", label: "Cybersecurity research & PhD", terms: ["cybersecurity research", "security research", "phd", "doctoral", "research fellow"] },
] as const;

export type CybersecuritySpecialtyId = typeof CYBERSECURITY_SPECIALTIES[number]["id"];

const JOBS: OpportunityCategoryId[] = ["work", "cdi", "internships"];
const CYBER = ["all"];

export const GLOBAL_OPPORTUNITY_SOURCES: GlobalOpportunitySource[] = [
  {
    id: "cybersecurity-jobs-rss", name: "Cybersecurity Jobs RSS", url: "https://cybersecurityjobs.tech/", feedUrl: "https://cybersecurityjobs.tech/feed.xml",
    region: "Worldwide", group: "cybersecurity", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: CYBER,
    description: "Cybersecurity vacancy feed. This is the only directory entry registered as RSS; other directory links are stored as manual references and are never fetched.",
    cycle: "check", cycleLabel: "Public vacancy feed", eligibilityNote: "Check each vacancy for location, work authorization and relocation support.",
  },
  {
    id: "euraxess", name: "EURAXESS Jobs", url: "https://euraxess.ec.europa.eu/jobs/search", region: "Europe and international", group: "academic", sourceCategory: "research", opportunityCategories: ["phd", "fellowships", "internships"], specialties: ["research", "all"],
    description: "Research vacancies and doctoral roles; MSCA Doctoral Network openings are also advertised here.", cycle: "check", cycleLabel: "Vacancies update frequently", eligibilityNote: "Requirements and mobility rules are vacancy-specific; MSCA Doctoral Network candidates can be any nationality.",
  },
  {
    id: "msca-doctoral-networks", name: "Marie Skłodowska-Curie Doctoral Networks", url: "https://marie-sklodowska-curie-actions.ec.europa.eu/actions/doctoral-networks", region: "Europe, with international recruitment", group: "academic", sourceCategory: "research", opportunityCategories: ["phd", "fellowships"], specialties: ["research", "all"],
    description: "Funded doctoral vacancies across research and industry. Search project vacancies through EURAXESS.", cycle: "annual", cycleLabel: "Project calls and vacancies vary", eligibilityNote: "Any nationality may apply; each recruitment must satisfy the MSCA mobility rule and vacancy criteria.",
  },
  {
    id: "eures", name: "EURES European Jobs Portal", url: "https://eures.europa.eu/index_en", region: "Europe", group: "jobs", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: CYBER,
    description: "Official European employment portal with cross-border vacancies and mobility information.", cycle: "check", cycleLabel: "Live vacancies", eligibilityNote: "A vacancy may require EU/EEA work rights or employer sponsorship; check its exact rules.",
  },
  {
    id: "la-bonne-alternance", name: "La bonne alternance", url: "https://labonnealternance.apprentissage.beta.gouv.fr/", region: "France", group: "government", sourceCategory: "job_board", opportunityCategories: ["internships", "work"], specialties: CYBER,
    description: "French public service for apprenticeship and work-study searches, including employer discovery.", cycle: "check", cycleLabel: "Live opportunities", eligibilityNote: "French apprenticeship status, work authorization and employer requirements apply. This reference is not a feed; API use requires a separate integration.", destinationCountries: ["France"],
  },
  {
    id: "linkedin-cyber-jobs", name: "LinkedIn Jobs — Cybersecurity search", url: "https://www.linkedin.com/jobs/search/?keywords=cybersecurity", region: "Worldwide", group: "jobs", sourceCategory: "linkedin", opportunityCategories: JOBS, specialties: CYBER,
    description: "Search international cybersecurity roles, internships, graduate jobs and work-study listings by location.", cycle: "check", cycleLabel: "Live listings · sign-in may be required", eligibilityNote: "Listings may be stale or restricted; verify the employer’s official page, visa support and application rules. LiveYours does not scrape LinkedIn.",
  },
  {
    id: "relocate-me", name: "Relocate.me — international tech roles", url: "https://relocate.me/", region: "International relocation", group: "jobs", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: CYBER,
    description: "Tech vacancies that advertise relocation support; search security and infrastructure roles by country.", cycle: "check", cycleLabel: "Live listings", eligibilityNote: "Relocation support is employer- and country-specific; confirm sponsorship and eligibility with the employer.",
  },
  {
    id: "un-careers", name: "United Nations Careers", url: "https://careers.un.org/", region: "Worldwide", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["grc", "security-engineering", "all"],
    description: "UN Secretariat vacancies, including information security, ICT, risk and digital roles when advertised.", cycle: "check", cycleLabel: "Vacancies vary", eligibilityNote: "Nationality, language, experience and duty-station conditions are stated per vacancy.",
  },
  {
    id: "itu-careers", name: "International Telecommunication Union Careers", url: "https://jobs.itu.int/", region: "Worldwide", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["network", "security-engineering", "grc", "all"],
    description: "UN specialized agency focused on digital connectivity and telecommunications; review ICT and cybersecurity vacancies.", cycle: "check", cycleLabel: "Vacancies vary", eligibilityNote: "Check each posting for member-state, language, education and work authorization rules.",
  },
  {
    id: "interpol-careers", name: "INTERPOL Careers", url: "https://www.interpol.int/What-you-can-do/Careers", region: "Worldwide", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["dfir", "threat-intel", "soc-ir", "all"],
    description: "International policing organization roles can include cybercrime, digital forensics and secure ICT.", cycle: "check", cycleLabel: "Vacancies vary", eligibilityNote: "Some roles require secondment by a member-country law-enforcement agency; check the individual posting.",
  },
  {
    id: "african-union-jobs", name: "African Union Careers", url: "https://jobs.au.int/AUC/viewalljobs/?locale=en_US", region: "Africa", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["security-engineering", "grc", "all"],
    description: "Official African Union vacancies, internships and professional opportunities.", cycle: "check", cycleLabel: "Vacancies vary", eligibilityNote: "Nationality, degree, experience and internship enrollment rules vary by announcement.",
  },
  {
    id: "afdb-careers", name: "African Development Bank Careers", url: "https://www.afdb.org/en/about-us/careers", region: "Africa and international", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["grc", "security-engineering", "all"],
    description: "Official Bank recruitment and internship announcements, including information technology and governance functions.", cycle: "check", cycleLabel: "Vacancies vary", eligibilityNote: "The 2027 Internship Session 1 is closed; that programme requires a bachelor’s degree plus master’s enrollment and member-country citizenship. Check future cycles.",
  },
  {
    id: "world-bank-careers", name: "World Bank Group Careers", url: "https://www.worldbank.org/en/about/careers", region: "Worldwide", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["grc", "security-engineering", "all"],
    description: "Official global development institution recruitment; search technology, information security and digital operations roles.", cycle: "check", cycleLabel: "Vacancies vary", eligibilityNote: "Eligibility, degree and experience requirements are vacancy-specific.",
  },
  {
    id: "microsoft-security-careers", name: "Microsoft Security Careers", url: "https://careers.microsoft.com/v2/global/en/search?lc=", region: "Worldwide", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["cloud", "appsec", "threat-intel", "security-engineering", "all"],
    description: "Search security engineering, cloud security, incident response and product security openings by country.", cycle: "check", cycleLabel: "Live vacancies", eligibilityNote: "Hiring countries, sponsorship and security-clearance requirements vary by role.",
  },
  {
    id: "google-security-careers", name: "Google Careers — Security", url: "https://www.google.com/about/careers/applications/jobs/results/?q=security", region: "Worldwide", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["cloud", "appsec", "threat-intel", "security-engineering", "all"],
    description: "Search global roles in security engineering, trust, cloud, vulnerability research and privacy.", cycle: "check", cycleLabel: "Live vacancies", eligibilityNote: "Location, right-to-work and clearance criteria are role-specific.",
  },
  {
    id: "cisco-security-careers", name: "Cisco Careers — Security", url: "https://jobs.cisco.com/jobs/SearchJobs/?3_5_3=security", region: "Worldwide", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["network", "soc-ir", "cloud", "security-engineering", "all"],
    description: "Global networking and security company careers; search product security, threat research and customer security roles.", cycle: "check", cycleLabel: "Live vacancies", eligibilityNote: "Check each role for location, language and work authorization conditions.",
  },
  {
    id: "ibm-security-careers", name: "IBM Careers — Security", url: "https://www.ibm.com/careers/search", region: "Worldwide", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["grc", "cloud", "appsec", "security-engineering", "all"],
    description: "Global technology employer; search cybersecurity, consulting, cloud security, identity and governance roles.", cycle: "check", cycleLabel: "Live vacancies", eligibilityNote: "Country, language and work authorization requirements vary by vacancy.",
  },
  {
    id: "eiffel-2027", name: "France Excellence Eiffel Scholarship 2027", url: "https://www.campusfrance.org/en/france-excellence-eiffel-scholarship-program", region: "France", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships"], specialties: ["all", "research"],
    description: "French government scholarship for international Master’s and PhD study. For the 2027 call, Campus France’s national deadline is 6 January 2027; universities set earlier internal deadlines and must nominate candidates.", cycle: "check", cycleLabel: "2027 call · ask institution urgently", deadline: "2027-01-06", deadlinePassedLabel: "2027 deadline passed · monitor next call", eligibilityNote: "At age 23, the Master’s age ceiling appears compatible; the university must nominate you, and the specific programme must fit the priority fields and academic criteria.", destinationCountries: ["France"],
  },
  {
    id: "cyberus-2027", name: "CYBERUS Erasmus Mundus Cybersecurity Master 2027", url: "https://master-cyberus.eu/admission/intake-conditions", region: "France, Estonia, Luxembourg and Belgium", group: "academic", sourceCategory: "university", opportunityCategories: ["masters", "scholarships", "fellowships"], specialties: ["all", "soc-ir", "grc", "vulnerability", "appsec", "cloud", "dfir"],
    description: "Cybersecurity Erasmus Mundus Joint Master. 2027 applications run 1 December 2026–31 March 2027; up to five consortium scholarships are planned as fee waivers.", cycle: "open", cycleLabel: "Apply by 31 March 2027", deadline: "2027-03-31", deadlinePassedLabel: "2027 call closed · watch next intake", eligibilityNote: "The programme welcomes computer science/engineering backgrounds and allows final-year applicants to apply with current transcripts; final offers depend on the completed degree. Scholarship is highly competitive and not a full living-cost award.", destinationCountries: ["France", "Estonia", "Luxembourg", "Belgium"],
  },
  {
    id: "cybersure-2027", name: "CYBERSURE Erasmus Mundus Cybersecurity Master", url: "https://www.cybersure-master.eu/admission/scholarships-and-fees", region: "Europe", group: "academic", sourceCategory: "university", opportunityCategories: ["masters", "scholarships"], specialties: ["all", "soc-ir", "vulnerability", "appsec", "cloud", "grc"],
    description: "Cybersecurity joint Master’s programme with an application cycle ending 4 January 2027; confirm requirements with the consortium immediately.", cycle: "open", cycleLabel: "Urgent · deadline 4 January 2027", deadline: "2027-01-04", deadlinePassedLabel: "2027 call closed · watch next intake", eligibilityNote: "Published requirements include IELTS Academic 6.5 (writing 6.0) or listed equivalents and degree-document timing for non-EU applicants. Your school B2 assessment is not a substitute for a required test score.", destinationCountries: ["Norway", "Finland", "Sweden", "Denmark", "Estonia", "France", "Austria"],
  },
  {
    id: "erasmus-mundus", name: "Erasmus Mundus Joint Masters Catalogue", url: "https://erasmus-plus.ec.europa.eu/opportunities/individuals/students/erasmus-mundus-joint-masters", region: "Europe and partner countries", group: "academic", sourceCategory: "scholarship", opportunityCategories: ["masters", "scholarships", "fellowships"], specialties: ["all"],
    description: "Official catalogue of joint Master’s programmes. Funding and deadlines are programme-specific; search cybersecurity, digital resilience, networks and privacy.", cycle: "annual", cycleLabel: "Deadlines differ by programme", eligibilityNote: "International applicants can apply; each consortium sets degree, academic, language and mobility requirements.",
  },
  {
    id: "fulbright-tunisia", name: "Fulbright Foreign Student Program — Tunisia", url: "https://www.amideast.org/fulbright-foreign-student-program-for-tunisia", region: "Tunisia → United States", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "fellowships", "scholarships"], specialties: ["all", "research"],
    description: "U.S. Government-funded graduate study and research award administered by Amideast. The 2027 cycle is closed; monitor the next Tunisia call.", cycle: "closed", cycleLabel: "2027 call closed · monitor next cycle", eligibilityNote: "Tunisia-specific eligibility includes Tunisian citizenship/passport and residence in Tunisia through selection; a U.S.-equivalent bachelor’s is required by programme start. Return-to-Tunisia obligations apply.", destinationCountries: ["United States"],
  },
  {
    id: "daad-kospie", name: "DAAD KOSPIE — Tunisia engineering/informatics thesis stay", url: "https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/?detail=57593632", region: "Tunisia → Germany", group: "government", sourceCategory: "scholarship", opportunityCategories: ["internships", "fellowships", "scholarships"], specialties: ["all", "research", "security-engineering"],
    description: "DAAD/BMZ-supported six-month study and practical stay for Tunisian engineering and informatics students to work on a final thesis at selected German universities.", cycle: "check", cycleLabel: "Ask ESPRIT / DAAD Tunis about next call", eligibilityNote: "Potentially relevant to a final-year engineering student, but the local selection call, host, academic standing and university nomination must be confirmed.", destinationCountries: ["Germany"],
  },
  {
    id: "daad-tunisia-government", name: "Tunisia Government Scholarships Programme — DAAD listing", url: "https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/?detail=10000344", region: "Tunisia → Germany", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "scholarships"], specialties: ["all"],
    description: "DAAD record for Tunisian Ministry of Higher Education scholarships supporting study at German public/state-recognised universities.", cycle: "check", cycleLabel: "Selection and dates set in Tunisia", eligibilityNote: "The published scheme is aimed at applicants seeking Bachelor’s or Master’s study; ask MESRS whether your current engineering track or next degree level fits the active call.", destinationCountries: ["Germany"],
  },
  {
    id: "mext-2027", name: "MEXT Research Students Scholarship — Tunisia", url: "https://www.tn.emb-japan.go.jp/itpr_ja/11_000001_00704.html", region: "Tunisia → Japan", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships", "fellowships"], specialties: ["all", "research"],
    description: "Japanese Government scholarship for Tunisian applicants pursuing graduate study/research. The 2027 Tunisian Embassy deadline (22 May 2026) has passed; use this as a next-cycle watch.", cycle: "closed", cycleLabel: "2027 call closed · watch 2028", eligibilityNote: "Tunisian nationality and age/academic/research-plan rules apply; prepare through the Embassy’s next annual call.", destinationCountries: ["Japan"],
  },
  {
    id: "turkiye-scholarships", name: "Türkiye Scholarships", url: "https://www.turkiyeburslari.gov.tr/scholarshipsprograms", region: "Worldwide → Türkiye", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships", "fellowships"], specialties: ["all", "research"],
    description: "Government-funded scholarship programmes for international Bachelor’s, Master’s, PhD and research candidates; track the next call window.", cycle: "annual", cycleLabel: "Next call window to be announced", eligibilityNote: "Official criteria include applicants from all countries and Master’s applicants under 30; academic achievement and programme-specific rules still apply.", destinationCountries: ["Turkey"],
  },
  {
    id: "chevening-tunisia", name: "Chevening Scholarships — Tunisia", url: "https://www.chevening.org/scholarship/tunisia/", region: "Tunisia → United Kingdom", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "scholarships", "fellowships"], specialties: ["all"],
    description: "UK Government scholarship for a one-year Master’s. The 2027/28 cycle is closed; keep for later career planning.", cycle: "closed", cycleLabel: "2027/28 closed · future watch", eligibilityNote: "Chevening requires at least 2,800 hours of work experience acquired after completing an undergraduate degree, so this is not an immediate fit for a current final-year student.", destinationCountries: ["United Kingdom"],
  },
  {
    id: "tunisia-mesrs", name: "Tunisia MESRS — international calls and scholarships", url: "https://www.mes.tn/evenement_video.php?code_menu=107&langue=fr", region: "Tunisia and international mobility", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships", "fellowships"], specialties: ["all"],
    description: "Official Tunisian Ministry announcements for scholarships, calls and international mobility; check the active notice and nomination route.", cycle: "check", cycleLabel: "New notices vary", eligibilityNote: "Many calls are limited by degree level, university nomination, field or bilateral agreement.",
  },
  {
    id: "aneti-international", name: "ANETI International", url: "https://aneti-international.tn/", region: "Tunisia → international", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: CYBER,
    description: "Tunisian public employment service for international job mobility and overseas vacancies.", cycle: "check", cycleLabel: "Vacancies vary", eligibilityNote: "Employer, country, work authorization and language conditions are specific to each vacancy.",
  },
];

export interface SourceFilters {
  category: "all" | OpportunitySourceGroup;
  specialty: CybersecuritySpecialtyId;
  query: string;
}

export function filterOpportunitySources(sources: GlobalOpportunitySource[], filters: SourceFilters): GlobalOpportunitySource[] {
  const query = filters.query.trim().toLocaleLowerCase();
  return sources.filter((source) => {
    if (filters.category !== "all" && source.group !== filters.category) return false;
    if (filters.specialty !== "all" && !source.specialties.includes("all") && !source.specialties.includes(filters.specialty)) return false;
    if (!query) return true;
    return [source.name, source.region, source.description, source.eligibilityNote, ...source.specialties].join(" ").toLocaleLowerCase().includes(query);
  });
}

export function getOpportunitySourceCycle(source: GlobalOpportunitySource, now = new Date()): { status: OpportunitySourceCycle; label: string } {
  if (source.deadline && Date.parse(`${source.deadline}T23:59:59Z`) < now.getTime()) {
    return { status: "closed", label: source.deadlinePassedLabel ?? "Application window closed; check the next call." };
  }
  return { status: source.cycle, label: source.cycleLabel };
}

export function filterOpportunitiesBySpecialty<T extends Pick<CanonicalOpportunity, "title" | "description" | "field" | "requirements">>(
  opportunities: T[], specialtyId: CybersecuritySpecialtyId,
): T[] {
  if (specialtyId === "all") return opportunities;
  const specialty = CYBERSECURITY_SPECIALTIES.find((entry) => entry.id === specialtyId);
  if (!specialty || !("terms" in specialty)) return opportunities;
  const terms = specialty.terms.map((term) => term.toLocaleLowerCase());
  return opportunities.filter((opportunity) => {
    const text = [opportunity.title, opportunity.description, opportunity.field, opportunity.requirements].filter(Boolean).join(" ").toLocaleLowerCase();
    return terms.some((term) => text.includes(term));
  });
}

const COUNTRY_ALIASES: Record<string, string> = {
  "u s": "united states", "u s a": "united states", "usa": "united states", "united states of america": "united states",
  "uk": "united kingdom", "great britain": "united kingdom", "britain": "united kingdom", "türkiye": "turkey", "turkiye": "turkey",
  "czech republic": "czechia", "republic of korea": "south korea", "korea south": "south korea", "russian federation": "russia",
};

export function normalizeCountryName(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  if (!normalized || /\b(global|worldwide|international|remote|multiple countries|various countries|europe|africa|asia|north america|south america)\b/.test(normalized)) return null;
  return COUNTRY_ALIASES[normalized] ?? normalized;
}

export function toRegistryPayload(source: GlobalOpportunitySource) {
  return {
    name: source.name,
    source_type: (source.feedUrl ? "rss" : "manual") as RegisteredOpportunitySource["source_type"],
    source_url: source.feedUrl ?? source.url,
    source_category: source.sourceCategory,
    geographic_scope: source.region,
    country: source.destinationCountries?.join(", ") ?? null,
    enabled: true,
    category_ids: source.opportunityCategories,
    max_entries: 25,
    refresh_interval_minutes: 360,
  };
}

export function findUnregisteredOpportunitySources(
  sources: GlobalOpportunitySource[],
  registeredSources: Array<Pick<RegisteredOpportunitySource, "source_url">>,
): GlobalOpportunitySource[] {
  const registeredUrls = new Set(registeredSources.map((source) => normalizeRegistryUrl(source.source_url)).filter(Boolean));
  const seen = new Set<string>();
  return sources.filter((source) => {
    const url = normalizeRegistryUrl(source.feedUrl ?? source.url);
    if (!url || registeredUrls.has(url) || seen.has(url)) return false;
    seen.add(url);
    return true;
  });
}

function normalizeRegistryUrl(value: string | null): string {
  if (!value) return "";
  try {
    const url = new URL(value);
    url.hash = "";
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    return url.toString();
  } catch {
    return value.trim().toLocaleLowerCase().replace(/\/+$/, "");
  }
}
