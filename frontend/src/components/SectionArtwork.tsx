import {
  Activity, Bell, BookOpen, BriefcaseBusiness, ChartNoAxesCombined, CheckCheck,
  MessageCircle, Network, Orbit, UserRound, Workflow, type LucideIcon,
} from "lucide-react";

export type SectionArtworkVariant =
  | "signin" | "chat" | "history" | "completed" | "analytics" | "library" | "candidate"
  | "applications" | "notifications" | "automation" | "sources" | "log";

const ART: Record<SectionArtworkVariant, { icon: LucideIcon; label: string; tint: string }> = {
  signin: { icon: Orbit, label: "A personal space, ready when you are", tint: "from-violet-300 via-indigo-300 to-cyan-200" },
  chat: { icon: MessageCircle, label: "A conversation in motion", tint: "from-violet-300 via-indigo-300 to-cyan-200" },
  history: { icon: Orbit, label: "Ideas connected over time", tint: "from-indigo-300 via-violet-300 to-sky-200" },
  completed: { icon: CheckCheck, label: "Progress brought together", tint: "from-cyan-200 via-blue-300 to-violet-300" },
  analytics: { icon: ChartNoAxesCombined, label: "Your progress, taking shape", tint: "from-sky-200 via-indigo-300 to-violet-300" },
  library: { icon: BookOpen, label: "A space for learning", tint: "from-violet-300 via-fuchsia-200 to-cyan-200" },
  candidate: { icon: UserRound, label: "Your experience, clearly told", tint: "from-indigo-300 via-violet-300 to-teal-200" },
  applications: { icon: BriefcaseBusiness, label: "Applications moving forward", tint: "from-blue-200 via-indigo-300 to-violet-300" },
  notifications: { icon: Bell, label: "The right update, at the right time", tint: "from-violet-300 via-sky-200 to-cyan-200" },
  automation: { icon: Workflow, label: "Small tasks, moving in sequence", tint: "from-indigo-300 via-violet-300 to-cyan-200" },
  sources: { icon: Network, label: "Signals gathered from trusted sources", tint: "from-cyan-200 via-sky-300 to-violet-300" },
  log: { icon: Activity, label: "A steady rhythm, built day by day", tint: "from-violet-300 via-blue-300 to-sky-200" },
};

/** A compact, local vector illustration that adds color without competing with page content. */
export default function SectionArtwork({ variant, compact = false }: { variant: SectionArtworkVariant; compact?: boolean }) {
  const { icon: Icon, label, tint } = ART[variant];

  return (
    <div aria-hidden="true" className={`relative hidden shrink-0 overflow-hidden rounded-[1.35rem] border border-white/80 bg-gradient-to-br ${tint} shadow-[0_12px_28px_rgba(67,56,130,0.13)] sm:block ${compact ? "h-[4.5rem] w-24" : "h-24 w-32"}`}>
      <div className="absolute -right-4 -top-7 h-20 w-20 rounded-full border border-white/45 bg-white/20" />
      <div className="absolute -bottom-8 left-2 h-20 w-28 -rotate-12 rounded-[45%] bg-white/35 blur-[1px]" />
      <div className="absolute left-3 top-3 grid h-11 w-11 place-items-center rounded-2xl border border-white/75 bg-white/75 text-[#6247C7] shadow-[0_5px_14px_rgba(69,49,130,0.13)]">
        <Icon size={compact ? 19 : 21} strokeWidth={1.7} />
      </div>
      <div className="absolute bottom-3 right-3 flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rounded-full bg-white shadow-[0_0_8px_white]" />
        <span className="h-1 w-7 rounded-full bg-white/70" />
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
