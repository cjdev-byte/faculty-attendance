import { requireUser, hasPermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Nav, type NavItem, type NavLink } from "./Nav";
import { UserMenu } from "@/components/ui/UserMenu";
import logo1 from "@/app/logo/logo1.png";
import logo2 from "@/app/logo/logo2.png";
import {
  LayoutDashboard,
  Edit3,
  Printer,
  BarChart3,
  Clock,
  Database,
  Calendar as CalendarIcon,
  Settings as SettingsIcon,
  Users as UsersIcon,
  ShieldAlert,
} from "lucide-react";

const ICON = "w-4 h-4 shrink-0";

function link(href: string, label: string, group?: string, icon?: React.ReactNode): NavItem {
  return { href, label, ...(group ? { group } : {}), ...(icon ? { icon } : {}) };
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();

  const items: NavItem[] = [
    link("/dashboard", "Dashboard", "A", <LayoutDashboard className={ICON} />),
  ];

  if (hasPermission(user, PERMISSIONS.ATTENDANCE_ENCODE))
    items.push(link("/attendance/encode", "Encode", "A", <Edit3 className={ICON} />));
  if (hasPermission(user, PERMISSIONS.ATTENDANCE_PRINT))
    items.push(link("/attendance/print", "Print", "A", <Printer className={ICON} />));
  if (hasPermission(user, PERMISSIONS.SUMMARY_VIEW))
    items.push(link("/summary", "Summary", "A", <BarChart3 className={ICON} />));

  if (hasPermission(user, PERMISSIONS.FACULTY_VIEW))
    items.push(link("/schedule", "Schedule", "B", <Clock className={ICON} />));
  if (hasPermission(user, PERMISSIONS.FACULTY_VIEW))
    items.push(link("/master", "Master Data", "B", <Database className={ICON} />));
  if (hasPermission(user, PERMISSIONS.CALENDAR_MANAGE))
    items.push(link("/calendar", "Calendar", "B", <CalendarIcon className={ICON} />));

  const adminItems: NavLink[] = [];
  if (hasPermission(user, PERMISSIONS.SETTINGS_MANAGE))
    adminItems.push({ href: "/settings", label: "Settings", icon: <SettingsIcon className={ICON} /> });
  if (hasPermission(user, PERMISSIONS.USERS_VIEW))
    adminItems.push({ href: "/users", label: "Users", icon: <UsersIcon className={ICON} /> });
  if (hasPermission(user, PERMISSIONS.AUDIT_VIEW))
    adminItems.push({ href: "/audit", label: "Audit", icon: <ShieldAlert className={ICON} /> });

  if (adminItems.length > 0) {
    items.push({
      href: "/settings",
      label: "Admin",
      group: "C",
      icon: <SettingsIcon className={ICON} />,
      dropdown: adminItems,
    });
  }

  return (
    <TooltipProvider>
      <div className="min-h-screen">
        <header className="no-print sticky top-0 z-40 bg-navy text-white shadow-sm">
          <div className="mx-auto max-w-7xl px-3 sm:px-4">
            <div className="flex flex-col gap-1">
              {/* Top row: 48px */}
              <div className="h-12 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="flex items-center justify-center rounded-full bg-white p-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={logo1.src} alt="" loading="eager" className="h-6 w-6 object-contain sm:h-7 sm:w-7" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white sm:text-sm leading-tight">
                      RMMC · College of Engineering and Technology
                    </p>
                  </div>
                  <span className="hidden items-center justify-center rounded-full bg-white p-1 sm:flex">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={logo2.src} alt="" loading="eager" className="h-6 w-6 object-contain" />
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <UserMenu user={user} />
                </div>
              </div>

              {/* Tab row: 36px */}
              <div className="h-9 flex items-center">
                <Nav items={items} />
              </div>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
      </div>
    </TooltipProvider>
  );
}
