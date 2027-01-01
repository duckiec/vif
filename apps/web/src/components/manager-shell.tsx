"use client";

import { Avatar, CommandPalette, Drawer, IconButton } from "@vif/ui";
import {
  Activity,
  Ban,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  type LucideIcon,
  Map as MapIcon,
  MapPin,
  Menu as MenuIcon,
  Search as SearchIcon,
  Settings as SettingsIcon,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { SyncConflictPanel } from "@/features/sync/components/sync-conflict-panel";
import { SyncOfflineBanner } from "@/features/sync/components/sync-offline-banner";
import { SyncPill } from "@/features/sync/components/sync-pill";
import { SyncProvider } from "@/features/sync/context";
import { LocaleSwitcher } from "./locale-switcher";
import { ThemeToggle } from "./theme-toggle";
import { TrainingBanner } from "./training/training-banner";

type NavKey =
  | "dashboard"
  | "board"
  | "floor"
  | "reservations"
  | "guests"
  | "menu"
  | "reports"
  | "observability"
  | "close"
  | "training"
  | "settings";

type NavGroupKey = "service" | "room" | "management";

interface NavItem {
  href: string;
  navKey: NavKey;
  icon: LucideIcon;
}

interface NavGroup {
  groupKey: NavGroupKey;
  items: ReadonlyArray<NavItem>;
}

const navGroups: ReadonlyArray<NavGroup> = [
  {
    groupKey: "service",
    items: [
      { href: "/dashboard", navKey: "dashboard", icon: LayoutDashboard },
      { href: "/86", navKey: "board", icon: Ban },
    ],
  },
  {
    groupKey: "room",
    items: [
      { href: "/floor", navKey: "floor", icon: MapIcon },
      { href: "/reservations", navKey: "reservations", icon: CalendarDays },
    ],
  },
  {
    groupKey: "management",
    items: [
      { href: "/guests", navKey: "guests", icon: Users },
      { href: "/menu", navKey: "menu", icon: UtensilsCrossed },
      { href: "/reports", navKey: "reports", icon: BarChart3 },
      { href: "/observability", navKey: "observability", icon: Activity },
      { href: "/close", navKey: "close", icon: CheckCircle2 },
      { href: "/training", navKey: "training", icon: GraduationCap },
      { href: "/settings", navKey: "settings", icon: SettingsIcon },
    ],
  },
];

function activeItem(pathname: string): NavItem | undefined {
  for (const group of navGroups) {
    for (const item of group.items) {
      if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
        return item;
      }
    }
  }
  return undefined;
}

interface SidebarNavProps {
  pathname: string;
  variant: "desktop" | "drawer";
  onNavigate?: () => void;
}

