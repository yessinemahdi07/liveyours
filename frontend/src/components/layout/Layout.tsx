import { Home, MessageSquare, Library, Activity, BarChart2, Clock, CheckCircle, LogOut, Briefcase, UserRound, ClipboardList, Bell, Workflow } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useState } from "react";
import GlobalActions from "./GlobalActions";
import { CAPTURE_EVENT, PALETTE_EVENT } from "../../lib/uiEvents";
import { Command } from "lucide-react";
import { Plus } from "lucide-react";
import { MoreHorizontal } from "lucide-react";

const Logo = () => <img src="/favicon.svg" alt="" aria-hidden="true" className="h-9 w-9 rounded-xl" />;

export default function Layout({ children, onSignOut }: { children: React.ReactNode; onSignOut: () => void | Promise<void> }) {
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const navItems = [
    { name: "Home", path: "/", icon: <Home size={20} /> },
    { name: "Chat", path: "/chat", icon: <MessageSquare size={20} /> },
    { name: "History", path: "/history", icon: <Clock size={20} /> },
    { name: "Done", path: "/completed", icon: <CheckCircle size={20} /> },
    { name: "Stats", path: "/analytics", icon: <BarChart2 size={20} /> },
    { name: "Library", path: "/library", icon: <Library size={20} /> },
    { name: "Opportunities", path: "/opportunities", icon: <Briefcase size={20} /> },
    { name: "Candidate", path: "/candidate", icon: <UserRound size={20} /> },
    { name: "Applications", path: "/applications", icon: <ClipboardList size={20} /> },
    { name: "Notifications", path: "/notifications", icon: <Bell size={20} /> },
    { name: "Automation", path: "/automation", icon: <Workflow size={20} /> },
    { name: "Log", path: "/log", icon: <Activity size={20} /> },
  ];

  return (
    <div className="ly-app-shell flex h-[100dvh] min-h-0 min-w-0 overflow-hidden text-[#1D1D1F]">
      {/* Desktop Sidebar */}
      <aside className="ly-sidebar hidden w-64 flex-col border-r z-20 md:flex">
        <div className="flex items-center gap-3 px-5 pb-5 pt-6">
          <Logo />
          <div>
            <h1 className="text-xl font-bold tracking-[-0.045em] leading-none">L.Y</h1>
            <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8E899A]">LiveYours</p>
          </div>
        </div>
        <button type="button" onClick={() => window.dispatchEvent(new Event(PALETTE_EVENT))} className="mx-3 mb-3 flex min-h-11 items-center gap-2 rounded-xl border border-[#E8E4F0] bg-white/80 px-3 text-sm font-medium text-[#6E697B] shadow-[0_1px_2px_rgba(33,24,54,0.03)] transition hover:border-[#CBB8F8] hover:bg-white hover:text-[#6C3BC1]">
          <Command size={16} /><span>Find anything</span><kbd className="ml-auto rounded-md bg-[#F4F1F8] px-1.5 py-0.5 text-[10px]">⌘ K</kbd>
        </button>
        <button type="button" onClick={() => window.dispatchEvent(new Event(CAPTURE_EVENT))} className="mx-3 mb-5 flex min-h-11 items-center gap-2 rounded-xl bg-[#F1ECFF] px-3 text-sm font-semibold text-[#6538BE] transition hover:bg-[#E9E2FF]">
          <Plus size={16} /> Quick capture
        </button>
        <nav className="flex-1 space-y-1 px-3">
          {navItems.map((item) => {
            const isActive = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path));
            return (
              <Link key={item.name} to={item.path} aria-current={isActive ? "page" : undefined} className={`ly-nav-link flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium ${isActive ? "ly-nav-link-active" : ""}`}>
                {item.icon} <span>{item.name}</span>
              </Link>
            );
          })}
        </nav>
        <button type="button" onClick={() => void onSignOut()} className="mx-3 mb-3 mt-2 flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-[#777387] transition hover:bg-white hover:text-[#30283B]"><LogOut size={18} />Sign out</button>
      </aside>

      {/* Main Content */}
      <main className="ly-main relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="ly-page-scroll flex-1 overflow-y-auto ios-scroll pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">
          {children}
        </div>
      </main>

      {/* Mobile navigation keeps the four daily actions visible and tucks away secondary destinations. */}
      {moreOpen && <button aria-label="Close navigation menu" className="md:hidden fixed inset-0 z-40 bg-black/20" onClick={() => setMoreOpen(false)} />}
      {moreOpen && <div role="menu" aria-label="More destinations" className="md:hidden fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-3 z-50 max-h-[70dvh] w-56 overflow-y-auto rounded-2xl border border-gray-100 bg-white p-2 shadow-xl">
        <button role="menuitem" type="button" onClick={() => { setMoreOpen(false); window.dispatchEvent(new Event(CAPTURE_EVENT)); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-[#6C3BC1] hover:bg-violet-50"><Plus size={20} />Quick capture</button>
        {navItems.filter((item) => ["History", "Done", "Library", "Opportunities", "Candidate", "Applications", "Notifications", "Automation"].includes(item.name)).map((item) => (
          <Link role="menuitem" key={item.name} to={item.path} onClick={() => setMoreOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-gray-600 hover:bg-violet-50 hover:text-violet-700">{item.icon}{item.name}</Link>
        ))}
        <button role="menuitem" type="button" onClick={() => { setMoreOpen(false); void onSignOut(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-gray-600 hover:bg-violet-50"><LogOut size={20} />Sign out</button>
      </div>}
      <nav aria-label="Main navigation" className="ly-mobile-nav fixed bottom-0 left-0 right-0 z-50 border-t pb-safe backdrop-blur-xl md:hidden">
        <div className="grid grid-cols-5 items-center px-1">
          {navItems.filter((item) => ["Home", "Chat", "Log", "Stats"].includes(item.name)).map((item) => {
            const isActive = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path));
            return <Link key={item.name} to={item.path} aria-current={isActive ? "page" : undefined} className={`flex min-h-12 flex-col items-center justify-center px-1 py-1.5 ${isActive ? "text-[#7C3AED]" : "text-gray-400"}`}>
              <div className={`${isActive ? 'scale-110' : ''} transition-transform`}>{item.icon}</div><span className="text-[9px] font-bold mt-0.5">{item.name}</span>
            </Link>;
          })}
          <button type="button" aria-haspopup="menu" aria-expanded={moreOpen} onClick={() => setMoreOpen((open) => !open)} className={`flex min-h-12 flex-col items-center justify-center px-1 py-1.5 ${moreOpen || ["/history", "/completed", "/library", "/opportunities", "/candidate", "/applications", "/notifications", "/automation"].some((path) => location.pathname.startsWith(path)) ? "text-[#7C3AED]" : "text-gray-400"}`}>
            <MoreHorizontal size={20} /><span className="text-[9px] font-bold mt-0.5">More</span>
          </button>
        </div>
      </nav>
      <GlobalActions />
    </div>
  );
}
