"use client";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Users, BookOpen, CreditCard, Settings,
  LogOut, X, BarChart3, ClipboardList, Send, UserCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/context/lang-context";

async function handleLogout() {
  await fetch("/api/auth/logout", { method: "POST" });
  window.location.href = "/login";
}

function SidebarContent({ onClose }: { onClose?: () => void }) {
  const pathname = usePathname();
  const { t } = useLanguage();

  const navItems = [
    { href: "/dashboard", label: t.sidebar.dashboard, icon: LayoutDashboard },
    { href: "/analytics", label: t.sidebar.analytics, icon: BarChart3 },
    { href: "/batches", label: t.sidebar.batches, icon: BookOpen },
    { href: "/students", label: t.sidebar.students, icon: Users },
    { href: "/attendance", label: t.sidebar.attendance, icon: ClipboardList },
    { href: "/payments", label: t.sidebar.payments, icon: CreditCard },
    { href: "/send", label: t.sidebar.send, icon: Send },
    { href: "/settings", label: t.sidebar.settings, icon: Settings },
    { href: "/account", label: "Mening hisobim", icon: UserCircle },
  ];

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center justify-between border-b border-sidebar-border px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full">
            <Image src="/logo.png" alt="Logo" width={32} height={32} className="rounded-full object-cover" />
          </div>
          <div>
            <p className="text-sm font-semibold leading-none">{t.sidebar.appName}</p>
            <p className="text-xs text-sidebar-foreground/60 leading-none mt-0.5">{t.sidebar.appSub}</p>
          </div>
        </div>
        {onClose && (
          <Button variant="ghost" size="icon" className="h-7 w-7 text-sidebar-foreground md:hidden" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      <nav className="flex-1 space-y-0.5 p-3">
        {navItems.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            onClick={onClose}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
              pathname.startsWith(href)
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground"
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {label}
          </Link>
        ))}
      </nav>

      <div className="border-t border-sidebar-border p-3">
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start gap-3 text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground"
          onClick={handleLogout}
        >
          <LogOut className="h-4 w-4" />
          {t.sidebar.logout}
        </Button>
      </div>
    </div>
  );
}

export function Sidebar({ mobileOpen, onMobileClose }: {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}) {
  return (
    <>
      <aside className="hidden w-60 shrink-0 md:block">
        <SidebarContent />
      </aside>

      {mobileOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/40 md:hidden"
            onClick={onMobileClose}
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-64 md:hidden">
            <SidebarContent onClose={onMobileClose} />
          </aside>
        </>
      )}
    </>
  );
}
