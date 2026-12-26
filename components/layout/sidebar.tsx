'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import {
  BookOpen,
  LayoutDashboard,
  Users,
  Settings,
  LogOut,
  FileText,
  Shield,
  ChevronLeft,
  ChevronRight,
  Tags,
  X,
  Image as ImageIcon,
  Archive,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

interface SidebarProps {
  userRole: string;
  onLogout: () => void;
  collapsed: boolean;
  onToggle: () => void;
  mobileOpen: boolean;
  onMobileClose: () => void;
}

export function Sidebar({
  userRole,
  onLogout,
  collapsed,
  onToggle,
  mobileOpen,
  onMobileClose,
}: SidebarProps) {
  const pathname = usePathname();
  const sidebarRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const authorNavItems = [
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/dashboard/books', label: 'My Books', icon: BookOpen },
    { href: '/dashboard/media', label: 'Media Library', icon: ImageIcon },
    { href: '/dashboard/archive', label: 'Archive', icon: Archive },
    // {
    //   href: '/dashboard/guide#preparing-images',
    //   label: 'Content Guide',
    //   icon: Book,
    // },
    { href: '/dashboard/settings', label: 'Settings', icon: Settings },
  ];

  const superAdminNavItems = [
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/dashboard/authors', label: 'Authors', icon: Users },
    { href: '/dashboard/all-books', label: 'All Books', icon: FileText },
    { href: '/dashboard/media', label: 'Media Library', icon: ImageIcon },
    { href: '/dashboard/archive', label: 'Archive', icon: Archive },
    { href: '/dashboard/categories', label: 'Categories', icon: Tags },
    // {
    //   href: '/dashboard/guide#preparing-images',
    //   label: 'Content Guide',
    //   icon: Book,
    // },
    { href: '/dashboard/settings', label: 'Settings', icon: Settings },
  ];

  const navItems =
    userRole === 'SUPER_ADMIN' ? superAdminNavItems : authorNavItems;

  useEffect(() => {
    if (!mobileOpen) return;

    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onMobileClose();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = Array.from(
        sidebarRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled])',
        ) ?? [],
      ).filter((element) => element.getClientRects().length > 0);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onMobileClose]);

  return (
    <>
      <aside
        ref={sidebarRef}
        id="primary-navigation"
        role={mobileOpen ? 'dialog' : undefined}
        aria-modal={mobileOpen ? true : undefined}
        aria-label="Primary navigation"
        className={cn(
          'fixed left-0 top-0 z-50 h-dvh flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-transform duration-300 md:transition-all',
          mobileOpen
            ? 'flex translate-x-0 w-64'
            : 'hidden -translate-x-full w-64 md:flex md:translate-x-0',
          collapsed ? 'md:w-16' : 'md:w-64',
        )}
      >
        <div className="mobile-safe-area-header flex h-16 shrink-0 items-center gap-3 border-b border-sidebar-border px-3">
          <div className="bg-emerald-600 p-2 shadow-sm shrink-0">
            <BookOpen className="h-6 w-6 text-white" />
          </div>
          {(!collapsed || mobileOpen) && (
            <div className="overflow-hidden">
              <h1 className="text-lg font-bold text-sidebar-foreground">Book Store</h1>
              <p className="text-xs text-muted-foreground">Admin Panel</p>
            </div>
          )}
          {mobileOpen && (
            <Button
              ref={closeButtonRef}
              type="button"
              variant="ghost"
              size="icon"
              className="ml-auto h-11 w-11 shrink-0"
              onClick={onMobileClose}
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </Button>
          )}
        </div>

        <nav className="flex-1 space-y-2 px-2 py-5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href ||
              (item.href !== '/dashboard' && pathname.startsWith(`${item.href}/`));

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onMobileClose}
                className={cn(
                  'flex min-h-11 items-center gap-3 rounded px-4 py-3 text-sm font-medium transition-all duration-200',
                  isActive
                    ? 'border border-sidebar-border border-l-4 border-l-emerald-600 bg-sidebar-accent text-sidebar-accent-foreground shadow-sm'
                    : 'border border-transparent text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                  collapsed && 'justify-center px-2',
                  mobileOpen && 'justify-start px-4',
                )}
                title={collapsed ? item.label : undefined}
                aria-current={isActive ? 'page' : undefined}
              >
                <Icon
                  className={cn('h-5 w-5 shrink-0', collapsed && 'h-5 w-5')}
                />
                {(!collapsed || mobileOpen) && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {userRole === 'SUPER_ADMIN' && (!collapsed || mobileOpen) && (
          <div className="border-t border-sidebar-border px-4 py-4">
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200/40 bg-emerald-500/10 px-3 py-3">
              <Shield className="h-4 w-4 text-emerald-600 dark:text-emerald-300" />
              <span className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
                Super Admin
              </span>
            </div>
          </div>
        )}

        <div className="hidden border-t border-sidebar-border p-2 md:flex">
          <Button
            variant="ghost"
            onClick={onToggle}
            className="min-h-11 w-full justify-center rounded-xl text-sidebar-foreground/70 hover:bg-sidebar-accent"
            size="sm"
          >
            {collapsed ? (
              <ChevronRight className="h-5 w-5" />
            ) : (
              <>
                <ChevronLeft className="h-5 w-5" />
                <span className="ml-2">Collapse</span>
              </>
            )}
          </Button>
        </div>

        <div className="mobile-safe-area-bottom mt-auto border-t border-sidebar-border p-2">
          <Button
            variant="ghost"
            onClick={onLogout}
            className={cn(
              'min-h-11 w-full rounded-xl text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-300 dark:hover:bg-red-950/40 dark:hover:text-red-200',
              collapsed && !mobileOpen ? 'justify-center px-2' : 'justify-start',
            )}
            title={collapsed ? 'Sign Out' : undefined}
          >
            <LogOut className={cn('h-5 w-5 shrink-0', (!collapsed || mobileOpen) && 'mr-3')} />
            {(!collapsed || mobileOpen) && 'Sign Out'}
          </Button>
        </div>
      </aside>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px] md:hidden"
          onClick={onMobileClose}
          aria-hidden="true"
        />
      )}
    </>
  );
}