function SidebarNav({ pathname, variant, onNavigate }: SidebarNavProps) {
  const tNav = useTranslations("nav");
  const isDesktop = variant === "desktop";

  return (
    <div className="flex flex-col gap-3 px-2 py-3">
      {navGroups.map((group, index) => (
        <div
          key={group.groupKey}
          className={
            index > 0
              ? "flex flex-col gap-1 border-t border-line pt-3 min-[1280px]:border-t-0 min-[1280px]:pt-0"
              : "flex flex-col gap-1"
          }
        >
          <p
            className={
              isDesktop
                ? "hidden px-2.5 pt-1 text-2xs text-ink-2 min-[1280px]:block"
                : "px-2.5 pt-1 text-2xs text-ink-2"
            }
          >
            {tNav(group.groupKey)}
          </p>
          {group.items.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            const label = tNav(item.navKey);

            return (
              <Link
                key={item.href}
                href={item.href}
                {...(onNavigate ? { onClick: onNavigate } : {})}
                aria-label={label}
                aria-current={active ? "page" : undefined}
                title={isDesktop ? label : undefined}
                className={[
                  "vif-focus-ring flex min-h-11 items-center gap-3 rounded-md px-2.5 text-sm font-medium",
                  "transition-colors duration-[var(--motion-fast)]",
                  isDesktop ? "justify-center min-[1280px]:justify-start" : "",
                  active
                    ? "bg-accent-soft text-ink"
                    : "text-ink-2 hover:bg-surface-sunken hover:text-ink",
                ].join(" ")}
              >
                <Icon
                  className={[
                    "size-icon-lg shrink-0",
                    active ? "text-accent" : "text-current",
                  ].join(" ")}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className={isDesktop ? "hidden min-[1280px]:inline" : "inline"}>{label}</span>
              </Link>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export interface ManagerShellProps {
  children: ReactNode;
  user: { name: string };
  roles: ReadonlyArray<string>;
  venueName: string;
  venueId: string;
  training: boolean;
  canResolveSync: boolean;
}

export function ManagerShell({
  children,
  user,
  roles,
  venueName,
  venueId,
  training,
  canResolveSync,
}: ManagerShellProps) {
  const tWeb = useTranslations("web");
  const tCommon = useTranslations("common");
  const tNav = useTranslations("nav");
  const tRoles = useTranslations("roles");
  const tAuth = useTranslations("auth");
  const router = useRouter();
  const pathname = usePathname();
  const [navOpen, setNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const current = activeItem(pathname);
  const currentLabel = current ? tNav(current.navKey) : tWeb("breadcrumbHome");
  const roleLabel = roles[0] ? tRoles(roles[0]) : "";
  const commandItems = navGroups.flatMap((group) =>
    group.items.map((item) => ({
      id: item.href,
      label: tNav(item.navKey),
      group: tNav(group.groupKey),
      onSelect: () => {
        router.push(item.href);
      },
    })),
  );

  async function handleLogout() {
    if (loggingOut) {
      return;
    }
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // The login screen still loads and the stale cookie is rejected by the API.
    }
    router.replace("/login");
    router.refresh();
  }

  const isFullScreenRoute = pathname === "/floor" || pathname.startsWith("/floor/");
  if (isFullScreenRoute) {
    return (
      <SyncProvider venueId={venueId} canResolve={canResolveSync}>
        <div className="flex min-h-dvh flex-col bg-canvas text-ink">
          <TrainingBanner training={training} />
          <main id="main-content" tabIndex={-1} className="min-h-0 flex-1 outline-none">
            {children}
          </main>
        </div>
        <SyncConflictPanel />
      </SyncProvider>
    );
  }

  return (
    <SyncProvider venueId={venueId} canResolve={canResolveSync}>
      <div className="min-h-dvh bg-canvas text-ink">
        <a
          href="#main-content"
          className="vif-focus-ring sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-command focus:rounded-md focus:bg-surface-raised focus:px-4 focus:py-3 focus:text-sm focus:font-medium focus:text-ink focus:shadow-3 print:hidden"
        >
          {tWeb("skipToContent")}
        </a>

        <div className="flex min-h-dvh flex-col">
          <header className="sticky top-0 z-sticky flex h-14 items-center gap-1.5 border-b border-line bg-surface px-3 sm:gap-2 sm:px-4 lg:gap-3 lg:px-6 print:hidden">
            <IconButton
              className="lg:hidden"
              icon={MenuIcon}
              label={tWeb("openNavigation")}
              variant="ghost"
              size="md"
              onClick={() => setNavOpen(true)}
            />

            <Link
              href="/dashboard"
              className="vif-focus-ring flex h-11 shrink-0 items-center gap-1.5 rounded-md px-1 text-lg font-semibold tracking-tight text-ink sm:gap-2 sm:px-1.5"
            >
              <span aria-hidden="true" className="size-2.5 rounded-full bg-accent" />
              <span>{tCommon("appName")}</span>
            </Link>

            <div className="hidden min-w-0 items-center gap-1.5 text-sm text-ink-2 md:flex">
              <span className="text-ink-2">{tWeb("breadcrumbHome")}</span>
              <ChevronRight className="size-icon-sm shrink-0 text-ink-3" aria-hidden="true" />
              <span className="truncate font-medium text-ink">{currentLabel}</span>
            </div>

            <div className="min-w-0 flex-1" />

            <div
              className="hidden items-center gap-1.5 text-sm font-medium text-ink-2 xl:flex"
              title={tWeb("venueSwitcher")}
            >
              <MapPin
                className="size-icon-md shrink-0 text-ink-2"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{venueName}</span>
            </div>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="vif-focus-ring hidden h-11 min-w-48 items-center gap-2 rounded-md border border-line bg-surface-sunken px-3 text-sm text-ink-2 transition-colors duration-[var(--motion-fast)] hover:border-line-strong lg:flex xl:min-w-64"
            >
              <SearchIcon className="size-icon-md shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-left">{tCommon("searchHint")}</span>
              <kbd className="rounded-xs border border-line bg-surface px-1.5 py-0.5 font-mono text-2xs text-ink-2">
                {tCommon("searchShortcut")}
              </kbd>
            </button>

            <IconButton
              className="lg:hidden"
              icon={SearchIcon}
              label={tCommon("search")}
              variant="ghost"
              size="md"
              onClick={() => setSearchOpen(true)}
            />

            <SyncPill />

            <span className="hidden md:inline-flex">
              <LocaleSwitcher />
            </span>
            <span className="hidden md:inline-flex">
              <ThemeToggle />
            </span>

            <div className="hidden items-center gap-2 md:flex">
              <Avatar name={user.name} size="md" />
              <div className="hidden flex-col leading-tight xl:flex">
                <span className="text-sm font-medium text-ink">{user.name}</span>
                <span className="text-2xs text-ink-2">{roleLabel}</span>
              </div>
            </div>

            <IconButton
              icon={LogOut}
              label={tAuth("logout")}
              variant="ghost"
              size="md"
              loading={loggingOut}
              onClick={handleLogout}
            />
          </header>

          <TrainingBanner training={training} />
          <SyncOfflineBanner />

          <div className="flex flex-1">
            <aside className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] shrink-0 overflow-y-auto border-r border-line bg-surface lg:flex lg:w-16 lg:flex-col min-[1280px]:w-60 print:hidden">
              <nav aria-label={tWeb("sidebarLabel")} className="flex-1">
                <SidebarNav pathname={pathname} variant="desktop" />
              </nav>
            </aside>

            <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 outline-none">
              {children}
            </main>
          </div>
        </div>

        <Drawer
          open={navOpen}
          onOpenChange={setNavOpen}
          side="left"
          title={tWeb("navigationTitle")}
          closeLabel={tCommon("close")}
        >
          <nav aria-label={tWeb("sidebarLabel")}>
            <SidebarNav pathname={pathname} variant="drawer" onNavigate={() => setNavOpen(false)} />
          </nav>
        </Drawer>

        <CommandPalette
          open={searchOpen}
          onOpenChange={setSearchOpen}
          items={commandItems}
          title={tWeb("searchTitle")}
          description={tWeb("searchBody")}
          placeholder={tWeb("searchPlaceholder")}
          emptyMessage={tWeb("searchEmpty")}
        />
      </div>
      <SyncConflictPanel />
    </SyncProvider>
  );
}
