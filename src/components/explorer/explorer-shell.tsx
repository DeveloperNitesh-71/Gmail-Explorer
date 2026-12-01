"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  FileText,
  Folder,
  HardDrive,
  Home,
  Image as ImageIcon,
  KeyRound,
  Link2,
  LogOut,
  Mail,
  Menu,
  Music,
  Paperclip,
  RefreshCw,
  Search,
  Settings,
  Star,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import type { AuthenticatedUser } from "@/lib/auth/session";
import {
  SIDEBAR_NAV_ITEMS,
  getBreadcrumbsForPath,
  type SidebarIconName,
} from "@/lib/explorer/navigation";
import { ThemeToggle } from "@/components/explorer/theme-toggle";
import { cn } from "@/lib/utils";

const ICON_MAP: Record<SidebarIconName, React.ComponentType<{ className?: string }>> = {
  home: Home,
  "this-pc": HardDrive,
  "my-files": Folder,
  pictures: ImageIcon,
  videos: Video,
  documents: FileText,
  audio: Music,
  emails: Mail,
  attachments: Paperclip,
  favorites: Star,
  trash: Trash2,
  accounts: Link2,
  "api-management": KeyRound,
  settings: Settings,
};

const GROUP_LABELS: Record<string, string> = {
  quick: "Quick access",
  libraries: "Libraries",
  mail: "Mail",
  organize: "Organize",
  system: "System",
};

