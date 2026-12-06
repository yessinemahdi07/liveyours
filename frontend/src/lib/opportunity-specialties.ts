import type { CanonicalOpportunity } from "./contracts.ts";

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
