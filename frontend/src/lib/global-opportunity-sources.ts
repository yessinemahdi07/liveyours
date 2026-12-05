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
    id: "mlscientist-public-phd-board", name: "ML Scientist — Public Machine Learning PhD and Research Board", url: "https://mlscientist.com/category/phd-positions/", region: "Worldwide", group: "academic", sourceCategory: "research", opportunityCategories: ["phd", "fellowships", "work"], specialties: ["ai-security", "research", "all"],
    description: "Public deadline-sorted board of machine-learning and AI PhD opportunities, with adjacent research and academic-job categories. The publisher says listings are updated daily; follow each listing to its institution for the authoritative application details.", cycle: "check", cycleLabel: "Public listings · verify each posting and deadline at the institution", eligibilityNote: "PhD and research openings often require a completed Master's or equivalent, and funding varies by listing. The complete daily JSON/RSS feed is behind a paid access pass; LiveYours saves only this public board as a manual reference and does not fetch the private feed.",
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
    description: "Cybersecurity Erasmus Mundus Joint Master. The 2027 call is open until 4 January 2027; published awards include full and partial scholarships, but award level is competitive and must be confirmed in the consortium offer.", cycle: "open", cycleLabel: "Urgent · deadline 4 January 2027", deadline: "2027-01-04", deadlinePassedLabel: "2027 call closed · watch next intake", eligibilityNote: "The consortium lists IELTS Academic 6.5 overall with 6.0 writing or accepted equivalents. It says non-EU/EEA applicants must submit final degree certificates and consolidated transcripts by 4 January; as a final-year Tunisian student, verify you can meet that document deadline before investing in the application. School B2 assessments do not replace a required accepted test score.", destinationCountries: ["Norway", "Finland", "Sweden", "Denmark", "Estonia", "France", "Austria"],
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
    id: "turkiye-scholarships", name: "Türkiye Scholarships — Government-Funded Graduate Study", url: "https://www.turkiyeburslari.gov.tr/scholarshipsprograms", region: "Worldwide → Türkiye", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships", "fellowships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"],
    description: "Türkiye’s official government scholarship programme offers graduate awards across participating disciplines; the current programme page describes tuition, stipend, accommodation, insurance and travel components.", cycle: "annual", cycleLabel: "Annual application window · confirm next cycle", eligibilityNote: "The official criteria list applicants from all countries and graduate applicants under 30 for Master’s or under 35 for PhD, with an academic threshold. Confirm Tunisia-specific application dates, degree completion and whether a suitable cybersecurity/cloud/AI programme is available in the next call.", destinationCountries: ["Türkiye"],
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
  {
    id: "cyberjobs-cc", name: "CyberJobs.cc — global cybersecurity jobs", url: "https://cyberjobs.cc/", region: "Worldwide", group: "cybersecurity", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: CYBER,
    description: "Cybersecurity vacancy board with roles across security operations, engineering, research and related specialties. The publisher offers an RSS feed, but this large feed is listed as a reference until it fits LiveYours' safe fetch-size limit.", cycle: "check", cycleLabel: "Live listings", eligibilityNote: "Check each posting for country, seniority, right-to-work, sponsorship and relocation terms.",
  },
  {
    id: "cyberjobs-cloud-security-rss", name: "CyberJobs.cc — remote cloud security RSS", url: "https://cyberjobs.cc/", feedUrl: "https://cyberjobs.cc/feeds/rss.xml?specialty=cloud-security&workplace=remote", region: "Worldwide / remote", group: "cybersecurity", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["cloud", "security-engineering", "all"],
    description: "Public RSS filtered to remote cloud-security postings. The publisher's filtered feed returned within LiveYours' current response-size limit when checked; size and availability may change.", cycle: "check", cycleLabel: "Public specialty-filtered RSS", eligibilityNote: "Remote eligibility is posting-specific; confirm that the employer can hire from Tunisia and inspect the original listing.",
  },
  {
    id: "cyberjobs-threat-intelligence-rss", name: "CyberJobs.cc — remote threat intelligence RSS", url: "https://cyberjobs.cc/", feedUrl: "https://cyberjobs.cc/feeds/rss.xml?specialty=threat-intelligence&workplace=remote", region: "Worldwide / remote", group: "cybersecurity", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["threat-intel", "all"],
    description: "Public RSS filtered to remote threat-intelligence postings. The publisher's filtered feed returned within LiveYours' current response-size limit when checked; size and availability may change.", cycle: "check", cycleLabel: "Public specialty-filtered RSS", eligibilityNote: "Remote eligibility is posting-specific; confirm that the employer can hire from Tunisia and inspect the original listing.",
  },
  {
    id: "remote-first-jobs-cybersecurity", name: "Remote First Jobs — cybersecurity search", url: "https://remotefirstjobs.com/jobs/cybersecurity", region: "Remote / international", group: "jobs", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["cloud", "security-engineering", "all"],
    description: "Manual search reference for remote-first cybersecurity roles. Its published RSS route was not confirmed as fetchable by LiveYours, so this source is not auto-fetched.", cycle: "check", cycleLabel: "Live listings", eligibilityNote: "Remote does not necessarily mean work-from-anywhere; verify employer country, payroll and residency rules.",
  },
  {
    id: "weworkremotely-devops", name: "We Work Remotely — DevOps & Sysadmin", url: "https://weworkremotely.com/categories/remote-devops-sysadmin-jobs", region: "Remote / international", group: "jobs", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["cloud", "network", "security-engineering", "all"],
    description: "Remote infrastructure and operations listings where cloud-security and security-engineering roles may appear. The public category feed currently exceeds LiveYours' safe fetch-size cap, so this is a manual reference.", cycle: "check", cycleLabel: "Live listings", eligibilityNote: "Confirm the employer permits hiring from Tunisia and check time-zone, residency and work authorization terms.",
  },
  {
    id: "cern-summer-students", name: "CERN Summer Student Programme", url: "https://home.cern/summer-student-programme", region: "International → Switzerland", group: "academic", sourceCategory: "university", opportunityCategories: ["internships"], specialties: ["security-engineering", "network", "research", "all"], destinationCountries: ["Switzerland"],
    description: "International summer programme for students in computing, engineering, physics and related fields; check the current CERN vacancy and application dates.", cycle: "annual", cycleLabel: "Annual call; dates vary", eligibilityNote: "CERN publishes nationality, study-year, duration and programme-specific conditions with each call; computing fit is not guaranteed to mean a cybersecurity placement.",
  },
  {
    id: "google-summer-of-code", name: "Google Summer of Code", url: "https://summerofcode.withgoogle.com/", region: "Worldwide / online", group: "academic", sourceCategory: "other", opportunityCategories: ["internships", "fellowships"], specialties: ["appsec", "vulnerability", "security-engineering", "research", "all"],
    description: "A global, mentored open-source contributor programme with stipends; it is not employment. Search participating organizations for security, privacy and infrastructure projects.", cycle: "annual", cycleLabel: "Annual programme; dates vary", eligibilityNote: "Check current age, student/recent-graduate and participation rules, and whether a participating organization has a suitable project.",
  },
  {
    id: "undp-careers", name: "UNDP Careers", url: "https://jobs.undp.org/", region: "Worldwide", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["grc", "security-engineering", "all"],
    description: "United Nations Development Programme vacancy portal; search ICT, information security, digital governance and technology roles.", cycle: "check", cycleLabel: "Vacancies vary", eligibilityNote: "Nationality, language, education, experience and duty-station conditions are specific to each vacancy.",
  },
  {
    id: "undp-internships", name: "UNDP Internships and People Programmes", url: "https://www.undp.org/careers/people-programmes", region: "Worldwide", group: "government", sourceCategory: "job_board", opportunityCategories: ["internships"], specialties: ["grc", "security-engineering", "all"],
    description: "Official programme information for UNDP internships and other early-career pathways; openings appear through vacancy channels.", cycle: "check", cycleLabel: "Vacancies vary", eligibilityNote: "UNDP says internship eligibility includes final-year undergraduate students and recent graduates; confirm the current vacancy's conditions and stipend details.",
  },
  {
    id: "iaea-internships", name: "IAEA Internship Programme", url: "https://www.iaea.org/about/employment/internships", region: "International → Austria and other duty stations", group: "government", sourceCategory: "job_board", opportunityCategories: ["internships"], specialties: ["security-engineering", "network", "research", "all"],
    description: "International Atomic Energy Agency internships may include computer science, software engineering and information-technology assignments.", cycle: "check", cycleLabel: "Vacancies vary", eligibilityNote: "The IAEA states applicants must generally be at least 20 and have completed at least three years of full-time university study; apply to a specific posting and confirm current rules.",
  },
  {
    id: "stipendium-hungaricum-tunisia", name: "Stipendium Hungaricum — Tunisia", url: "https://stipendiumhungaricum.hu/partners/mohesr.gov.iq/?partner=tunisia", region: "Tunisia → Hungary", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships"], specialties: ["security-engineering", "cloud", "network", "research", "all"], destinationCountries: ["Hungary"],
    description: "Hungarian government scholarship route listing Tunisia as a sending partner. Search the current study-place list for computer science, IT and engineering programmes.", cycle: "annual", cycleLabel: "Annual call; national nomination dates vary", eligibilityNote: "The active Tunisian call, nomination route, available study places, language and degree prerequisites control eligibility; verify before applying.",
  },
  {
    id: "isdb-scholarships", name: "Islamic Development Bank Scholarships", url: "https://www.isdb.org/scholarships/scholarship-programs", region: "Member countries and eligible communities", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships", "fellowships"], specialties: ["security-engineering", "cloud", "network", "research", "all"],
    description: "Official overview of IsDB scholarship schemes, including study and research programmes; available schemes and fields differ.", cycle: "check", cycleLabel: "Check active scheme and annual call", eligibilityNote: "Eligibility depends on the specific programme, nationality/residence, degree level, field and academic requirements; use the official scheme criteria.",
  },
  {
    id: "romania-mfa-scholarships", name: "Romanian MFA Scholarships", url: "https://scholarships.studyinromania.gov.ro/", region: "Worldwide → Romania", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships"], specialties: ["security-engineering", "cloud", "network", "research", "all"], destinationCountries: ["Romania"],
    description: "Romanian government scholarships for non-EU applicants. Check the next call and eligible universities/programmes; Master's study is generally in Romanian, while doctoral-language arrangements vary.", cycle: "annual", cycleLabel: "Annual call; next dates to be announced", eligibilityNote: "The official call sets nationality, grades, degree level, field exclusions and language rules. The 2026–27 application window has closed.",
  },
  {
    id: "gks-graduate-scholarship", name: "Global Korea Scholarship — Graduate", url: "https://www.studyinkorea.go.kr/en/plan/scholarship.do?tab=gks-tab2", region: "Worldwide → South Korea", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships"], specialties: ["security-engineering", "cloud", "network", "research", "all"], destinationCountries: ["South Korea"],
    description: "South Korean government graduate scholarship with embassy and university tracks. Confirm the next annual guidelines and participating universities.", cycle: "annual", cycleLabel: "Annual call; track-specific dates vary", eligibilityNote: "Nationality, age, degree completion, grades and university/field availability are controlled by the current GKS guidelines and country quota.",
  },
  {
    id: "ares-belgium-scholarships", name: "ARES International Training Scholarships", url: "https://www.ares-ac.be/en/international-training-scholarships", region: "Eligible partner countries → Belgium", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "scholarships", "fellowships"], specialties: ["grc", "security-engineering", "all"], destinationCountries: ["Belgium"],
    description: "Belgian government-supported international training and study awards. Future calls may include relevant governance or digital-security training.", cycle: "annual", cycleLabel: "Next call dates vary", eligibilityNote: "Tunisia is among eligible countries, but the published scheme also requires conditions including residence/work and relevant professional experience; this is a future watch, not an assumed current fit.",
  },
  {
    id: "australia-awards-tunisia", name: "Australia Awards Scholarships", url: "https://www.dfat.gov.au/people-to-people/australia-awards", region: "Participating countries → Australia", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "scholarships"], specialties: ["security-engineering", "cloud", "network", "all"], destinationCountries: ["Australia"],
    description: "Australian Government development scholarships for participating partner countries; use the official country page to check whether Tunisia participates in the current intake.", cycle: "annual", cycleLabel: "Country-specific annual calls", eligibilityNote: "Country participation, development-priority fields, work experience and return-home conditions vary; Tunisian eligibility is not assumed.",
  },
  {
    id: "palo-alto-early-careers", name: "Palo Alto Networks — Early in Career", url: "https://jobs.paloaltonetworks.com/en/early-in-career", region: "Worldwide; hiring country varies", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["vulnerability", "dfir", "grc", "soc-ir", "cloud", "all"],
    description: "Official internship and early-career pathways across cybersecurity, including technical and business/security functions.", cycle: "check", cycleLabel: "Roles open throughout the year", eligibilityNote: "Programmes and eligible locations vary; verify work authorization, student status and graduation window per role.",
  },
  {
    id: "crowdstrike-emerging-talent", name: "CrowdStrike — University and Emerging Talent", url: "https://www.crowdstrike.com/en-us/careers/university-interns/", region: "Worldwide; hiring country varies", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["dfir", "soc-ir", "threat-intel", "malware", "all"],
    description: "Official internship and university pathway at a cybersecurity employer; explore detection, threat research, incident response and engineering roles.", cycle: "check", cycleLabel: "Roles open throughout the year", eligibilityNote: "Openings are location-specific and may require enrollment, particular graduation dates or local work authorization.",
  },
  {
    id: "cloudflare-early-talent", name: "Cloudflare — Early Talent", url: "https://www.cloudflare.com/careers/early-talent/", region: "Worldwide; hiring country varies", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["cloud", "network", "appsec", "security-engineering", "all"],
    description: "Official early-talent and internship information at a global internet-security and infrastructure company.", cycle: "check", cycleLabel: "Roles open throughout the year", eligibilityNote: "Check each role's location, student status, graduation window, language and work authorization requirements.",
  },
  {
    id: "fortinet-early-talent", name: "Fortinet — Early Talent", url: "https://www.fortinet.com/corporate/careers/early-talent-program", region: "Worldwide; hiring country varies", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["network", "soc-ir", "cloud", "security-engineering", "all"],
    description: "Official internship and recent-graduate programme information from a network-security employer.", cycle: "check", cycleLabel: "Roles open throughout the year", eligibilityNote: "Eligibility, internship availability and work authorization are specific to each country and posting.",
  },
  {
    id: "snyk-careers", name: "Snyk Careers", url: "https://snyk.io/careers/all-jobs/", region: "International; role locations vary", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["appsec", "vulnerability", "devsecops", "security-engineering", "all"],
    description: "Official job board for developer-security roles including application security, product security and engineering.", cycle: "check", cycleLabel: "Live vacancies", eligibilityNote: "Hiring country and remote-work eligibility are stated per role; do not assume a remote role can hire in Tunisia.",
  },
  {
    id: "check-point-careers", name: "Check Point Careers", url: "https://careers.checkpoint.com/", region: "Worldwide; role locations vary", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["network", "soc-ir", "cloud", "vulnerability", "all"],
    description: "Official global career search for security engineering, research, operations, consulting and early-career opportunities.", cycle: "check", cycleLabel: "Live vacancies", eligibilityNote: "Location, experience, language and right-to-work requirements are role-specific.",
  },
  {
    id: "orange-cyberdefense-careers", name: "Orange Cyberdefense Careers", url: "https://jobs.orangecyberdefense.com/", region: "Europe and international locations", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "threat-intel", "all"],
    description: "Official security-services careers portal; search SOC, incident response, threat intelligence, consulting and early-career roles.", cycle: "check", cycleLabel: "Live vacancies", eligibilityNote: "Language, location, clearance and work authorization requirements vary by office and role.",
  },
  {
    id: "unicef-careers", name: "UNICEF Careers", url: "https://www.unicef.org/careers", region: "Worldwide", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["grc", "security-engineering", "all"],
    description: "Official UNICEF careers portal for professional and early-career roles; search information security, data protection and digital operations when available.", cycle: "check", cycleLabel: "Vacancies vary", eligibilityNote: "Nationality, education, experience, languages and duty-station conditions are defined by each vacancy.",
  },
  {
    id: "icrc-careers", name: "International Committee of the Red Cross Careers", url: "https://careers.icrc.org/", region: "Worldwide", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["grc", "security-engineering", "all"],
    description: "Official international humanitarian careers portal; monitor ICT, information security and digital roles that support humanitarian operations.", cycle: "check", cycleLabel: "Vacancies vary", eligibilityNote: "Field mobility, language, experience, security and duty-station requirements vary substantially by role.",
  },
  {
    id: "deloitte-cyber-careers", name: "Deloitte Cyber Careers", url: "https://www.deloitte.com/global/en/careers/job-search.html", region: "Worldwide; member-firm hiring", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["grc", "soc-ir", "iam", "cloud", "vulnerability", "all"],
    description: "Global career search across Deloitte member firms; search cyber risk, SOC, cloud security, IAM, privacy and graduate roles.", cycle: "check", cycleLabel: "Live vacancies", eligibilityNote: "Hiring is through country/member firms; eligibility, language, qualifications and work authorization differ by jurisdiction.",
  },
  {
    id: "accenture-cyber-careers", name: "Accenture Technology and Security Careers", url: "https://www.accenture.com/careers", region: "Worldwide; country-specific hiring", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["soc-ir", "grc", "cloud", "iam", "security-engineering", "all"],
    description: "Official global careers entry point; search Security, cyber consulting, managed security, cloud and graduate opportunities by country.", cycle: "check", cycleLabel: "Live vacancies", eligibilityNote: "Applications are country-specific and may require local work authorization, language skills or client clearances.",
  },
  {
    id: "pwc-cyber-careers", name: "PwC Cybersecurity Careers", url: "https://www.pwc.com/gx/en/careers.html", region: "Worldwide; member-firm hiring", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["grc", "soc-ir", "cloud", "vulnerability", "all"],
    description: "Global PwC careers entry point; search cybersecurity, digital trust, risk, technology consulting and graduate roles in local member-firm portals.", cycle: "check", cycleLabel: "Live vacancies", eligibilityNote: "Country, language, education, client-clearance and work authorization requirements vary by local firm and posting.",
  },
  {
    id: "kpmg-cyber-careers", name: "KPMG Cybersecurity Careers", url: "https://kpmg.com/xx/en/careers.html", region: "Worldwide; member-firm hiring", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["grc", "soc-ir", "cloud", "iam", "all"],
    description: "Global KPMG careers entry point; search cyber, technology risk, governance and graduate roles through country practices.", cycle: "check", cycleLabel: "Live vacancies", eligibilityNote: "Hiring is managed locally; role-specific work authorization, language and experience requirements apply.",
  },
  {
    id: "mbzuai-msc-computer-science-2027", name: "MBZUAI — MSc Computer Science (2027 intake)", url: "https://mbzuai.ac.ae/academics/msc-programs/masters-in-computer-science/", region: "Worldwide → Abu Dhabi, UAE", group: "academic", sourceCategory: "university", opportunityCategories: ["masters", "scholarships"], specialties: ["ai-security", "security-engineering", "network", "research", "all"], destinationCountries: ["United Arab Emirates"],
    description: "Open 2027 intake for MBZUAI's MSc Computer Science; includes a Computer and Network Security elective. Eligible MSc students may receive tuition funding and a stipend, subject to merit, research alignment and university requirements.", cycle: "open", cycleLabel: "2027 applications open · deadline 15 Dec 2026", deadline: "2026-12-15", deadlinePassedLabel: "2027 intake deadline passed · watch the next cycle", eligibilityNote: "Final-year students can apply with an expected-graduation letter. Check the 3.0/4.0-equivalent requirement, IELTS 6.5 or accepted equivalent, screening exam, and AED 200 fee after the exam; fee-waiver rules apply.",
  },
  {
    id: "hbku-cybersecurity-msc-2027", name: "Hamad Bin Khalifa University — MSc Cybersecurity", url: "https://www.hbku.edu.qa/en/cse/ms-cybersecurity", region: "International → Doha, Qatar", group: "academic", sourceCategory: "university", opportunityCategories: ["masters", "scholarships"], specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "network", "security-engineering", "research", "all"], destinationCountries: ["Qatar"], cycle: "open", cycleLabel: "Fall 2027 international applications open · deadline 1 February 2027", deadline: "2027-02-01", deadlinePassedLabel: "Fall 2027 international deadline passed · check the next cycle",
    description: "English-taught, two-year cybersecurity Master's with a research-thesis or industry-project route, covering applied cryptography, computer/network security, risk, forensics, secure systems and policy. Published tuition is QAR 132,000. Funding may include a 75% STEM Master's tuition waiver and an international Master's stipend of QAR 7,000/month for up to 21 months, with airfare, if selected for an RA/TA award.",
    eligibilityNote: "International applicants need a relevant bachelor's degree, minimum GPA 3.0/4.0 and IELTS 6.5 or TOEFL 79; the application portal lists 1 February 2027 as the international graduate deadline. Scholarships are merit/need and funding-dependent; awards are not guaranteed. A stipend requires research/teaching duties; housing is paid from the stipend rather than provided separately. Do not treat this as a guaranteed fully funded offer.",
  },
  {
    id: "qatarenergy-global-talent", name: "QatarEnergy — Global Talent Careers (Cybersecurity / ICT)", url: "https://careerportal.qatarenergy.qa/", region: "International → Qatar", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Qatar"], cycle: "check", cycleLabel: "Live vacancies · filter Global Talent, Cyber Security and ICT",
    description: "Official employer portal separates Qatari National recruitment from Global Talent expatriate employment and lists Cyber Security and Information Technology job categories. Use the live portal to monitor Qatar-based technology, GRC, SOC and infrastructure-security vacancies.",
    eligibilityNote: "The Global Talent path confirms expatriate hiring, but each vacancy sets education and experience requirements; many cybersecurity listings are specialist or senior roles rather than graduate openings. QatarEnergy says it handles work-permit/entry-visa steps after selection. Verify role level, sponsorship terms and application status before applying.",
  },
  {
    id: "aramco-international-careers", name: "Saudi Aramco — International and Regional Careers", url: "https://www.aramco.com/en/careers/for-international-applicants", region: "Saudi Arabia and Aramco regional offices", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["grc", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Saudi Arabia"], cycle: "check", cycleLabel: "Role-based international hiring · monitor official vacancies",
    description: "Official international-applicant route for Saudi Aramco, alongside links to regional affiliate careers. IT and other corporate roles may appear, but this is a long-term employer source rather than a graduate-program listing.",
    eligibilityNote: "Aramco's international applicant guidance generally seeks professionals with 5 to 10 years of relevant experience. Its graduate applicant route is designated for Saudi nationals. This is unlikely to be an immediate new-graduate fit; only apply to a specific international vacancy whose experience, location and work-authorization criteria you meet.",
  },
  {
    id: "emirates-group-it-careers", name: "Emirates Group — IT and Cybersecurity Careers", url: "https://www.emiratesgroupcareers.com/information-technology/", region: "Dubai, United Arab Emirates", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["soc-ir", "iam", "cloud", "network", "appsec", "security-engineering", "all"], destinationCountries: ["United Arab Emirates"], cycle: "check", cycleLabel: "Search live technology and cybersecurity vacancies",
    description: "Official Emirates Group technology hiring page covering cybersecurity, DevSecOps, cloud, software, IT operations, AI and engineering. Use the linked vacancy search and check each role's closing date and seniority.",
    eligibilityNote: "The National Graduate Training Programme is explicitly restricted to UAE Nationals; the general IT vacancy portal is separate and each posting defines its own qualifications and work-permit terms. Cybersecurity roles recently listed were experienced-level, so do not assume a graduate vacancy or relocation support is available now.",
  },
  {
    id: "g42-global-careers", name: "G42 — Global AI, Technology and Cybersecurity Careers", url: "https://careers.g42.ai/global/en/", region: "Abu Dhabi, United Arab Emirates and listed global offices", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "cloud", "ai-security", "security-engineering", "all"], destinationCountries: ["United Arab Emirates", "United States", "Ireland", "France"], cycle: "check", cycleLabel: "Vacancies change · filter technology operations and location",
    description: "Official G42 group careers portal for AI, cloud, data infrastructure and cybersecurity across G42 business units, including Abu Dhabi-based CPX security roles.",
    eligibilityNote: "No verified graduate programme was found in the official careers materials checked. Current cybersecurity roles include experienced leadership and specialist positions; apply only where the required experience fits. International hiring, visa support, location and start dates are posting-specific.",
  },
  {
    id: "ocp-graduate-industrial-tech-careers", name: "OCP Group — Recent Graduates and Industrial Tech Careers", url: "https://careers.ocpgroup.ma/en", region: "Morocco — Casablanca, Benguerir and other sites", group: "jobs", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["cloud", "network", "security-engineering"], destinationCountries: ["Morocco"], cycle: "check", cycleLabel: "Graduate campaigns are periodic · no current vacancies shown in latest check",
    description: "OCP recruits recent graduates through campaigns on its official careers site. Its Industrial DNA graduate-development initiative includes an Industrial Tech & Digital pathway alongside mining, manufacturing and sustainability; the group also advertises international talent events.",
    eligibilityNote: "The official offers page showed no current vacancies when checked. A graduate development route exists, but the next intake dates, cybersecurity-specific openings, applicant nationality, language and Moroccan work-permit requirements must be confirmed in the actual posting. Treat this as a monitor source, not an open vacancy.",
  },
  {
    id: "orange-mea-cyber-cloud-careers", name: "Orange Middle East & Africa — Cybersecurity, Cloud and Early Careers", url: "https://orange.jobs/gb/en/our-locations/africa-middle-east", region: "MENA and Africa — includes Tunisia, Morocco, Egypt and Jordan", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Tunisia", "Morocco", "Egypt", "Jordan"], cycle: "check", cycleLabel: "Country-specific vacancies and internships · check official portal",
    description: "Orange's official regional careers hub covers Middle East and African markets, including Egypt, Jordan, Morocco and Tunisia. Its country pages cite network engineering, IT, cybersecurity and cloud work, and Orange says it recruits interns, early-career applicants and experienced specialists.",
    eligibilityNote: "This is a regional careers directory, not a single international graduate programme. Apply through the country and vacancy pages; language, degree, experience, nationality, work authorization and relocation support are posting-specific. A role in one country does not establish eligibility in another.",
  },
  {
    id: "eand-technology-careers", name: "e& — UAE Technology, Cybersecurity and Careers", url: "https://careers.etisalat.ae/en/apply/apply.html", region: "United Arab Emirates and e& international operations", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "cloud", "network", "ai-security", "security-engineering", "all"], destinationCountries: ["United Arab Emirates"], cycle: "check", cycleLabel: "Live technology vacancies · graduate programme is nationality-restricted",
    description: "Official e& careers portal lists Business & Digital and Technology & IT job families, including cybersecurity, AI and digital infrastructure; use its live vacancy search for specialist and early-career openings.",
    eligibilityNote: "The advertised e& AI Graduate Programme is for Emirati graduates, even though the wider group has an international workforce. Do not treat that graduate programme as open to Tunisian nationals; general vacancies have role-specific experience, nationality and work-permit conditions.",
  },
  {
    id: "batelco-technology-careers", name: "Batelco — Technology and Information Careers", url: "https://careers.batelco.com/", region: "Bahrain — Manama and other listed sites", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["soc-ir", "grc", "vulnerability", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Bahrain"], cycle: "check", cycleLabel: "Search live technology roles · graduate trainee scheme is local-national focused",
    description: "Bahrain Telecommunications Company's official careers portal includes Technology and Information roles and a long-running graduate trainee programme with supervised, real work experience.",
    eligibilityNote: "The company describes its graduate trainee scheme as developing Bahrain's youth; a historical trainee posting specified Bahraini nationality and Bahrain residence. Do not assume that programme is open to Tunisian applicants; verify eligibility, experience, sponsorship and location on each live vacancy.",
  },
  {
    id: "squ-postgraduate-2027-28", name: "Sultan Qaboos University — Postgraduate Admissions 2027/28", url: "https://umis.squ.edu.om/UI/Admission/AdmissionRequests.aspx", region: "International → Muscat, Oman", group: "academic", sourceCategory: "university", opportunityCategories: ["masters", "phd", "scholarships"], specialties: ["security-engineering", "network", "research", "all"], destinationCountries: ["Oman"],
    description: "SQU's 2027/28 postgraduate application portal is open to international applicants. The official program list includes Computer Science Master's and PhD options; check the specific department requirements.", cycle: "open", cycleLabel: "2027/28 postgraduate applications open · deadline 14 Jan 2027", deadline: "2027-01-14", deadlinePassedLabel: "2027/28 application window closed · check the next annual call", eligibilityNote: "Program-level eligibility applies. SQU requires an English proficiency certificate and a non-refundable OMR 10 application fee; international scholarships are limited and competitive.",
  },
  {
    id: "squ-cs-postgraduate-2027-28", name: "Sultan Qaboos University — 2027/28 Graduate Programme List", url: "https://www.squ.edu.om/LinkClick.aspx?fileticket=XZWKXv6F5j4%3D&language=en-US&portalid=42", region: "International → Muscat, Oman", group: "academic", sourceCategory: "research", opportunityCategories: ["masters", "phd"], specialties: ["security-engineering", "network", "research", "all"], destinationCountries: ["Oman"],
    description: "Official 2027/28 program list includes English-taught Computer Science Master's and PhD programs. The list is broader than cybersecurity; contact the department about security-focused research supervision.", cycle: "open", cycleLabel: "Applications currently open through 14 Jan 2027", deadline: "2027-01-14", deadlinePassedLabel: "2027/28 application window closed · check the next annual call", eligibilityNote: "This is a general Computer Science route, not a dedicated cybersecurity degree. Confirm research fit, academic prerequisites, English proof and international applicant rules with SQU.",
  },
  {
    id: "squ-postgraduate-scholarships", name: "Sultan Qaboos University — Postgraduate Scholarships", url: "https://www.squ.edu.om/ps/Scholarships", region: "International → Oman", group: "academic", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships"], specialties: ["security-engineering", "network", "research", "all"], destinationCountries: ["Oman"],
    description: "Official SQU postgraduate scholarship and sponsored-seat information. International awards are limited; review the current year's distribution and terms rather than assuming funding.", cycle: "check", cycleLabel: "Check current annual scholarship allocation", eligibilityNote: "Scholarships are competitive and governed by year-specific rules; admission and funding decisions are separate.",
  },
  {
    id: "gcet-msc-cybersecurity", name: "GCET Oman — MSc Cyber Security", url: "https://gcet.edu.om/en/programmes/msc-cyber-security/", region: "International → Muscat, Oman", group: "academic", sourceCategory: "university", opportunityCategories: ["masters"], specialties: ["dfir", "grc", "vulnerability", "appsec", "security-engineering", "all"], destinationCountries: ["Oman"],
    description: "Dedicated MSc covering vulnerabilities, cryptography, risk management, secure software, digital forensics and governance; awarded by the University of the West of England and delivered in Oman.", cycle: "check", cycleLabel: "Check current admissions cycle", eligibilityNote: "GCET lists a 2:2 honours degree in a computing-related subject and programming knowledge; published tuition is OMR 6,630 per year. Confirm international admission, recognition and current fees directly.",
  },
  {
    id: "oman-ministry-universities-guide", name: "Oman Ministry of Education — Universities and Specialties Guide", url: "https://home.moe.gov.om/en/universities", region: "Oman", group: "government", sourceCategory: "other", opportunityCategories: ["masters", "phd", "internships", "work"], specialties: ["security-engineering", "network", "dfir", "research", "all"], destinationCountries: ["Oman"],
    description: "Official directory of Omani universities, colleges and specialties. Use it to discover institutions offering cybersecurity, computer security, forensics and related computing programmes.", cycle: "check", cycleLabel: "Institution directory · check each institution's current call", eligibilityNote: "The directory is not an application portal. Admission, scholarship, international-student and work-authorization terms are set by each institution or employer.",
  },
  {
    id: "bmw-acceleration-graduates", name: "BMW Group — AcceleratiON Graduate Programme", url: "https://www.bmwgroup.jobs/de/en/students/entry-programmes/acceleration.html", region: "Germany; country-specific programmes elsewhere", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "internships"], specialties: ["cloud", "network", "appsec", "security-engineering", "all"],
    description: "Structured graduate/trainee route with IT and engineering tracks at BMW Group. The German programme page currently asks applicants to register for a vacancy alert; monitor the official job finder for the next intake.", cycle: "check", cycleLabel: "No current German vacancy shown · monitor next intake", eligibilityNote: "BMW's German programme lists a relevant degree, at least six months' relevant experience, no more than two to three years' experience, four months abroad, and fluent German and English. Given your stated B2 English/French, this German route is a stretch until you build German; country programmes differ.",
  },
  {
    id: "bmw-fastlane-cyber-masters", name: "BMW Group — Fastlane Master's Scholarship Programme", url: "https://www.bmwgroup.jobs/de/en/students/entry-programmes/masters-programme.html", region: "Germany; students in a Master's programme", group: "academic", sourceCategory: "employer", opportunityCategories: ["masters", "scholarships", "internships"], specialties: ["cloud", "appsec", "network", "security-engineering", "ai-security", "all"], destinationCountries: ["Germany"],
    description: "BMW scholarship and practical-placement programme covering technical fields including cybersecurity/DevOps. The stipend supports the final three semesters plus placements and a Master's thesis; this is not general funding to study any Master's abroad.", cycle: "annual", cycleLabel: "Fixed application windows: May and November; next window is May 2027", eligibilityNote: "At least 18 months must remain in the Master's at programme start. BMW says non-EU applicants need a German study residence permit or settlement permit and very good German plus good English. It is likely not immediately accessible from Tunisia unless you first enter a qualifying German Master's and meet the language rule.",
  },
  {
    id: "mercedes-inspire-graduates", name: "Mercedes-Benz — INspire Graduate Programme", url: "https://group.mercedes-benz.com/careers/graduates/inspire-journey/", region: "Germany and selected international locations", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi"], specialties: ["cloud", "network", "security-engineering", "grc", "all"],
    description: "Graduate and young-professional development programme with placements in a selected target area; monitor the official job portal for cyber, IT and security vacancies.", cycle: "check", cycleLabel: "Next application phase not yet announced", eligibilityNote: "Mercedes-Benz states that applicants should have an above-average Master's, MBA or doctorate (applications before completion are possible) and at least three months of international experience. The page's listed July 2026 start has passed; specific postings set target field and location.",
  },
  {
    id: "siemens-trainee-it-germany", name: "Siemens — Trainee@IT Germany", url: "https://www.siemens.com/en-us/company/jobs/early-careers/trainee-it-germany/", region: "International applicants → Germany", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi"], specialties: ["cloud", "network", "security-engineering", "all"], destinationCountries: ["Germany"],
    description: "Two-year full-time IT graduate programme with real rotations across IT domains, including digitalization, cybersecurity and cloud; permanent employment is offered from day one according to Siemens programme information.", cycle: "annual", cycleLabel: "Annual intake; postings typically appear early in the year", eligibilityNote: "Siemens says international applicants may apply and prior Siemens experience is not required. The Germany page asks for a relevant degree completed within the past year, strong German and English, practical experience, and willingness to relocate/travel; visa arrangements remain role-specific.",
  },
  {
    id: "airbus-global-graduate", name: "Airbus — Global Graduate Programme", url: "https://www.airbus.com/en/careers/students-and-graduates/graduates/aggp", region: "Worldwide; site and vacancy dependent", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "internships"], specialties: ["cloud", "appsec", "network", "security-engineering", "research", "all"],
    description: "Structured graduate hiring programme with roles across engineering and digital technology, including cybersecurity. The employer page describes roles across its global sites.", cycle: "check", cycleLabel: "Vacancies open by location and intake", eligibilityNote: "International applications are welcomed, but work-permit support varies by role and country. Airbus says UK AGGP roles cannot provide Skilled Worker visa sponsorship; security-related posts may carry nationality or clearance restrictions.",
  },
  {
    id: "thales-young-techies-portugal", name: "Thales Portugal — Young Techies Graduate Programme", url: "https://careers.thalesgroup.com/global/en/portugal-careers", region: "Portugal", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "internships"], specialties: ["cloud", "network", "security-engineering", "all"], destinationCountries: ["Portugal"],
    description: "Annual one-year programme for engineering graduates with real projects, mentorship and possible continuation at Thales; the Portugal entity also works in cybersecurity and advanced technology.", cycle: "annual", cycleLabel: "Annual intake; check the official Portugal vacancies", eligibilityNote: "This is a location-specific graduate route, not a guaranteed cybersecurity placement. Confirm language, graduation timing and right-to-work or relocation requirements in the live posting.",
  },
  {
    id: "bosch-graduate-pathways", name: "Bosch — Graduate Specialist and Junior Managers Programmes", url: "https://www.bosch.com/careers/career-opportunities/", region: "Worldwide; country-specific programmes", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "internships", "phd"], specialties: ["cloud", "network", "appsec", "security-engineering", "research", "all"],
    description: "Bosch lists a Graduate Specialist Program for specialist careers and a Junior Managers Program with international rotations. Search local vacancies for information security, product security, automotive security, cloud and IT roles.", cycle: "check", cycleLabel: "Country-specific openings; monitor local Bosch career sites", eligibilityNote: "Programmes and degree/experience requirements vary by country and track; an international rotation does not itself guarantee visa sponsorship.",
  },
  {
    id: "cisco-entry-level", name: "Cisco — Entry-Level, Graduate, Internship and Apprenticeship Roles", url: "https://careers.cisco.com/global/en/entry-level-careers", region: "Worldwide; regional vacancies", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "internships"], specialties: ["soc-ir", "cloud", "network", "appsec", "security-engineering", "all"],
    description: "Cisco's official early-career route covers interns, co-ops, apprentices and recent graduates. Search security, networking, cloud, product engineering and technical support roles.", cycle: "check", cycleLabel: "Live vacancies; filter by country and entry level", eligibilityNote: "Cisco states that relocation is role- and business-dependent. Check local work authorization, study status, graduation window and language in each posting.",
  },
  {
    id: "deutsche-bank-tech-graduate-bucharest", name: "Deutsche Bank — Global Technology Graduate Programme (Bucharest)", url: "https://careers.db.com/explore-the-bank/locations/emea/romania", region: "Romania", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "internships"], specialties: ["soc-ir", "cloud", "network", "security-engineering", "grc", "all"], destinationCountries: ["Romania"],
    description: "A one-year technology graduate programme is described for the Bucharest technology centre, which works in cybersecurity, threat operations and information security. Use the linked current vacancy search; programme intake may not be open year-round.", cycle: "check", cycleLabel: "Check current Bucharest graduate vacancies", eligibilityNote: "The page describes student/graduate technology roles, but does not establish visa sponsorship. Confirm graduation timing, language and Romanian work authorization for the exact vacancy.",
  },
  {
    id: "ing-tech-international-talent", name: "ING — Tech International Talent Programme", url: "https://careers.ing.com/en/tech-traineeship", region: "Netherlands and selected ING locations", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "internships"], specialties: ["cloud", "network", "security-engineering", "all"],
    description: "Technology trainee pathway with real banking technology work and a structured development route. ING also advertises country-based student/graduate programmes; use the live vacancies rather than assuming one global intake.", cycle: "annual", cycleLabel: "Recruitment windows vary; current postings are published on ING Careers", eligibilityNote: "Programme eligibility is country-specific and may require a completed Master's degree. ING says visa sponsorship and relocation are available only for some roles; confirm the exact vacancy.",
  },
  {
    id: "bank-of-america-cyber-analyst-program", name: "Bank of America — Global Technology Analyst: Cybersecurity", url: "https://careers.bankofamerica.com/en-us/students/programs/global-technology", region: "United States and selected hiring locations", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "internships"], specialties: ["soc-ir", "vulnerability", "grc", "security-engineering", "all"],
    description: "A named early-career track focused on monitoring, detection, incident response, vulnerability assessment and security controls. Check the official portal for current location-specific analyst and internship roles.", cycle: "check", cycleLabel: "Recruiting cycles and locations vary", eligibilityNote: "The programme is vacancy- and location-specific; many US student roles require enrollment and local work authorization. Do not assume international sponsorship.",
  },
  {
    id: "hsbc-students-graduates", name: "HSBC — Students and Graduates in Technology", url: "https://www.hsbc.com/careers/students-and-graduates", region: "Worldwide; country-specific programmes", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "internships"], specialties: ["soc-ir", "cloud", "network", "grc", "security-engineering", "all"],
    description: "Official graduate and student programme hub. Search engineering, technology, cyber and risk openings by country; HSBC advertises genuine graduate programmes as well as student roles.", cycle: "check", cycleLabel: "Current roles and closing dates vary by country", eligibilityNote: "Each programme sets degree, graduation, language and work-permission rules. Some current country postings explicitly require existing local work authorization without HSBC sponsorship.",
  },
  {
    id: "hsbc-2027-xian-engineering-graduate", name: "HSBC China — Engineering Graduate Programme 2027 (Xi'an)", url: "https://apply.careers.hsbc.com/emergingtalent/job/Xi%26apos%3Ban-Engineering-Graduate-SN-710077/1371118957/", region: "China → Xi'an", group: "jobs", sourceCategory: "employer", opportunityCategories: ["work", "cdi"], specialties: ["cloud", "network", "security-engineering", "all"], destinationCountries: ["China"],
    description: "Specific two-year technology engineering graduate intake, scheduled to start 1 March 2027. HSBC lists the application closing date as 31 December 2026. This is a real graduate job, not a simulation; verify the live listing before applying.", cycle: "open", cycleLabel: "Apply by 31 Dec 2026 · Xi'an, China", deadline: "2026-12-31", deadlinePassedLabel: "The posted closing date has passed; confirm whether HSBC reopened the vacancy", eligibilityNote: "This posting requires fluent English and Mandarin, an eligible GPA, graduation by July 2027 or recent-graduate status, and existing legal permission to work in mainland China without HSBC visa sponsorship. Given your stated languages and Tunisia location, this is not a practical fit unless you independently meet Mandarin and China work-right requirements; it is not a cybersecurity-specific position.",
  },
  {
    id: "jpmorgan-students-graduates", name: "JPMorganChase — Students and Graduates: Technology", url: "https://careers.jpmorgan.com/global/en/students", region: "Worldwide; location-specific programmes", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "internships"], specialties: ["soc-ir", "cloud", "network", "appsec", "security-engineering", "all"],
    description: "Official student and graduate programme hub. Search technology analyst, software engineering, cyber, security operations, apprenticeship and internship opportunities by region.", cycle: "check", cycleLabel: "Applications open on regional recruiting calendars", eligibilityNote: "Degree, graduation date and work authorization are programme-specific; some regional programmes explicitly do not sponsor employment visas.",
  },
  {
    id: "citi-technology-analyst-graduates", name: "Citi — Technology Analyst Programmes", url: "https://jobs.citi.com/students-and-graduates", region: "Worldwide; role-specific locations", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "internships"], specialties: ["cloud", "network", "security-engineering", "all"],
    description: "Citi's official student and graduate job search includes technology analyst opportunities; some postings describe work across banking platforms and cybersecurity defenses.", cycle: "check", cycleLabel: "Live, location-specific postings", eligibilityNote: "Some roles are conversion-only or limited to a prior internship cohort. Verify graduation-date, local work authorization and sponsorship rules on each vacancy.",
  },
  {
    id: "barclays-technology-graduates", name: "Barclays — Technology, Cyber and Security Early Careers", url: "https://search.jobs.barclays/early-careers", region: "United Kingdom and other listed locations", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "internships"], specialties: ["soc-ir", "cloud", "network", "security-engineering", "all"],
    description: "Barclays publishes technology graduate programmes and cyber/security internships through its official early-careers portal. Search for live intake postings and locations.", cycle: "check", cycleLabel: "Applications depend on programme cycle and location", eligibilityNote: "Hiring and visa sponsorship vary by role. Some internships require current student status and may feed into graduate roles rather than offer direct external entry.",
  },
  {
    id: "goldman-sachs-early-careers-engineering", name: "Goldman Sachs — Student and Graduate Engineering Careers", url: "https://www.goldmansachs.com/careers/students", region: "Worldwide; programme-specific locations", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "internships"], specialties: ["cloud", "network", "security-engineering", "all"],
    description: "Official student hub with internships and full-time analyst/associate routes. Goldman Sachs Engineering explicitly includes cyber security, software and systems engineering; track postings by region.", cycle: "check", cycleLabel: "Regional applications open on different cycles", eligibilityNote: "Programmes have distinct degree and experience requirements; advanced-degree associate roles may require additional experience. Confirm work authorization and sponsorship on each posting.",
  },
  {
    id: "austria-grants-at", name: "Austria — grants.at Scholarship and Research Funding Search", url: "https://grants.at/en/", region: "Austria", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships", "fellowships"], specialties: ["research", "security-engineering", "all"], destinationCountries: ["Austria"],
    description: "Official Austrian funding database. Filter by Tunisian country of origin, Austria as destination, study level and discipline. Austrian public guidance cautions that full-degree scholarships are rare; each listed funder controls its own call.", cycle: "check", cycleLabel: "Search current awards and deadlines", eligibilityNote: "Do not assume a listing covers tuition and living costs. OeAD says it does not itself fund a complete Master's or PhD degree; verify each award's nationality rules, coverage and deadline.",
  },
  {
    id: "ait-cybersecurity-careers", name: "AIT Austria — Cybersecurity Careers and Student Roles", url: "https://jobs.ait.ac.at/jobs?jobProfiles=Praktika", region: "Austria — Vienna and Klagenfurt", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["internships", "work", "phd"], specialties: ["soc-ir", "dfir", "grc", "vulnerability", "cloud", "security-engineering", "research", "all"], destinationCountries: ["Austria"],
    description: "Official vacancy search for AIT's Center for Digital Safety & Security. Current student listings include cyber-risk and critical-infrastructure security, penetration testing, intrusion detection, digital forensics, and cyber-physical systems work.", cycle: "check", cycleLabel: "Live vacancies change frequently", eligibilityNote: "One currently listed cyber-risk software internship targets enrolled students, pays students EUR 1,461 gross/month and asks for good German and English. Check each posting's enrollment, language, start-date and work-permit requirements.",
  },
  {
    id: "ista-funded-phd-2027", name: "ISTA — Fully Funded Computer Science PhD 2027", url: "https://phd.pages.ista.ac.at/apply/", region: "Austria — Klosterneuburg, near Vienna", group: "academic", sourceCategory: "research", opportunityCategories: ["phd", "fellowships"], specialties: ["security-engineering", "ai-security", "network", "research", "all"], destinationCountries: ["Austria"], cycle: "open", cycleLabel: "2027 intake · apply by 8 Jan 2027", deadline: "2027-01-08", deadlinePassedLabel: "2027 intake closed · monitor the next call",
    description: "ISTA's 2027 PhD call is open across seven research tracks, including Computer Science and Data Science. The institute describes it as fully funded and employs PhD students with salary and social-security coverage.", eligibilityNote: "Any nationality may apply; a completed Bachelor's or Master's degree is accepted by the start date. This is a broad computer-science PhD, not a cybersecurity-only intake; identify a suitable security/privacy research group before applying. Referee deadline is 12 Jan 2027.",
  },
  {
    id: "france-travail-it-jobs", name: "France Travail — IT and Telecommunications Job Search", url: "https://candidat.francetravail.fr/rechercheoffre/emploi", region: "France", group: "jobs", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "security-engineering", "all"], destinationCountries: ["France"],
    description: "France's public employment service vacancy search, with IT and telecommunications categories. Search security operations, systems, network, software and junior engineering roles by location.", cycle: "check", cycleLabel: "Live vacancies", eligibilityNote: "A listing may require French, a particular degree or existing work authorization. As a Tunisian applicant, verify employer sponsorship and the relevant work permit for every position.",
  },
  {
    id: "france-excellence-eiffel-2027", name: "France Excellence Eiffel Scholarship — 2027 Master's and PhD", url: "https://www.campusfrance.org/en/france-excellence-eiffel-scholarship-program", region: "France", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["France"], cycle: "open", cycleLabel: "Institutional nomination due 6 Jan 2027 · contact universities now", deadline: "2027-01-06", deadlinePassedLabel: "2027 nominations closed · watch the next campaign",
    description: "French government scholarship for high-achieving international Master's and PhD candidates in priority areas including digital sciences and engineering. Only a French higher-education institution can submit the nomination; university internal deadlines are earlier than the Campus France deadline.", eligibilityNote: "At age 23 the Master's age ceiling appears compatible. The award provides a stipend and services, but does not pay tuition; confirm a host tuition waiver and uncovered costs before treating it as financially complete. The 2027 institutional deadline is 6 Jan 2027.",
  },
  {
    id: "daad-tunisia-scholarship-germany", name: "DAAD — Tunisia Government Scholarships Programme", url: "https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/?detail=10000344", region: "Tunisia → Germany", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "scholarships"], specialties: ["security-engineering", "cloud", "network", "research", "all"], destinationCountries: ["Germany"],
    description: "DAAD's current listing describes scholarships funded by Tunisia's Ministry for study at German public or state-recognised universities, including monthly support, travel, health-insurance support and semester fees.", cycle: "check", cycleLabel: "Ask MESRS / DAAD Tunis about the active call", eligibilityNote: "Tunisian Ministry selection and local annual calls control eligibility and deadlines. The listing is for Bachelor's/Master's study, not an automatic full scholarship for every applicant; confirm current funding amounts, degree level, field and language rules with the official Tunisian call.",
  },
  {
    id: "make-it-in-germany-tech-jobs", name: "Germany — Federal Employment Agency Job Search and Work Guidance", url: "https://www.arbeitsagentur.de/en/working-in-germany/how-to-find-a-job", region: "Germany", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Germany"],
    description: "Federal Employment Agency guidance for international jobseekers, pointing to official job search, EURES and Make it in Germany pathways. Use it to locate current IT and engineering vacancies and verify qualification recognition.", cycle: "check", cycleLabel: "Live vacancies and guidance", eligibilityNote: "German proficiency is common in local security roles, though some international teams work in English. Check visa eligibility, degree recognition, required German level and employer sponsorship vacancy by vacancy.",
  },
  {
    id: "italy-invest-your-talent", name: "Italy — Invest Your Talent in Italy", url: "https://esteri.esteri.it/en/servizi-opportunita/opportunita/borse-di-studio/per-cittadini-stranieri/progetti-speciali/invest-your-talent-in-italy/", region: "Tunisia → Italy", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "internships", "scholarships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "all"], destinationCountries: ["Italy"], cycle: "annual", cycleLabel: "2026/27 cycle underway · monitor 2027/28 call",
    description: "Government-backed Master's pathway for eligible countries including Tunisia, with English-taught engineering/advanced-technology programmes and a required company internship. The 2026/27 award offers a nine-month scholarship and tuition concessions.", eligibilityNote: "This is partial funding: official FAQs say travel and accommodation are not covered. Applicants must have completed the required prior degree and meet the English-evidence rules; the 2027/28 call is not yet open. Confirm the next country list and dates before preparing an application.",
  },
  {
    id: "polimi-it-phd-scholarships", name: "Politecnico di Milano — Information Technology PhD Scholarships", url: "https://phd-inf.polimi.it/admission/scholarships/", region: "Italy — Milan", group: "academic", sourceCategory: "research", opportunityCategories: ["phd", "fellowships"], specialties: ["security-engineering", "vulnerability", "network", "ai-security", "research", "all"], destinationCountries: ["Italy"],
    description: "The Information Technology PhD programme publishes general and topic-specific funded doctoral calls through the year. Its current programme page reports roughly 80–120 scholarships annually, with a typical three-year tax-free monthly award; individual research-topic calls can include cryptography and security.", cycle: "check", cycleLabel: "Calls published throughout the year", eligibilityNote: "A relevant Master's or equivalent is normally needed before starting a PhD. Each call has its own funding, topic, deadline and admission requirements; distinguish funded positions from the separately listed unfunded posts.",
  },
  {
    id: "switzerland-young-professionals-tunisia", name: "Switzerland — Young Professionals Permit for Tunisian Graduates", url: "https://www.sem.admin.ch/en/young-professionals", region: "Tunisia → Switzerland", group: "government", sourceCategory: "other", opportunityCategories: ["work", "cdi", "internships"], specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Switzerland"],
    description: "Switzerland's bilateral young-professional trainee route includes Tunisian citizens aged 18–35. After completing a relevant university or vocational qualification, the applicant can take paid work in the trained field for up to 18 months under the special permit route.", cycle: "check", cycleLabel: "Employer-led application · prepare after degree completion", eligibilityNote: "Tunisia is included in the SEM young-professionals agreement: Tunisian citizens aged 18–35 with completed relevant education may seek a paid role in their trained field for up to 18 months. This is not a job placement: you must find the Swiss employer yourself, and pay must meet local/sector rates. Confirm current permit documents and employer procedure with SEM.",
  },
  {
    id: "eth-zisc-information-security-phd", name: "ETH Zurich — Zurich Information Security and Privacy Center PhD", url: "https://zisc.ethz.ch/open-positions/positions-for-phd-students/", region: "Switzerland — Zurich", group: "academic", sourceCategory: "research", opportunityCategories: ["phd", "fellowships"], specialties: ["soc-ir", "dfir", "vulnerability", "appsec", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Switzerland"],
    description: "ETH's ZISC and information-security research groups publish paid doctoral opportunities in systems security, networks, cryptography, privacy and formal methods. ETH describes PhD students as employees; use the official open-position pages and research-group application routes.", cycle: "check", cycleLabel: "Openings are group- and project-specific", eligibilityNote: "Most ETH PhD positions expect a Master's degree or equivalent before enrolment. Research fit and supervisor availability matter; check each position's language, permit and degree requirements. A PhD is a later route after the current engineering degree unless the host confirms equivalency.",
  },
  {
    id: "swiss-jobs-cybersecurity", name: "Switzerland — Junior IT Security and Cybersecurity Vacancy Search", url: "https://www.jobs.ch/en/vacancies/?term=junior+it+security", region: "Switzerland", group: "jobs", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Switzerland"],
    description: "Live search for junior IT-security roles; listings include SOC analyst, security engineering, vulnerability management and network/security positions. Use the employer's own posting as the final application source.", cycle: "check", cycleLabel: "Live listings · recheck the employer posting", eligibilityNote: "Language can be decisive: current Swiss postings often require strong German or French and shift work. Tunisian graduates should first check the SEM Young Professionals permit route, then verify that the specific employer will hire through it; ordinary non-EU hiring is restrictive.",
  },
  {
    id: "luxembourg-university-cybersecurity-careers", name: "University of Luxembourg — Cybersecurity Master's and Doctoral Careers", url: "https://www.uni.lu/en/jobs/", region: "Luxembourg", group: "academic", sourceCategory: "research", opportunityCategories: ["masters", "phd", "work", "fellowships"], specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Luxembourg"],
    description: "Official university jobs portal and cybersecurity programme hub. Luxembourg doctoral researchers are employees; relevant security research appears in groups working on software-system security, AI security, network security, cryptography and cyber defence.", cycle: "check", cycleLabel: "Live vacancies change frequently", eligibilityNote: "Doctoral roles generally require a completed Master's degree, so treat them as post-graduation targets. Some current cyber vacancies limit nationality to EU/EEA/EFTA and specified allied countries; read each vacancy's nationality and degree conditions before applying.",
  },
  {
    id: "luxembourg-guillaume-dupaix-masters", name: "University of Luxembourg — Guillaume Dupaix Master's Scholarship", url: "https://www.uni.lu/life-en/financial-support/scholarships/guillaume-dupaix-international-scholarship/", region: "Luxembourg", group: "academic", sourceCategory: "scholarship", opportunityCategories: ["masters", "scholarships"], specialties: ["security-engineering", "network", "grc", "all"], destinationCountries: ["Luxembourg"],
    description: "Merit scholarship for University of Luxembourg Master's students. The published award is EUR 5,763 per semester for up to two years, intended for living expenses and accommodation; it does not cover tuition.", cycle: "annual", cycleLabel: "2026 deadline passed · monitor the next Master's call",
    eligibilityNote: "Regular students of any nationality may be considered, subject to the programme's merit selection; an additional target-country tranche does not list Tunisia. This is not a full-cost scholarship because tuition and other costs are not covered. Check the next admission/scholarship dates and the Master in Cybersecurity and Cyber Defence requirements.",
  },
  {
    id: "china-government-scholarship-tunisia", name: "Chinese Government Scholarship — Tunisia Embassy Route", url: "https://tn.china-embassy.gov.cn/fra/zytz/202511/t20251115_11753763.htm", region: "Tunisia → China", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["China"],
    description: "The Chinese Embassy in Tunisia published the 2026/27 Government Scholarship call and instructions, including the official CSC application portal and Tunisia's dispatching-agency process. The Tunisia-specific 2026/27 deadline has passed; the embassy has not yet published a later Tunisia call in the checked notice list.", cycle: "closed", cycleLabel: "2026/27 Tunisia call closed · watch Embassy and MESRS notices", eligibilityNote: "Check the next call with Tunisia's Ministry of Higher Education/Research or Chinese Embassy before applying. CSC warns applicants to use official dispatching authorities and not paid intermediaries; do not infer an active 2027/28 Tunisia quota from another country's announcement.",
  },
  {
    id: "singapore-astar-graduate-research", name: "A*STAR Graduate Scholarship — Computing and Research PhD", url: "https://www.a-star.edu.sg/scholarships/home/scholarships/ags--scholarship", region: "Singapore", group: "academic", sourceCategory: "scholarship", opportunityCategories: ["phd", "fellowships", "scholarships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Singapore"], cycle: "open", cycleLabel: "Current cycle · confirm 1 Feb 2027 deadline with A*STAR",
    description: "A*STAR Graduate Scholarship supports up to four years of PhD/EngD research, including full tuition and monthly allowance. The programme lists a Computing track; cybersecurity fit depends on the selected lab and research project.",
    eligibilityNote: "International awardees have a three-year service commitment in Singapore-based companies. A*STAR posts application windows and award terms centrally; confirm the 2027 intake deadline and degree-equivalence rules. This is a PhD research award, not a fresh-graduate job.",
  },
  {
    id: "malaysia-mtcp-scholarship", name: "Malaysia MTCP Scholarship — Cybersecurity Master's", url: "https://mtcp.kln.gov.my/scholarship", region: "Tunisia → Malaysia", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "scholarships"], specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Malaysia"], cycle: "closed", cycleLabel: "2026 call closed · watch the 2027 call",
    description: "Malaysia's Ministry of Foreign Affairs scholarship for Master's study lists Cyber Security as a priority area and Tunisia among the eligible recipient countries. The 2026 call covered tuition, allowances and a return economy airfare; its submission window closed 12 June 2026.",
    eligibilityNote: "Tunisia appears on the published MTCP recipient-country list. For the next call, verify that the list remains current, plus the university list, completed bachelor's/grade threshold and English evidence. The 2026 guideline required IELTS 6.0/TOEFL 60 or accepted English-medium degree proof; visa and medical costs may remain the applicant's responsibility.",
  },
  {
    id: "malaysia-mis-scholarship", name: "Malaysia International Scholarship (MIS) — Master's and PhD", url: "https://biasiswa.mohe.gov.my/INTER/index.php", region: "Malaysia", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Malaysia"], cycle: "closed", cycleLabel: "2026/27 call closed · monitor the next recipient list",
    description: "Malaysia Ministry of Higher Education award for eligible international graduates. The 2026 guideline includes Tunisia; coverage is university tuition plus RM1,500 monthly living allowance.",
    eligibilityNote: "This is partial funding: the published scheme does not provide travel support, and the recipient must budget for remaining living, visa and other expenses. The 2026/27 application is closed; confirm Tunisia's inclusion and the next call's terms before applying.",
  },
  {
    id: "philippines-public-jobs-cybersecurity", name: "Philippines — PhilJobNet Public Job Search", url: "https://philjobnet.gov.ph/", region: "Philippines", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Philippines"],
    description: "Department of Labor and Employment job-matching portal. Search IT, software, network and cybersecurity jobs and check current employer requirements.", cycle: "check", cycleLabel: "Live listings", eligibilityNote: "The portal does not guarantee that an employer can sponsor a foreign graduate. Confirm work authorization, location and English/Filipino language requirements directly on each vacancy; do not assume remote or international eligibility.",
  },
  {
    id: "philippines-ched-scholarships", name: "Philippines CHED — Merit Scholarship Program", url: "https://grants.r5.ched.gov.ph/scholarships/cmsp", region: "Philippines", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships"], specialties: ["security-engineering", "cloud", "research", "all"], destinationCountries: ["Philippines"],
    description: "Official Commission on Higher Education scholarship portal, included for transparent eligibility screening rather than as a presumed international award.", cycle: "check", cycleLabel: "Read eligibility on each active call", eligibilityNote: "The reviewed CHED national merit and staff scholarships are restricted to Filipino citizens or eligible Philippine higher-education personnel; Tunisian citizenship alone does not qualify. Use only a future call that explicitly admits international applicants.",
  },
  {
    id: "seoul-gks-university-list", name: "Seoul — GKS Graduate University and Department Directory", url: "https://www.studyinkorea.go.kr/graduate/plan/scholarship.do", region: "South Korea — Seoul and nationwide", group: "government", sourceCategory: "university", opportunityCategories: ["masters", "phd", "scholarships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["South Korea"],
    description: "Official GKS directory identifies participating universities and tracks, including Seoul National University, Korea University, Yonsei, Hanyang, Sungkyunkwan, Sogang, SeoulTech and other Seoul institutions. Use the next graduate-cycle department list to find actual cybersecurity labs and degree programmes.",
    cycle: "annual", cycleLabel: "Graduate calls are annual; 2027 general graduate guide not yet posted", eligibilityNote: "The 2027 undergraduate call and Korea–Japan exchange are not the general graduate call. For a Tunisian graduate applicant, confirm that Tunisia is in the next GKS-G country quota and check current citizenship, age, GPA, degree-completion, department and deadline rules when that call is published.",
  },
  {
    id: "taiwan-moe-scholarship", name: "Taiwan MOE Scholarship — International Master's and PhD", url: "https://taiwanscholarship.moe.gov.tw/web/pages.aspx?lt=&p=7", region: "Taiwan", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Taiwan"], cycle: "annual", cycleLabel: "Annual local-office cycle · check 2027 dates and Tunisia handling",
    description: "Taiwan Ministry of Education scholarship for international degree students. The current rules provide up to NTD 40,000 each semester toward approved tuition/miscellaneous expenses and NTD 20,000 monthly for Master's/PhD students.",
    eligibilityNote: "This is partial funding: amounts above the tuition cap, housing, insurance, administration fees and travel are not automatically covered. Award selection and application handling are set through local representative arrangements; confirm how Tunisian nationals apply and which English-taught cybersecurity/CS programmes qualify. This is not the MOFA scholarship limited mainly to diplomatic allies.",
  },
  {
    id: "taiwanjobs-cybersecurity", name: "Taiwan — TaiwanJobs Public Employment Portal", url: "https://job.taiwanjobs.gov.tw/", region: "Taiwan", group: "jobs", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Taiwan"],
    description: "Taiwan's public employment service vacancy portal. Its live listings include entry-level and experience-unspecified security programming, vulnerability assessment, penetration testing and information-security governance roles.",
    cycle: "check", cycleLabel: "Live vacancies · much of the portal is Chinese-language", eligibilityNote: "Check the original listing for language and work-permit rules. Many vacancies are written in Chinese and local employer sponsorship is not guaranteed; Taiwan's graduate job-seeking/work permissions differ from direct overseas recruitment.",
  },
  {
    id: "hong-kong-phd-fellowship-2027", name: "Hong Kong PhD Fellowship Scheme (HKPFS) 2027/28", url: "https://www.ugc.edu.hk/eng/rgc/funding_opport/hkpfs/", region: "Hong Kong", group: "government", sourceCategory: "scholarship", opportunityCategories: ["phd", "fellowships", "scholarships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Hong Kong"], cycle: "closed", cycleLabel: "2027/28 initial applications closed 1 Dec 2026 · monitor next call", deadline: "2026-12-01", deadlinePassedLabel: "2027/28 call closed · prepare for the next annual round",
    description: "Hong Kong Research Grants Council fellowship for new full-time PhD students of any nationality at eight UGC-funded universities. The 2027/28 cycle offered 400 awards and published an annual stipend of HK$344,400 plus HK$14,400 travel/research allowance for up to three years.",
    eligibilityNote: "The 2027/28 deadline was 1 Dec 2026 and has passed. University admission is separate, a completed Master's/equivalent may be required by the chosen programme, and the published fellowship award page does not itself confirm all tuition is covered; check the host university's studentship/fee package.",
  },
  {
    id: "hong-kong-cybersecurity-careers", name: "Hong Kong — Technology and Cybersecurity Graduate Careers", url: "https://www.jobsdb.com/cyber-security-jobs/in-Hong-Kong", region: "Hong Kong", group: "jobs", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Hong Kong"],
    description: "Current job-search page for Hong Kong cyber-security roles, including graduate and junior searches. Use it to discover openings, then apply through the employer's official listing.",
    cycle: "check", cycleLabel: "Live listings; verify employer vacancy", eligibilityNote: "Many roles ask for Cantonese or Mandarin, relevant experience, or existing Hong Kong work rights. Confirm visa sponsorship explicitly; a job-board result is not proof the employer can hire overseas applicants.",
  },
  {
    id: "oxford-clarendon-graduate-scholarships", name: "Oxford Clarendon — Fully Funded Master's and DPhil Scholarships", url: "https://www.ox.ac.uk/admissions/graduate/fees-and-funding/funding/clarendon", region: "United Kingdom — Oxford", group: "academic", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships", "fellowships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["United Kingdom"], cycle: "open", cycleLabel: "2027/28 consideration · course deadline in Dec 2026 or Jan 2027",
    description: "Oxford's Clarendon Fund offers around 200 new graduate awards annually. It covers course fees and provides a living-cost grant for the fee-liability period; applicants are automatically considered when they submit an eligible course application by its funding deadline.",
    eligibilityNote: "Open across nationalities and subjects for eligible new Master's and DPhil applicants. Oxford CS and cyber-security course fit must be checked individually; each course has its own December/January deadline. Highly competitive and admission is separate from funding selection.",
  },
  {
    id: "oxford-cyber-ai-research-careers", name: "Oxford Computer Science — AI Security and Cybersecurity Research Vacancies", url: "https://www.cs.ox.ac.uk/news/2543-full.html", region: "United Kingdom — Oxford", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "phd", "fellowships"], specialties: ["ai-security", "appsec", "security-engineering", "research", "all"], destinationCountries: ["United Kingdom"],
    description: "Oxford Computer Science publishes research jobs and opportunities in AI safety, AI security, software security and related areas. This link is an example of a recent paid Research Assistant vacancy; use the department's live vacancies page for current openings.",
    cycle: "check", cycleLabel: "Vacancies change; example role may close", eligibilityNote: "Research Assistant roles may require a completed Master's or equivalent experience, and vacancies have individual closing dates. Check right-to-work/sponsorship on each Oxford posting; an academic role is not automatically open to overseas applicants.",
  },
  {
    id: "oxford-research-vacancies", name: "Oxford — Engineering Science Research Vacancies", url: "https://eng.ox.ac.uk/jobs", region: "United Kingdom — Oxford", group: "academic", sourceCategory: "research", opportunityCategories: ["work", "phd", "fellowships"], specialties: ["ai-security", "cloud", "security-engineering", "research", "all"], destinationCountries: ["United Kingdom"],
    description: "Official Oxford Engineering Science vacancy page, including paid research-assistant and research-associate posts. Search current AI, systems and security-adjacent projects and follow each linked vacancy for application details.",
    cycle: "check", cycleLabel: "Live vacancies", eligibilityNote: "Each vacancy has its own degree, experience and closing-date criteria. Some research posts are senior or require a PhD; filter for junior/assistant roles and verify UK work permission and sponsorship.",
  },
  {
    id: "uk-government-cybersecurity-jobs", name: "United Kingdom — Government Find a Job Search", url: "https://findajob.dwp.gov.uk/", region: "United Kingdom", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "security-engineering", "all"], destinationCountries: ["United Kingdom"],
    description: "UK government public vacancy service. Search cybersecurity, information security, SOC, graduate IT and infrastructure roles across the UK; confirm the employer's own listing before applying.",
    cycle: "check", cycleLabel: "Live vacancies", eligibilityNote: "Public-sector security roles can require UK nationality, residency history or security clearance. Private employers may sponsor eligible candidates, but sponsorship is vacancy-specific; check right-to-work terms before applying.",
  },
  {
    id: "stanford-cs-funded-phd", name: "Stanford Computer Science PhD — Funded Graduate Research", url: "https://www.cs.stanford.edu/admissions/phd-admissions", region: "United States — Stanford, California", group: "academic", sourceCategory: "university", opportunityCategories: ["phd", "fellowships"], specialties: ["soc-ir", "dfir", "appsec", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["United States"], cycle: "open", cycleLabel: "Autumn 2027 applications close 8 Dec 2026",
    description: "Stanford CS says admitted PhD students receive full financial support while making satisfactory progress. Stanford CS research includes empirical internet security and other security/privacy areas; apply to the PhD programme and identify research fit. This is not a funded Master's offer.",
    eligibilityNote: "The 2027 CS graduate deadline is 8 Dec 2026. International applicants need a recognized bachelor's equivalent by enrolment. Funding applies to admitted PhD students; the CS department says it does not provide financial support for its Master's students. Extremely selective; check English testing and transcript rules.",
  },
  {
    id: "australia-research-training-program", name: "Australia Research Training Program (RTP)", url: "https://www.education.gov.au/research-block-grants/research-training-program-frequently-asked-questions-students", region: "Australia", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Australia"],
    description: "Government funding framework for research Master's and PhD students. Universities award RTP support; packages may cover tuition, stipend and/or allowances, so check each institution's international applicant call and full package.", cycle: "check", cycleLabel: "University-specific 2027 rounds", eligibilityNote: "International students may be eligible, but funding is competitive and each university chooses award components. Do not assume a full scholarship or a live cybersecurity project from the national programme page alone.",
  },
  {
    id: "ireland-goi-international-scholarship", name: "Government of Ireland International Education Scholarship (GOI-IES)", url: "https://hea.ie/policy/internationalisation/goi-ies/", region: "Ireland", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Ireland"],
    description: "Annual government scholarship for high-achieving international students with an offer from an eligible Irish higher-education institution. The 2026 award provided a €10,000 stipend for one year and the host institution waived tuition for that year; the next call must be checked when published.", cycle: "annual", cycleLabel: "Monitor next call; 2027 dates not published in this snapshot", eligibilityNote: "Tunisia is outside the EU/EEA/UK/Swiss group covered by the call's eligible domicile rule, but applicants need an eligible offer and must satisfy that year's conditions. One year of support is partial for a multi-year degree; travel and other living costs may remain.",
  },
  {
    id: "liu-cybersecurity-privacy-phd-2027", name: "Linköping University — PhD Student in Cybersecurity and Privacy", url: "https://liu.se/en/work-at-liu/vacancies/30204", region: "Sweden — Linköping", group: "academic", sourceCategory: "research", opportunityCategories: ["phd", "work"], specialties: ["soc-ir", "dfir", "appsec", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Sweden"], cycle: "open", cycleLabel: "Apply by 6 January 2027", deadline: "2027-01-06", deadlinePassedLabel: "2027 vacancy closed",
    description: "Specific paid doctoral employment in computer science focused on cybersecurity and privacy, with research spanning security, privacy, networks and related areas. The university advertises a salary under its doctoral salary progression; see the posting for terms.", eligibilityNote: "The posting accepts a relevant second-cycle qualification or equivalent and says degree requirements must be fulfilled by the employment decision. A final-year student may apply, but your Tunisian engineering diploma's Swedish equivalence and timing must be assessed by the university. This is a research job, not Master's funding.",
  },
  {
    id: "kth-cryptographic-protocols-phd-2027", name: "KTH — Doctoral Student in Leakage-Aware Cryptographic Protocol Verification", url: "https://www.kth.se/lediga-jobb/996608?l=en", region: "Sweden — Stockholm", group: "academic", sourceCategory: "research", opportunityCategories: ["phd", "work"], specialties: ["vulnerability", "appsec", "network", "ai-security", "security-engineering", "research", "all"], destinationCountries: ["Sweden"], cycle: "open", cycleLabel: "Apply by 29 January 2027", deadline: "2027-01-29", deadlinePassedLabel: "2027 vacancy closed",
    description: "Specific employed doctoral-student vacancy in formal verification of cryptographic protocols, published 3 December 2026. KTH describes doctoral employment with monthly salary and employee benefits.", eligibilityNote: "Requires a relevant Master's degree or equivalent higher-education credits, including advanced-level study, and English proficiency. Formal methods, logic, cryptography or systems-security experience is relevant. Verify equivalence of the Tunisian engineering degree and the exact English-test evidence requested.",
  },
  {
    id: "uia-cybersecurity-management-phd-2027", name: "University of Agder — PhD Research Fellow in Cybersecurity Management", url: "https://www.jobbnorge.no/ledige-stillinger/stilling/312660/phd-research-fellow-in-cybersecurity-management", region: "Norway — Kristiansand", group: "academic", sourceCategory: "research", opportunityCategories: ["phd", "work"], specialties: ["grc", "soc-ir", "security-engineering", "research", "all"], destinationCountries: ["Norway"], cycle: "open", cycleLabel: "Apply by 20 January 2027", deadline: "2027-01-20", deadlinePassedLabel: "2027 vacancy closed",
    description: "Specific research-fellow vacancy in cybersecurity management. It is an employed PhD role; use the official Jobbnorge posting for salary, contract and application details.", eligibilityNote: "The call asks for a Master's-level qualification equivalent to 120 ECTS in Information Systems or a related area and strong grades; final-year applicants face thesis-submission and degree-completion timing conditions. Your degree equivalence, grade mapping and research fit need direct confirmation. The research is management-oriented rather than a pure SOC operations job.",
  },
  {
    id: "sweden-kth-vacancies", name: "KTH — Open Positions and Doctoral Vacancies", url: "https://www.kth.se/lediga-jobb", region: "Sweden — Stockholm", group: "academic", sourceCategory: "university", opportunityCategories: ["phd", "work", "internships"], specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Sweden"], cycle: "check", cycleLabel: "Live vacancies; filter for doctoral and engineering roles", description: "University hiring portal for computing, engineering, research and doctoral employment; use role-level filters to find paid openings.", eligibilityNote: "Vacancies and language/degree requirements vary. Swedish doctoral jobs are generally paid employment; confirm salary, degree equivalence and relocation/work-permit details in each posting.",
  },
  {
    id: "sweden-linkoping-vacancies", name: "Linköping University — Jobs and Doctoral Positions", url: "https://liu.se/en/work-at-liu/vacancies", region: "Sweden — Linköping", group: "academic", sourceCategory: "university", opportunityCategories: ["phd", "work", "internships"], specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Sweden"], cycle: "check", cycleLabel: "Live vacancies; check each role", description: "University vacancy portal for computer science, security, networking and broader engineering research jobs.", eligibilityNote: "Search computer science, cybersecurity, privacy, networks and software engineering. Eligibility and doctoral employment terms are vacancy-specific; foreign degree equivalence is assessed by the university.",
  },
  {
    id: "sweden-ericsson-early-career", name: "Ericsson — Global Early Career Program and Sweden Careers", url: "https://www.ericsson.com/en/careers/students-early-careers/early-career-program", region: "Worldwide — including Sweden roles when listed", group: "jobs", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "internships"], specialties: ["cloud", "network", "appsec", "security-engineering", "all"], destinationCountries: ["Sweden"], cycle: "open", cycleLabel: "2027 Early Career Program roles open · see current postings", description: "Permanent, role-based early-career hiring with an 18-month development program and three rotations, including an international rotation. Ericsson's current 2027 cycle says around 100 candidates will be hired globally; technology roles may include security, software, networks and systems.", eligibilityNote: "Applications are open, but each role has its own location and requirements. Applicants may be finishing a degree, but must graduate and be ready to start by August 2027; the program targets recent graduates and people with up to five years of relevant experience. Ericsson says it supports work permits and expects candidates to be based in or relocate to the role location; do not assume relocation costs or a cybersecurity-specific role without checking the posting.",
  },
  {
    id: "nordea-graduate-programme-2027", name: "Nordea Graduate Programme 2027", url: "https://www.nordea.com/en/careers/nordea-graduate-programme", region: "Nordic countries, Poland and Estonia", group: "jobs", sourceCategory: "employer", opportunityCategories: ["work", "cdi"], specialties: ["grc", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Denmark", "Finland", "Norway", "Sweden", "Poland", "Estonia"], cycle: "annual", cycleLabel: "Applications 1–14 February 2027 · programme starts September 2027", deadline: "2027-02-14", deadlinePassedLabel: "2027 recruitment closed · monitor the next cycle", description: "A paid full-time 18-month graduate programme with a competitive entry-level salary, mentoring and typically one or two rotations. Nordea recruits across its Nordic footprint and also operates in Poland and Estonia; apply to role areas that match technology, data, risk or security when offered.", eligibilityNote: "Applicants must have completed a Master's degree before joining, have excellent English and less than two years of post-academic work experience. You can apply before graduating if the degree is completed before the 1 September start. Your engineering degree must meet Nordea's Master's-level requirement; verify this with the role. This is not a cybersecurity-only programme, and location, work authorization and relocation support are country- and vacancy-specific.",
  },
  {
    id: "sweden-saab-student-graduate", name: "Saab — Student, Internship and Graduate Opportunities", url: "https://www.saab.com/career/students", region: "Sweden and international locations", group: "jobs", sourceCategory: "employer", opportunityCategories: ["work", "internships"], specialties: ["network", "security-engineering", "vulnerability", "all"], destinationCountries: ["Sweden"], cycle: "check", cycleLabel: "Role-specific openings; monitor student and graduate listings", description: "Paid technology and engineering pathways at an international aerospace and defense company, including security-adjacent work where listed.", eligibilityNote: "Defense and security roles can have citizenship, residency, export-control or security-clearance restrictions. A student-career portal is not proof that a specific role is open to Tunisian applicants; verify the individual posting.",
  },
  {
    id: "sweden-platsbanken-tech-jobs", name: "Sweden Public Employment Service — Platsbanken", url: "https://arbetsformedlingen.se/platsbanken/", region: "Sweden", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Sweden"], cycle: "check", cycleLabel: "Live vacancies", description: "National employment service vacancy search; use Swedish and English technology terms to find junior software, IT, systems and security roles.", eligibilityNote: "Search cybersecurity, software, IT and graduate engineering titles; many local jobs require Swedish and work authorization. Confirm English-language and sponsorship conditions with the employer.",
  },
  {
    id: "norway-ntnu-cybersecurity-careers", name: "NTNU — Information Security and ICT Careers", url: "https://www.ntnu.edu/iik/about", region: "Norway — Trondheim", group: "academic", sourceCategory: "university", opportunityCategories: ["phd", "work", "internships"], specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "security-engineering", "research", "all"], destinationCountries: ["Norway"], cycle: "check", cycleLabel: "Monitor NTNU and Jobbnorge vacancies", description: "University portal for information security, computer science, networks and broader ICT research and engineering opportunities.", eligibilityNote: "NTNU advertises vacancies through its official careers portal and Jobbnorge. Some security/dual-use research roles may have access or nationality restrictions; check each posting and degree requirement.",
  },
  {
    id: "norway-jobbnorge-vacancies", name: "Jobbnorge — Norwegian University and Public-Sector Vacancies", url: "https://www.jobbnorge.no/search/en", region: "Norway", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "security-engineering", "research", "all"], destinationCountries: ["Norway"], cycle: "check", cycleLabel: "Live vacancies; search cyber, ICT, engineering and PhD", description: "National vacancy search covering employers and research institutions; filter for paid graduate roles, software, cloud, networking and research fellowships.", eligibilityNote: "Many Norwegian doctoral fellow roles are paid employment, but qualifications, salary and immigration conditions are vacancy-specific. Search English-language titles and verify the institution's official notice.",
  },
  {
    id: "norway-telenor-trainee", name: "Telenor Norway — Trainee Programme", url: "https://www.telenor.no/om/jobbitelenor/trainee/", region: "Norway", group: "jobs", sourceCategory: "employer", opportunityCategories: ["work", "cdi"], specialties: ["cloud", "network", "security-engineering", "all"], destinationCountries: ["Norway"], cycle: "check", cycleLabel: "Annual recruitment; check current cycle", description: "Early-career employer route in telecom and technology; confirm the current intake, position salary and role specialty.", eligibilityNote: "Telenor's stated trainee criteria include Schengen-area residence or a valid work permit and a Scandinavian language alongside English. Your current English/French profile alone does not demonstrate those conditions; confirm current terms before applying.",
  },
  {
    id: "norway-kongsberg-careers", name: "Kongsberg Gruppen — Student and Graduate Careers", url: "https://www.kongsberg.com/careers/", region: "Norway", group: "jobs", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "internships"], specialties: ["network", "security-engineering", "vulnerability", "all"], destinationCountries: ["Norway"], cycle: "check", cycleLabel: "Live vacancies; inspect student and graduate routes", description: "International engineering and technology group with student, graduate and early-career vacancies across industrial, maritime, aerospace and defense work.", eligibilityNote: "Defense, aerospace and critical-infrastructure roles can carry nationality, security-clearance, export-control, language and work-authorization constraints. Do not infer access from the company careers page alone.",
  },
  {
    id: "finland-workinfinland-jobs", name: "Work in Finland — English-Language Jobs", url: "https://www.workinfinland.com/en/open-jobs/", region: "Finland", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Finland"], cycle: "check", cycleLabel: "Live listings; filter technology and internships", description: "Official Finland job-search portal with technology, software, engineering, academic and internship categories for English-speaking candidates.", eligibilityNote: "Officially oriented toward English-speaking applicants and includes technology and internships. Job listings do not guarantee sponsorship; check employer requirements, location and work-permit support.",
  },
  {
    id: "finland-nokia-students-graduates", name: "Nokia Finland — Student, Trainee and Graduate Roles", url: "https://www.nokia.com/careers/our-locations/finland/students-and-graduates/", region: "Finland — Espoo, Tampere and Oulu", group: "jobs", sourceCategory: "employer", opportunityCategories: ["work", "internships"], specialties: ["cloud", "network", "appsec", "security-engineering", "all"], destinationCountries: ["Finland"], cycle: "check", cycleLabel: "Summer trainee applications usually begin in January", description: "Paid early-career opportunities across telecom, software, networking and engineering teams, including security-adjacent roles when available.", eligibilityNote: "Nokia reports trainee hiring across Espoo, Tampere and Oulu; summer applications usually open in January. Search for network security, telecom security, software, systems and broader engineering roles. International eligibility and work permits are vacancy-specific.",
  },
  {
    id: "finland-aalto-doctoral-vacancies", name: "Aalto University — Doctoral Researcher Vacancies", url: "https://www.aalto.fi/en/open-positions", region: "Finland — Espoo / Helsinki", group: "academic", sourceCategory: "university", opportunityCategories: ["phd", "work"], specialties: ["soc-ir", "dfir", "vulnerability", "appsec", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Finland"], cycle: "check", cycleLabel: "Vacancies change; search engineering, security, privacy and networks", description: "Official Aalto employment listings include salaried doctoral researchers and technology/engineering vacancies; review the live role and research-group fit.", eligibilityNote: "Aalto advertises salaried doctoral researcher jobs separately from doctoral admission. Admission alone is not funding: full-time doctoral study requires funding to be secured. Most roles require a completed relevant Master's or equivalent before employment; confirm your degree equivalence and the specific funding package.",
  },
  {
    id: "finland-helsinki-cyber-research", name: "University of Helsinki — Computer Science, Networks and Security Research", url: "https://www.helsinki.fi/en/networks/6g-research/education", region: "Finland — Helsinki and Espoo", group: "academic", sourceCategory: "research", opportunityCategories: ["phd", "work", "internships"], specialties: ["network", "cloud", "ai-security", "security-engineering", "research", "all"], destinationCountries: ["Finland"], cycle: "check", cycleLabel: "Watch funded research and student calls", description: "Research and employer collaborations around networks, 6G, data systems and security-adjacent engineering; check whether student roles are dated and open.", eligibilityNote: "The university's 6G/Computer Science research page includes network and security-adjacent projects; some listed student calls may be historical. Do not treat it as a currently open funded position without checking its dated vacancy and enrollment conditions.",
  },
  {
    id: "denmark-workindenmark-jobs", name: "Workindenmark — English-Language Jobs in Denmark", url: "https://www.workindenmark.dk/getting-started/finding-vacancies-in-denmark/use-our-job-portal", region: "Denmark", group: "government", sourceCategory: "job_board", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Denmark"], cycle: "check", cycleLabel: "Live listings; search cybersecurity, IT and graduate roles", description: "Government job portal for English-language vacancies across Danish employers; listings link to the employer's own application page.", eligibilityNote: "The official Workindenmark portal advertises vacancies in English and routes applicants to employer postings. It does not guarantee visa sponsorship; verify work-permit support and language criteria in each ad.",
  },
  {
    id: "softwareone-global-careers", name: "SoftwareOne — Global Careers", url: "https://careers.softwareone.com/en/jobs", region: "Worldwide — Nordic locations included", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Denmark", "Finland", "Norway", "Sweden"], cycle: "check", cycleLabel: "Live employer listings; search Nordic locations and junior security", description: "Official global SoftwareOne job search. Search security, cloud and SOC terms and filter Nordic countries; the board currently shows Norway-based technology-advisor roles, but no verified junior cybersecurity vacancy in the Nordics was found during the 6 December 2026 check.", eligibilityNote: "A Nordic location in the company-wide job board does not imply a cybersecurity opening. Confirm the exact role, local language, right-to-work and relocation or visa support before applying.",
  },
  {
    id: "dnv-cyber-careers", name: "DNV Cyber — Official Job Search", url: "https://jobs.dnv.com/job-search?business_unit%5B0%5D=DNV+Cyber", region: "Nordics and worldwide", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "ot-ics", "cloud", "network", "ai-security", "security-engineering", "all"], destinationCountries: ["Denmark", "Finland", "Norway", "Sweden"], cycle: "check", cycleLabel: "Live DNV Cyber vacancies; filter by Nordic location and junior level", description: "Official DNV Cyber vacancies include consulting, IT/OT, product security, DFIR and threat intelligence roles. DNV also describes a Cyber Trainee pathway; check each dated vacancy for an active trainee intake.", eligibilityNote: "Vacancy-specific work authorization, language and experience requirements apply. DNV says visa and relocation support depends on the role; its career page is a manual reference, not an RSS feed.",
  },
  {
    id: "dnv-junior-grc-stockholm-2026", name: "DNV — Junior GRC, IT/OT & Product Cybersecurity Consultant", url: "https://jobs.dnv.com/job-search/accelerator/consultant/stockholm-sweden/junior-grc-itot-product-cybersecurity-consultant/300001801768469", region: "Sweden — Stockholm", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi"], specialties: ["grc", "ot-ics", "security-engineering", "all"], destinationCountries: ["Sweden"], cycle: "open", cycleLabel: "Official posting says apply before 22 December 2026; rolling review", deadline: "2026-12-22", deadlinePassedLabel: "Posting deadline passed; verify whether employer still accepts applications", description: "Open junior full-time DNV Cyber role supporting OT/product-security risk assessments, client reviews and standards work such as IEC 62443 and the EU Cyber Resilience Act. The employer says it welcomes candidates early in their cybersecurity career and provides on-the-job development.", eligibilityNote: "Strong technical/IT/network foundation and professional English are requested, but the employer also requires professional Swedish communication. You have not reported Swedish proficiency, so treat this as a language-gated stretch opportunity. DNV says visa and relocation support is role-dependent; ask the recruiter whether sponsorship is available for a Tunisian applicant.",
  },
  {
    id: "netsecurity-nordic-careers", name: "Netsecurity — Norway and Sweden Cybersecurity Careers", url: "https://www.netsecurity.no/en/career", region: "Norway and Sweden", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: JOBS, specialties: ["soc-ir", "dfir", "grc", "vulnerability", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Norway", "Sweden"], cycle: "check", cycleLabel: "Open roles and open applications vary", description: "Official Nordic cybersecurity employer page. Netsecurity explicitly says it considers students and recent graduates and links to current vacancies, student opportunities and open applications; no specific junior vacancy was confirmed in this check.", eligibilityNote: "Open applications are not a promise of a vacancy or relocation sponsorship. Check each role for Norwegian/Swedish language, work authorization and location requirements.",
  },
  {
    id: "accenture-finland-cyber-internship-2027", name: "Accenture Finland — Spring 2027 Cybersecurity Internship", url: "https://www.accenture.com/fi-en/careers/jobdetails?id=R00374485_en", region: "Finland — Helsinki", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["internships", "work"], specialties: ["grc", "security-engineering", "all"], destinationCountries: ["Finland"], cycle: "open", cycleLabel: "Apply by 10 December 2026 · three-month paid internship starts 1 February 2027", deadline: "2026-12-10", deadlinePassedLabel: "Spring 2027 intake closed; monitor the next internship cycle", description: "Official Accenture posting for a three-month paid cybersecurity internship in Helsinki, covering security strategy, requirements and compliance. The internship begins 1 February 2027 and applications are reviewed as received.", eligibilityNote: "For non-Finnish citizens, the posting requires a valid Finnish work permit and permanent address in Finland. Relocation or visa sponsorship is not offered in the posting, so this is not currently actionable from Tunisia unless you already meet those conditions. Application documents must be in English.",
  },
  {
    id: "denmark-dtu-digital-security", name: "DTU Center for Digital Security (DIGISEC)", url: "https://digitalsecurity.dtu.dk/", region: "Denmark — Lyngby / Copenhagen", group: "academic", sourceCategory: "research", opportunityCategories: ["phd", "work", "internships"], specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Denmark"], cycle: "check", cycleLabel: "Research centre; check its live vacancies", description: "DTU's digital-security research hub covers security, privacy and related engineering; use it to follow research themes and linked vacancies.", eligibilityNote: "DIGISEC spans digital-security research and education. The centre page showed no vacant positions in the latest check; monitor it and DTU's official vacancy portal rather than treating the centre as an active funded call.",
  },
  {
    id: "denmark-dtu-vacancies", name: "Technical University of Denmark — PhD and Research Vacancies", url: "https://www.dtu.dk/english/about/job-and-career/vacant-positions", region: "Denmark — Lyngby / Copenhagen", group: "academic", sourceCategory: "university", opportunityCategories: ["phd", "work", "internships"], specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Denmark"], cycle: "check", cycleLabel: "Live vacancies; search engineering, digital security and computer science", description: "DTU's central hiring portal for doctoral research, IT and engineering; each vacancy defines compensation, degree fit and application timing.", eligibilityNote: "DTU advertises predefined PhD projects through its vacancy portal; a PhD requires academic approval and role-specific qualifications. Funding/employment terms and foreign-degree assessment depend on the posting.",
  },
  {
    id: "denmark-systematic-students-graduates", name: "Systematic Denmark — Student and Graduate Technology Roles", url: "https://jobs.systematic.com/viewalljobs/", region: "Denmark — Aarhus and Copenhagen", group: "jobs", sourceCategory: "employer", opportunityCategories: ["work", "internships"], specialties: ["network", "security-engineering", "cloud", "all"], destinationCountries: ["Denmark"], cycle: "check", cycleLabel: "Live student and software roles; verify each vacancy", description: "Technology employer with student software and data roles, plus defense products; some non-defense positions may be more accessible depending on role.", eligibilityNote: "Systematic lists student roles and work in defence software, but requires candidates to obtain security clearance and states applicants must have resided in an EU or NATO country within the past 7 years. If you have not, many roles may be inaccessible; confirm with recruitment before applying.",
  },
  {
    id: "npu-president-scholarship", name: "Northwestern Polytechnical University — President Scholarship", url: "https://en.nwpu.edu.cn/EnglishNew/Admission/Scholarship.htm", region: "China — Xi’an", group: "academic", sourceCategory: "university", opportunityCategories: ["masters", "phd", "scholarships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["China"], cycle: "annual", cycleLabel: "2027 admission season · verify programme and current call",
    description: "NPU’s official scholarship overview lists President Scholarship awards for postgraduate study, with tuition, accommodation and living-allowance components varying by award level. NPU also lists Chinese Government Scholarship routes.",
    eligibilityNote: "NPU revises coverage and eligibility by annual call. Confirm that the selected cybersecurity, cloud or AI degree is open to international applicants from Tunisia, and verify the actual award package; do not assume full funding from the scholarship name.",
  },
  {
    id: "mandela-rhodes-2028", name: "Mandela Rhodes Scholarship — South Africa postgraduate study", url: "https://www.mandelarhodes.org/scholarship/apply/", region: "South Africa — participating universities", group: "academic", sourceCategory: "scholarship", opportunityCategories: ["masters", "scholarships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["South Africa"], cycle: "annual", cycleLabel: "2028 intake · opens 9 March 2027", deadline: "2027-04-14", deadlinePassedLabel: "2028 application closed · monitor the next cycle",
    description: "Foundation-funded scholarship for one-year Honours or up to two years of Master's study at a recognised South African institution. Published support covers tuition, registration, study materials, accommodation, meals, medical aid, personal allowance, and economy travel to and from the scholar’s home country.",
    eligibilityNote: "Tunisian citizenship qualifies as citizenship of an African country, and age 23 fits the 19–29 rule. The 2028 cycle requires an undergraduate degree completed by 1 January 2028, excellent results (above 70% or upper-second equivalent), English study ability, and demonstrated leadership. Visa/application fees are not covered. This is foundation-funded, not a government scholarship.",
  },
  {
    id: "south-africa-nrf-postgraduate", name: "DSTI–NRF Master's and Doctoral Student Funding", url: "https://www.nrf.ac.za/dsti-nrf-postgraduate-student-funding-for-the-2027-academic-year/", region: "South Africa — public universities", group: "government", sourceCategory: "scholarship", opportunityCategories: ["masters", "phd", "scholarships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["South Africa"], cycle: "closed", cycleLabel: "2027 call closed · monitor the next call", deadline: "2026-09-04", deadlinePassedLabel: "2027 Master's/Doctoral call closed · monitor next call",
    description: "South African government research funding supports full-time postgraduate study across science, engineering and technology, among other areas. The 2027 framework includes international applicants for Master's and doctoral awards, subject to study-permit and university requirements; award coverage may be full or partial.",
    eligibilityNote: "As a Tunisian, you may apply for Master's or doctoral funding with a valid passport and study permit; the honours route is restricted to South African citizens and permanent residents. Master's applicants need at least 65% on final-year subjects of a four-year degree (or the listed equivalent) and registration at a South African public university. Allocation heavily prioritises South African citizens/residents, so award is not assured; the 2027 deadline was 4 September 2026.",
  },
  {
    id: "uct-mastercard-scholars", name: "UCT Mastercard Foundation Scholars Program — coursework Master's", url: "https://www.uct.ac.za/mastercardfdn/apply-mastercard-foundation-scholars-program", region: "South Africa — Cape Town", group: "academic", sourceCategory: "scholarship", opportunityCategories: ["masters", "scholarships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["South Africa"], cycle: "closed", cycleLabel: "2027 postgraduate deadline passed · monitor next call", deadline: "2026-10-31", deadlinePassedLabel: "2027 postgraduate call closed · monitor next call",
    description: "The Mastercard Foundation Scholars Program at UCT supports eligible African students in selected taught postgraduate programmes. Computing or cybersecurity fit depends on a qualifying coursework Master's and UCT admission; research-only Master's and PhD qualifications are excluded.",
    eligibilityNote: "Tunisian citizenship meets the African-country nationality criterion. You must also meet the programme's academic, financial-need, leadership and community-contribution criteria, gain admission, and choose an eligible coursework Master's. The 2027 postgraduate application deadline was 31 October 2026; verify the next call and award coverage before investing in an application.",
  },
  {
    id: "mccall-macbain-2028", name: "McCall MacBain Scholarships — McGill leadership Master's", url: "https://mccallmacbainscholars.org/apply/", region: "Canada — Montreal, Quebec", group: "academic", sourceCategory: "scholarship", opportunityCategories: ["masters", "scholarships", "fellowships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Canada"], cycle: "annual", cycleLabel: "2027 cohort closed · monitor the 2028 application cycle",
    description: "Highly selective, leadership-based full scholarship for an eligible full-time McGill Master's or professional degree. Published coverage includes tuition and fees, a CAD 2,300 monthly stipend during academic terms, a relocation grant and possible summer funding; international students are included in the scholarship cohort.",
    eligibilityNote: "International applicants may apply. For the 2027 cohort, applicants needed to be on track for their first bachelor's by August 2027 or meet one of the published graduate-age windows; 2028 criteria and dates are not published yet. The scholarship also requires strong academic performance, community engagement and demonstrated leadership, and a separate eligible McGill program application. Not cybersecurity-specific: confirm the next eligible degree list and funding terms.",
  },
  {
    id: "telus-graduate-tech-leadership", name: "TELUS Graduate Technology Leadership Program", url: "https://www.telus.com/en/about/careers/graduate-technology-leadership-program", region: "Canada — Vancouver, Edmonton, Toronto and Montreal", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi"], specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "iam", "threat-intel", "security-engineering", "all"], destinationCountries: ["Canada"], cycle: "check", cycleLabel: "Postings open periodically · check official careers page",
    description: "Paid full-time early-career development with three rotations across technology streams; the programme explicitly includes Cybersecurity Solutions, cloud/networking and software/AI. Participants build experience through real customer and engineering work, with mentorship and a route into a continuing technical role.",
    eligibilityNote: "Designed for new and upcoming graduates. Openings, degree timing and Canadian work authorization requirements are stated in each posting. Relocation or visa sponsorship is not promised; confirm with TELUS before applying from abroad.",
  },
  {
    id: "bell-technology-graduates", name: "Bell Canada Graduate Programs — Technology and Cybersecurity", url: "https://jobs.bell.ca/graduates", region: "Canada — roles vary by province", group: "cybersecurity", sourceCategory: "employer", opportunityCategories: ["work", "cdi", "internships"], specialties: ["soc-ir", "dfir", "grc", "vulnerability", "appsec", "cloud", "network", "security-engineering", "all"], destinationCountries: ["Canada"], cycle: "check", cycleLabel: "Graduate hiring is seasonal; 2027 programme roles listed",
    description: "Bell's official graduate portal lists technology and innovation tracks including cybersecurity, software development, engineering, data/AI and technology strategy. The programme offers early-career training and team experience; specific roles and start dates vary by cohort.",
    eligibilityNote: "Degree completion windows and field requirements differ by programme and posting. The 2027 cohort rules distinguish applicant types and may not fit every current final-year student; verify the exact role. Work authorization and relocation support must be confirmed in the individual Canadian posting.",
  },
  {
    id: "schwarzman-scholars-2028", name: "Schwarzman Scholars — Global Leadership Master's", url: "https://www.schwarzmanscholars.org/admissions/application-instructions/", region: "Worldwide → China — Beijing", group: "academic", sourceCategory: "scholarship", opportunityCategories: ["masters", "scholarships", "fellowships"], specialties: ["security-engineering", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["China"], cycle: "annual", cycleLabel: "Global applications April–September 2027 · August 2028 start",
    description: "A fully funded, one-year Master's and leadership programme at Tsinghua University. Published support covers tuition, fees, room and board, travel, study tours, course materials, a laptop, health insurance and a personal stipend. It is a global-affairs leadership programme, not a cybersecurity degree.",
    eligibilityNote: "The global application is open to applicants with non-Chinese citizenship. For the 2028–29 cohort, applicants must be 18–under 29 on August 1, 2028, finish their undergraduate degree by that date, and meet the English-evidence requirements. Age 23 appears within the age window; final eligibility depends on graduation timing, English proof and a highly competitive leadership-focused selection.",
  },
  {
    id: "kaust-vsrp-cybersecurity", name: "KAUST Visiting Student Research Program — Computing and Cybersecurity", url: "https://admissions.kaust.edu.sa/study/internships", region: "Saudi Arabia — Thuwal", group: "academic", sourceCategory: "university", opportunityCategories: ["internships", "fellowships"], specialties: ["soc-ir", "dfir", "vulnerability", "appsec", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Saudi Arabia"], cycle: "open", cycleLabel: "Year-round applications · apply at least six weeks before arrival",
    description: "Faculty-led STEM research internships, including computing and cybersecurity projects. KAUST describes VSRP as fully funded, with a USD 1,000 monthly stipend, private accommodation, round-trip airfare and programme activities; placements typically run 2–6 months.",
    eligibilityNote: "Open to third- and fourth-year bachelor's students, Master's students and recent graduates who completed their degree within one year of the internship start. A minimum GPA of 3.5/4.0 or equivalent, English requirement, transcript, faculty recommendation and suitable project match apply. Confirm the live project and current terms before applying.",
  },
  {
    id: "aalto-secure-systems-msc-2027", name: "Aalto University — Computer Science MSc, Secure Systems", url: "https://www.aalto.fi/en/study-options/computer-science-master-of-science-technology", region: "Finland — Espoo / Helsinki", group: "academic", sourceCategory: "university", opportunityCategories: ["masters", "scholarships"], specialties: ["soc-ir", "vulnerability", "appsec", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Finland"], cycle: "annual", cycleLabel: "Autumn 2027 intake · applications 7 December 2026–5 January 2027", deadline: "2027-01-05", deadlinePassedLabel: "Autumn 2027 application closed · monitor the next cycle",
    description: "English-taught, two-year Computer Science MSc with a Secure Systems study track covering network and protocol security, cloud and operating-system security, cryptography and security engineering. The 2027 application window is opening shortly.",
    eligibilityNote: "A relevant completed bachelor's degree and the programme's academic/language criteria are required. Aalto offers very limited competitive Excellence Scholarships that waive tuition only; they do not cover living costs, and the university advises budgeting at least €800/month. Non-EU/EEA applicants may also owe the €100 Finnish application fee. This is not a fully funded award; apply only if you can finance living expenses and the fee or secure outside support.",
  },
  {
    id: "helsinki-computer-science-msc-2027", name: "University of Helsinki — Computer Science MSc", url: "https://www.helsinki.fi/en/degree-programmes/computer-science-masters-programme", region: "Finland — Helsinki", group: "academic", sourceCategory: "university", opportunityCategories: ["masters", "scholarships"], specialties: ["soc-ir", "vulnerability", "appsec", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Finland"], cycle: "annual", cycleLabel: "Autumn 2027 intake · applications 5–19 January 2027", deadline: "2027-01-19", deadlinePassedLabel: "Autumn 2027 application closed · monitor the next cycle",
    description: "Two-year, English-taught Computer Science MSc with algorithms, networks and software study tracks and coursework relevant to secure digital services. The University lists a non-EU tuition fee of €15,000/year for this programme.",
    eligibilityNote: "Admission requires a qualifying bachelor's degree and programme-specific academic and English evidence. International tuition-fee-liable students can compete for 50% or 100% tuition waivers, but the University explicitly does not fund living expenses and most awards are 50%. Treat this as a possible partial-cost route, not a fully funded opportunity.",
  },
  {
    id: "haic-cybersecurity-scholarships", name: "Helsinki–Aalto Institute for Cybersecurity (HAIC) Master's Scholarships", url: "https://haic.aalto.fi/scholarships/", region: "Finland — Aalto University and University of Helsinki", group: "academic", sourceCategory: "scholarship", opportunityCategories: ["masters", "scholarships"], specialties: ["soc-ir", "dfir", "vulnerability", "appsec", "cloud", "network", "ai-security", "research", "all"], destinationCountries: ["Finland"], cycle: "check", cycleLabel: "Annual, donor-dependent awards · check with each Master's programme",
    description: "HAIC selects top applicants admitted to participating cybersecurity Master's programmes at Aalto and Helsinki, including CYBERSURE and Computer Science. Support may include donor-funded living-cost scholarships; participating universities also run separate tuition-waiver competitions.",
    eligibilityNote: "The number and type of awards vary each year with donations; the site does not promise an award to every admitted student or publish a fixed annual amount. Apply to a participating degree and confirm the current award package directly. Do not treat a tuition waiver or possible living-cost award as guaranteed full funding.",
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

export function chunkCuratedOpportunitySources<T>(sources: T[], batchSize = 50): T[][] {
  if (!Number.isInteger(batchSize) || batchSize < 1) throw new RangeError("Batch size must be a positive integer.");
  const batches: T[][] = [];
  for (let index = 0; index < sources.length; index += batchSize) {
    batches.push(sources.slice(index, index + batchSize));
  }
  return batches;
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