export function ExplorerShell({
  user,
  connectedAccountCount,
  children,
}: {
  user: AuthenticatedUser;
  connectedAccountCount: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);
  const [searchText, setSearchText] = React.useState("");
  const [isRefreshing, setIsRefreshing] = React.useState(false);

  const breadcrumbs = React.useMemo(
    () => getBreadcrumbsForPath(pathname),
    [pathname]
  );

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchText.trim();
    if (!q) return;
    router.push(`/search?q=${encodeURIComponent(q)}`);
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    router.refresh();
    setTimeout(() => setIsRefreshing(false), 450);
  };

  const initials = (user.fullName || user.email || "U")
    .split(/[\s@]+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? "")
    .join("");

  const groups = ["quick", "libraries", "mail", "organize", "system"] as const;

  const sidebarContent = (
    <nav aria-label="Explorer navigation" className="p-2 space-y-3">
      {groups.map((group) => {
        const items = SIDEBAR_NAV_ITEMS.filter((item) => item.group === group);
        return (
          <div key={group} className="space-y-0.5">
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
              {GROUP_LABELS[group]}
            </div>
            {items.map((item) => {
              const Icon = ICON_MAP[item.id];
              const isActive =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={() => setMobileNavOpen(false)}
                  className={cn(
                    "group relative flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
                    isActive
                      ? "bg-selected text-ink font-medium"
                      : "text-ink-secondary hover:bg-hover hover:text-ink"
                  )}
                >
                  {isActive ? (
                    <span
                      aria-hidden
                      className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-accent"
                    />
                  ) : null}
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      isActive ? "text-accent" : "text-ink-muted group-hover:text-ink"
                    )}
                  />
                  <span className="truncate">{item.label}</span>
                  {item.id === "accounts" ? (
                    <span className="ml-auto rounded-full bg-surface-alt border border-border-subtle px-1.5 py-0.2 text-[10px] font-medium text-ink-muted">
                      {connectedAccountCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="h-screen flex flex-col bg-canvas text-ink overflow-hidden">
      {/* Windows 11 Titlebar */}
      <header className="h-12 shrink-0 border-b border-border-subtle bg-sidebar px-3 sm:px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation menu"
            className="lg:hidden inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-hover text-ink-secondary cursor-pointer"
          >
            <Menu className="h-4 w-4" />
          </button>

          <Link href="/home" className="flex items-center gap-2 min-w-0">
            <div className="h-7 w-7 rounded-md bg-accent/12 border border-accent/20 text-accent flex items-center justify-center shrink-0">
              <HardDrive className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold tracking-tight truncate hidden sm:inline">
              Unified Cloud Explorer
            </span>
          </Link>
        </div>

        {/* Global Search Bar */}
        <form
          onSubmit={handleGlobalSearch}
          className="flex-1 max-w-md hidden md:flex items-center relative"
        >
          <Search className="h-3.5 w-3.5 text-ink-muted absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search files, emails, or accounts…"
            aria-label="Search Explorer"
            className="w-full h-8 rounded-md border border-border-subtle bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent focus:border-accent"
          />
        </form>

        {/* Window Right Controls: Theme + User Profile + Sign out */}
        <div className="flex items-center gap-2">
          <ThemeToggle compact />

          <Link
            href="/settings"
            title={user.email}
            className="flex items-center gap-2 rounded-md border border-border-subtle bg-surface px-2 h-8 hover:bg-hover transition-colors max-w-[190px]"
          >
            <span className="h-5 w-5 rounded-full bg-accent text-accent-fg text-[10px] font-semibold flex items-center justify-center shrink-0">
              {initials || "U"}
            </span>
            <span className="text-xs font-medium truncate hidden sm:inline">
              {user.fullName || user.email}
            </span>
          </Link>

          <form action={logoutAction}>
            <button
              type="submit"
              title="Sign out"
              aria-label="Sign out"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-subtle bg-surface px-2.5 text-xs font-medium text-ink-secondary hover:bg-hover hover:text-ink transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Sign out</span>
            </button>
          </form>
        </div>
      </header>

      {/* Windows 11 Navigation & Address Breadcrumb Bar */}
      <div className="h-11 shrink-0 border-b border-border-subtle bg-surface px-3 flex items-center gap-2">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => router.back()}
            title="Back"
            aria-label="Back"
            className="h-7 w-7 rounded-md inline-flex items-center justify-center text-ink-secondary hover:bg-hover hover:text-ink cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => router.forward()}
            title="Forward"
            aria-label="Forward"
            className="h-7 w-7 rounded-md inline-flex items-center justify-center text-ink-secondary hover:bg-hover hover:text-ink cursor-pointer"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => router.push("/home")}
            title="Up to Home"
            aria-label="Up to Home"
            className="h-7 w-7 rounded-md inline-flex items-center justify-center text-ink-secondary hover:bg-hover hover:text-ink cursor-pointer"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRefresh}
            title="Refresh"
            aria-label="Refresh"
            className="h-7 w-7 rounded-md inline-flex items-center justify-center text-ink-secondary hover:bg-hover hover:text-ink cursor-pointer"
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")}
            />
          </button>
        </div>

        {/* Address Bar */}
        <nav
          aria-label="Breadcrumb"
          className="flex-1 h-8 rounded-md border border-border-subtle bg-surface-alt px-2.5 flex items-center gap-1 overflow-x-auto text-xs"
        >
          <HardDrive className="h-3.5 w-3.5 text-ink-muted shrink-0 mr-1" />
          {breadcrumbs.map((crumb, index) => {
            const isLast = index === breadcrumbs.length - 1;
            return (
              <React.Fragment key={`${crumb.href}-${index}`}>
                {index > 0 ? (
                  <ChevronRight className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                ) : null}
                <Link
                  href={crumb.href}
                  className={cn(
                    "px-1.5 py-0.5 rounded hover:bg-hover transition-colors whitespace-nowrap",
                    isLast
                      ? "font-medium text-ink"
                      : "text-ink-secondary hover:text-ink"
                  )}
                >
                  {crumb.label}
                </Link>
              </React.Fragment>
            );
          })}
        </nav>
      </div>

      {/* Main Split Body: Navigation Pane + Explorer Workspace */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-60 shrink-0 border-r border-border-subtle bg-sidebar overflow-y-auto">
          {sidebarContent}
        </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileNavOpen ? (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
              onClick={() => setMobileNavOpen(false)}
            />
            <aside className="relative z-10 w-64 max-w-[80vw] bg-sidebar border-r border-border-subtle h-full flex flex-col">
              <div className="h-12 px-3 border-b border-border-subtle flex items-center justify-between">
                <span className="text-xs font-semibold">Navigation</span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation menu"
                  className="h-7 w-7 rounded-md inline-flex items-center justify-center hover:bg-hover cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">{sidebarContent}</div>
            </aside>
          </div>
        ) : null}

        {/* Active Explorer View */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-canvas overflow-hidden">
          {children}
        </main>
      </div>

      {/* Windows 11 Status Bar */}
      <footer className="h-7 shrink-0 border-t border-border-subtle bg-sidebar px-3.5 flex items-center justify-between text-[11px] text-ink-muted">
        <div className="flex items-center gap-3">
          <span>
            {connectedAccountCount === 0
              ? "No Google accounts connected"
              : `${connectedAccountCount} Google account${connectedAccountCount === 1 ? "" : "s"} connected`}
          </span>
        </div>
        <span className="truncate">{user.email}</span>
      </footer>
    </div>
  );
}
