export type SidebarIconName =
  | "home"
  | "this-pc"
  | "my-files"
  | "pictures"
  | "videos"
  | "documents"
  | "audio"
  | "emails"
  | "attachments"
  | "favorites"
  | "trash"
  | "accounts"
  | "api-management"
  | "settings";

export interface SidebarNavItem {
  id: SidebarIconName;
  label: string;
  href: string;
  group: "quick" | "libraries" | "mail" | "organize" | "system";
}

export const SIDEBAR_NAV_ITEMS: SidebarNavItem[] = [
  { id: "home", label: "Home", href: "/home", group: "quick" },
  { id: "this-pc", label: "This PC", href: "/this-pc", group: "quick" },
  { id: "my-files", label: "My Files", href: "/my-files", group: "quick" },

  { id: "pictures", label: "Pictures", href: "/pictures", group: "libraries" },
  { id: "videos", label: "Videos", href: "/videos", group: "libraries" },
  { id: "documents", label: "Documents", href: "/documents", group: "libraries" },
  { id: "audio", label: "Audio", href: "/audio", group: "libraries" },

  { id: "emails", label: "Emails", href: "/emails", group: "mail" },
  { id: "attachments", label: "Attachments", href: "/attachments", group: "mail" },

  { id: "favorites", label: "Favorites", href: "/favorites", group: "organize" },
  { id: "trash", label: "Trash", href: "/trash", group: "organize" },

  { id: "accounts", label: "Connected Accounts", href: "/accounts", group: "system" },
  { id: "api-management", label: "API Management", href: "/api-management", group: "system" },
  { id: "settings", label: "Settings", href: "/settings", group: "system" },
];

export interface BreadcrumbSegment {
  label: string;
  href: string;
}

export function getBreadcrumbsForPath(pathname: string): BreadcrumbSegment[] {
  const root: BreadcrumbSegment = { label: "Cloud Explorer", href: "/home" };
  if (pathname === "/search" || pathname.startsWith("/search/")) {
    return [root, { label: "Search", href: "/search" }];
  }
  if (pathname === "/connect-website" || pathname.startsWith("/connect-website/")) {
    return [root, { label: "Connect Website", href: "/connect-website" }];
  }
  const matched = SIDEBAR_NAV_ITEMS.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );

  if (!matched) {
    return [root];
  }

  if (matched.href === "/home") {
    return [root, { label: "Home", href: "/home" }];
  }

  return [root, { label: matched.label, href: matched.href }];
}
