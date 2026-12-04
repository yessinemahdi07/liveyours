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
